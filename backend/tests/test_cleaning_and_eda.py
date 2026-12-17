"""Tests for Milestone 3A: Data Cleaning operations, undo history, and EDA statistical calculations."""

import math
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _create_session_at_cleaning() -> str:
    res = client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"})
    assert res.status_code == 201
    sid = str(res.json()["session_id"])
    comp = client.post(f"/api/sessions/{sid}/phases/data-understanding/complete")
    assert comp.status_code == 200
    return sid


def test_cleaning_operations_and_undo_restore_exact_state() -> None:
    sid = _create_session_at_cleaning()

    initial = client.get(f"/api/sessions/{sid}/cleaning").json()
    assert initial["can_undo"] is False
    initial_rows = initial["profile"]["total_rows"]
    initial_dups = initial["profile"]["duplicate_rows"]
    initial_inconsistent = initial["profile"]["inconsistent_label_rows"]
    assert initial_dups >= 10
    assert initial_inconsistent >= 20

    # 1. Standardise categorical labels
    r1 = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "standardize_categories", "column": "location"},
    )
    assert r1.status_code == 200
    s1 = r1.json()
    assert s1["profile"]["inconsistent_label_rows"] == 0
    assert s1["can_undo"] is True
    assert len(s1["history"]) == 1

    # 2. Remove duplicates
    r2 = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "remove_duplicates"},
    )
    assert r2.status_code == 200
    s2 = r2.json()
    assert s2["profile"]["duplicate_rows"] == 0
    assert s2["profile"]["total_rows"] < initial_rows
    assert len(s2["history"]) == 2

    # 3. Undo duplicate removal -> rows and duplicates restored exactly
    undo_res = client.post(f"/api/sessions/{sid}/cleaning/undo")
    assert undo_res.status_code == 200
    u1 = undo_res.json()
    assert u1["profile"]["total_rows"] == initial_rows
    assert u1["profile"]["duplicate_rows"] == initial_dups
    assert u1["profile"]["inconsistent_label_rows"] == 0
    assert len(u1["history"]) == 1

    # 4. Imputation (mean, median, mode) and remove missing rows
    r_med = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "impute_median", "column": "area_sqm"},
    )
    assert r_med.status_code == 200
    area_col = next(c for c in r_med.json()["profile"]["columns"] if c["name"] == "area_sqm")
    assert area_col["missing_count"] == 0

    r_mean = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "impute_mean", "column": "distance_to_city_centre"},
    )
    assert r_mean.status_code == 200
    dist_col = next(
        c for c in r_mean.json()["profile"]["columns"] if c["name"] == "distance_to_city_centre"
    )
    assert dist_col["missing_count"] == 0

    r_mode = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "impute_mode", "column": "location"},
    )
    assert r_mode.status_code == 200
    loc_col = next(c for c in r_mode.json()["profile"]["columns"] if c["name"] == "location")
    assert loc_col["missing_count"] == 0

    r_drop = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "remove_missing_rows"},
    )
    assert r_drop.status_code == 200
    assert r_drop.json()["profile"]["missing_cells"] == 0

    # 5. Fix dtypes
    r_dtype = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "fix_dtypes"},
    )
    assert r_dtype.status_code == 200
    bed_col = next(c for c in r_dtype.json()["profile"]["columns"] if c["name"] == "bedrooms")
    assert "int" in bed_col["dtype"].lower()


def test_iqr_outlier_inspection_and_handling() -> None:
    sid = _create_session_at_cleaning()

    insp = client.get(f"/api/sessions/{sid}/cleaning/outliers?column=area_sqm&iqr_multiplier=1.5")
    assert insp.status_code == 200
    report = insp.json()
    assert report["outlier_count"] >= 2
    assert report["lower_fence"] >= 0.0

    # Cap outliers -> 0 outliers remain at same multiplier
    cap_res = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={
            "operation": "handle_outliers",
            "column": "area_sqm",
            "outlier_strategy": "cap",
            "iqr_multiplier": 1.5,
        },
    )
    assert cap_res.status_code == 200
    after = client.get(
        f"/api/sessions/{sid}/cleaning/outliers?column=area_sqm&iqr_multiplier=1.5"
    ).json()
    assert after["outlier_count"] == 0


