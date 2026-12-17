"""Tests for dataset profiling, interactive preview queries, and session isolation."""

from fastapi.testclient import TestClient

from app.main import app
from app.services.session_manager import session_manager

client = TestClient(app)


def _create_session() -> str:
    res = client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"})
    assert res.status_code == 201
    return str(res.json()["session_id"])


def test_dataset_profile_endpoint_computes_real_statistics() -> None:
    session_id = _create_session()
    res = client.get(f"/api/sessions/{session_id}/dataset/profile")
    assert res.status_code == 200
    profile = res.json()

    assert profile["is_synthetic"] is True
    assert profile["random_seed"] == 42
    assert profile["total_rows"] == 600
    assert profile["total_columns"] == 7
    assert profile["numeric_column_count"] == 6
    assert profile["categorical_column_count"] == 1
    assert profile["missing_cells"] >= 50
    assert profile["duplicate_rows"] >= 10
    assert profile["anomaly_rows"] >= 6
    assert profile["inconsistent_label_rows"] >= 20

    # Verify numerical summary histogram counts match non_null_count
    price_col = next(c for c in profile["columns"] if c["name"] == "price")
    assert price_col["role"] == "target"
    assert price_col["numerical_summary"] is not None
    hist_total = sum(b["count"] for b in price_col["numerical_summary"]["histogram"])
    assert hist_total == price_col["non_null_count"]
    assert price_col["numerical_summary"]["min"] <= price_col["numerical_summary"]["median"]
    assert price_col["numerical_summary"]["median"] <= price_col["numerical_summary"]["max"]

    # Verify categorical frequency summary distinguishes canonical vs inconsistent labels
    loc_col = next(c for c in profile["columns"] if c["name"] == "location")
    assert loc_col["categorical_summary"] is not None
    assert loc_col["categorical_summary"]["inconsistent_count"] == profile["inconsistent_label_rows"]
    freq_total = sum(f["count"] for f in loc_col["categorical_summary"]["frequencies"])
    assert freq_total == loc_col["non_null_count"]


def test_dataset_preview_pagination_sorting_and_filtering() -> None:
    session_id = _create_session()

    # Pagination & sorting descending by price
    res = client.get(
        f"/api/sessions/{session_id}/dataset/preview?page=1&page_size=10&sort_by=price&sort_dir=desc"
    )
    assert res.status_code == 200
    body = res.json()
    assert body["total_rows"] == 600
    assert body["filtered_rows"] == 600
    assert body["total_pages"] == 60
    assert len(body["rows"]) == 10
    prices = [r["values"]["price"] for r in body["rows"] if r["values"]["price"] is not None]
    assert prices == sorted(prices, reverse=True)

    # Quality filter: duplicates only
    dup_res = client.get(
        f"/api/sessions/{session_id}/dataset/preview?quality_filter=duplicates&page_size=50"
    )
    assert dup_res.status_code == 200
    dup_body = dup_res.json()
    assert dup_body["filtered_rows"] >= 10
    assert all(r["flags"]["is_duplicate"] for r in dup_body["rows"])

    # Quality filter: anomalies only
    anom_res = client.get(
        f"/api/sessions/{session_id}/dataset/preview?quality_filter=anomalies&page_size=50"
    )
    assert anom_res.status_code == 200
    anom_body = anom_res.json()
    assert anom_body["filtered_rows"] >= 6
    assert all(r["flags"]["is_anomaly"] for r in anom_body["rows"])

    # Global search filter
    search_res = client.get(
        f"/api/sessions/{session_id}/dataset/preview?search=waterfront&page_size=50"
    )
    assert search_res.status_code == 200
    assert search_res.json()["filtered_rows"] > 0

    # Invalid sort column returns structured 422
    bad_sort = client.get(f"/api/sessions/{session_id}/dataset/preview?sort_by=nonexistent")
    assert bad_sort.status_code == 422
    assert bad_sort.json()["error"]["code"] == "invalid_sort_column"


def test_session_isolation_for_datasets_and_phase_progress() -> None:
    session_a_id = _create_session()
    session_b_id = _create_session()
    assert session_a_id != session_b_id

    # Mutate session A's dataframe and complete Phase 1 on session A
    session_a = session_manager.get_session(session_a_id)
    session_a.cleaned_df = session_a.raw_df.dropna().copy()

    complete_res = client.post(f"/api/sessions/{session_a_id}/phases/data-understanding/complete")
    assert complete_res.status_code == 200
    a_state = complete_res.json()
    assert a_state["phases"][0]["status"] == "completed"
    assert a_state["phases"][1]["status"] == "available"

    # Session B must remain completely unaffected (raw 600 rows, Phase 1 available, Phase 2 locked)
    b_state = client.get(f"/api/sessions/{session_b_id}").json()
    assert b_state["dataset_status"]["stage"] == "raw"
    assert b_state["dataset_status"]["row_count"] == 600
    assert b_state["phases"][0]["status"] == "available"
    assert b_state["phases"][1]["status"] == "locked"

    b_profile = client.get(f"/api/sessions/{session_b_id}/dataset/profile").json()
    assert b_profile["total_rows"] == 600
    assert b_profile["missing_cells"] >= 50

