"""Tests for Milestone 3B: Leakage-safe splitting, preprocessing, and feature engineering."""

import math
import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.services.splitting_features import (
    build_and_fit_preprocessor,
    compute_derived_series,
)

client = TestClient(app)


def _create_session_at_splitting() -> str:
    sid = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    client.post(f"/api/sessions/{sid}/phases/data-understanding/complete")
    client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "standardize_categories", "column": "location"},
    )
    client.post(f"/api/sessions/{sid}/cleaning/apply", json={"operation": "remove_duplicates"})
    client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete")
    client.post(f"/api/sessions/{sid}/phases/eda/complete")
    return sid


def test_preprocessor_prevents_data_leakage_and_omits_scaling() -> None:
    """Imputers and OneHotEncoder must be fitted strictly on X_train, never X_test."""
    X_train = pd.DataFrame(
        {
            "area_sqm": [80.0, 100.0, 120.0, np.nan],
            "location": ["Downtown", "Downtown", "Suburb", None],
        }
    )
    # Test set has extreme area (99999), a NaN area, and an unseen category ("Mars")
    X_test = pd.DataFrame(
        {
            "area_sqm": [99_999.0, np.nan],
            "location": ["Mars", None],
        }
    )

    fitted = build_and_fit_preprocessor(X_train, X_test)
    enc_names = fitted["encoded_feature_names"]
    X_train_enc = fitted["X_train_encoded"]
    X_test_enc = fitted["X_test_encoded"]

    # 1. Training median of [80, 100, 120] is 100.0 — NOT affected by 99999 in X_test!
    area_idx = enc_names.index("area_sqm")
    assert math.isclose(X_train_enc[3, area_idx], 100.0)
    assert math.isclose(X_test_enc[1, area_idx], 100.0)

    # 2. Unscaled numeric values preserved for DecisionTreeRegressor interpretability
    assert math.isclose(X_train_enc[0, area_idx], 80.0)
    assert math.isclose(X_test_enc[0, area_idx], 99_999.0)

    # 3. Unseen test category "Mars" must NOT appear in encoded columns, and encodes to all zeros
    assert "location_Mars" not in enc_names
    assert "location_Downtown" in enc_names
    assert "location_Suburb" in enc_names
    dt_idx = enc_names.index("location_Downtown")
    sub_idx = enc_names.index("location_Suburb")
    assert X_test_enc[0, dt_idx] == 0.0 and X_test_enc[0, sub_idx] == 0.0
    # Missing test location imputed with training mode ("Downtown")
    assert X_test_enc[1, dt_idx] == 1.0


def test_derived_feature_calculations_and_division_by_zero_guards() -> None:
    df = pd.DataFrame(
        {
            "area_sqm": [120.0, 100.0, -40.0, np.nan],
            "bedrooms": [3.0, 0.0, 2.0, 2.0],
            "bathrooms": [2.0, 1.0, 1.0, np.nan],
            "property_age": [3.0, 12.0, 25.0, -5.0],
            "distance_to_city_centre": [2.5, 8.0, 18.0, -1.0],
        }
    )

    apb, apb_guarded = compute_derived_series(df, "area_per_bedroom")
    assert math.isclose(apb.iloc[0], 40.0)
    assert pd.isna(apb.iloc[1])  # division by zero guarded
    assert pd.isna(apb.iloc[2])  # negative area guarded
    assert pd.isna(apb.iloc[3])  # missing area guarded
    assert apb_guarded == 3

    bpb, bpb_guarded = compute_derived_series(df, "bathrooms_per_bedroom")
    assert math.isclose(bpb.iloc[0], 0.667, abs_tol=1e-3)
    assert pd.isna(bpb.iloc[1])  # division by zero guarded
    assert bpb_guarded == 2

    age_grp, age_guarded = compute_derived_series(df, "property_age_group")
    assert age_grp.iloc[0] == "New (0-5 yrs)"
    assert age_grp.iloc[1] == "Modern (6-15 yrs)"
    assert age_grp.iloc[2] == "Established (16-35 yrs)"
    assert pd.isna(age_grp.iloc[3])  # negative age guarded
    assert age_guarded == 1

    dist_cat, dist_guarded = compute_derived_series(df, "distance_category")
    assert dist_cat.iloc[0] == "Core (<5 km)"
    assert dist_cat.iloc[1] == "Inner (5-12 km)"
    assert dist_cat.iloc[2] == "Outer (12-25 km)"
    assert pd.isna(dist_cat.iloc[3])  # negative distance guarded
    assert dist_guarded == 1


def test_splitting_and_feature_engineering_api_lifecycle_and_invalidation() -> None:
    sid = _create_session_at_splitting()

    # Invalid split percentages rejected
    bad_split = client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 70, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    assert bad_split.status_code == 422

    # Valid 80/20 split
    split_res = client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    assert split_res.status_code == 200
    split_body = split_res.json()
    assert split_body["configured"] is True
    assert split_body["train_rows"] + split_body["test_rows"] == split_body["total_usable_rows"]
    assert split_body["session"]["phases"][3]["status"] == "completed"
    assert split_body["session"]["phases"][4]["status"] == "available"  # Feature Engineering unlocked

    # Preview derived feature does NOT activate it
    prev_res = client.get(f"/api/sessions/{sid}/features/preview?feature=area_per_bedroom")
    assert prev_res.status_code == 200
    assert prev_res.json()["feature"]["is_active"] is False

    base_state = client.get(f"/api/sessions/{sid}/features").json()
    base_count = base_state["encoded_feature_count"]

    # Add numeric derived feature -> encoded count increases by 1
    add1 = client.post(
        f"/api/sessions/{sid}/features/add",
        json={"feature_name": "area_per_bedroom"},
    ).json()
    assert "area_per_bedroom" in add1["active_derived_features"]
    assert "area_per_bedroom" in add1["encoded_feature_names"]
    assert add1["encoded_feature_count"] == base_count + 1

    # Add categorical derived feature -> one-hot encoded columns added
    add2 = client.post(
        f"/api/sessions/{sid}/features/add",
        json={"feature_name": "property_age_group"},
    ).json()
    assert any(c.startswith("property_age_group_") for c in add2["encoded_feature_names"])
    assert add2["encoded_feature_count"] > add1["encoded_feature_count"]

    # Remove numeric derived feature -> excluded from encoded columns
    rem1 = client.post(
        f"/api/sessions/{sid}/features/remove",
        json={"feature_name": "area_per_bedroom"},
    ).json()
    assert "area_per_bedroom" not in rem1["active_derived_features"]
    assert "area_per_bedroom" not in rem1["encoded_feature_names"]

    # Complete Phase 5 -> unlocks Phase 6 (Model Training)
    comp5 = client.post(f"/api/sessions/{sid}/phases/feature-engineering/complete")
    assert comp5.status_code == 200
    assert comp5.json()["phases"][4]["status"] == "completed"
    assert comp5.json()["phases"][5]["status"] == "available"

    # Re-configuring Phase 4 split must invalidate Phase 5 and lock Phase 6!
    resplit = client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 75, "test_pct": 25, "random_seed": 7, "shuffle": True},
    )
    assert resplit.status_code == 200
    phases = resplit.json()["session"]["phases"]
    assert phases[4]["status"] == "available"  # Feature engineering invalidated
    assert phases[5]["status"] == "locked"     # Model training locked again