def test_remove_domain_anomalies_and_all_column_iqr_capping() -> None:
    sid = _create_session_at_cleaning()

    # 1. Remove domain anomalies -> anomaly_rows drops to 0 while preserving ~590+ valid rows
    res = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "remove_domain_anomalies"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["profile"]["anomaly_rows"] == 0
    assert body["session"]["dataset_status"]["anomaly_row_count"] == 0
    assert body["profile"]["total_rows"] >= 585

    # 2. Cap IQR outliers across all numeric columns in one step (column=None)
    cap_all = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={
            "operation": "handle_outliers",
            "column": None,
            "outlier_strategy": "cap",
            "iqr_multiplier": 1.5,
        },
    )
    assert cap_all.status_code == 200
    assert "all numeric columns" in cap_all.json()["last_operation_summary"]
    for col in ("area_sqm", "bathrooms", "property_age", "distance_to_city_centre", "price"):
        check = client.get(f"/api/sessions/{sid}/cleaning/outliers?column={col}&iqr_multiplier=1.5").json()
        assert check["outlier_count"] == 0


def test_eda_overview_analysis_builder_and_downstream_invalidation() -> None:
    sid = _create_session_at_cleaning()

    # Clean labels + duplicates + missing rows and complete Phase 2
    client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "standardize_categories", "column": "location"},
    )
    client.post(f"/api/sessions/{sid}/cleaning/apply", json={"operation": "remove_duplicates"})
    client.post(f"/api/sessions/{sid}/cleaning/apply", json={"operation": "remove_missing_rows"})
    comp2 = client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete")
    assert comp2.status_code == 200
    assert comp2.json()["phases"][2]["status"] == "available"  # EDA unlocked

    # Fetch EDA overview
    eda_res = client.get(f"/api/sessions/{sid}/eda/overview")
    assert eda_res.status_code == 200
    eda = eda_res.json()
    assert len(eda["price_histogram"]) >= 5
    assert len(eda["area_histogram"]) >= 5
    assert len(eda["bedroom_frequency"]) >= 3
    assert len(eda["area_vs_price_scatter"]) == eda["row_count"]
    assert len(eda["price_by_location"]) == 5  # 5 canonical locations
    assert len(eda["numerical_box_plots"]) == 6

    # Correlation matrix diagonal must be 1.0 and symmetric
    matrix = eda["correlation_matrix"]["matrix"]
    for i in range(len(matrix)):
        assert math.isclose(matrix[i][i], 1.0, abs_tol=1e-6)
        for j in range(len(matrix)):
            assert math.isclose(matrix[i][j], matrix[j][i], abs_tol=1e-6)

    # Box plots obey ordering min <= q25 <= median <= q75 <= max
    for bp in eda["numerical_box_plots"]:
        assert bp["min"] <= bp["q25"] <= bp["median"] <= bp["q75"] <= bp["max"]

    # Interactive Analysis Builder: correlation + scatter
    ab_res = client.post(
        f"/api/sessions/{sid}/eda/analyze",
        json={
            "column": "area_sqm",
            "analysis_type": "correlation",
            "second_column": "price",
            "chart_type": "scatter",
        },
    )
    assert ab_res.status_code == 200
    ab = ab_res.json()
    assert ab["primary_stats"]["variance"] is not None
    assert ab["primary_stats"]["iqr"] is not None
    assert ab["correlation"] is not None
    assert ab["correlation"]["sample_count"] == eda["row_count"]
    assert len(ab["scatter_data"]) == eda["row_count"]

    # Validation check: histogram on categorical column returns 422
    bad_ab = client.post(
        f"/api/sessions/{sid}/eda/analyze",
        json={"column": "location", "analysis_type": "distribution", "chart_type": "histogram"},
    )
    assert bad_ab.status_code == 422

    # Complete Phase 3 (EDA) -> unlocks Phase 4
    comp3 = client.post(f"/api/sessions/{sid}/phases/eda/complete")
    assert comp3.status_code == 200
    assert comp3.json()["phases"][2]["status"] == "completed"
    assert comp3.json()["phases"][3]["status"] == "available"

    # Modifying Phase 2 (cleaning) after Phase 3 completion must invalidate Phase 3 and lock Phase 4!
    mut_res = client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "fix_dtypes"},
    )
    assert mut_res.status_code == 200
    updated_phases = mut_res.json()["session"]["phases"]
    assert updated_phases[2]["status"] == "available"  # EDA invalidated back to available
    assert updated_phases[3]["status"] == "locked"     # Splitting locked again

