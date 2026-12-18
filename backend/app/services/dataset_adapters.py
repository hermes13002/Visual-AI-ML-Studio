"""Built-in synthetic dataset generators (Classification & Clustering) and CSV upload adapter."""

from __future__ import annotations

import io
from typing import Any, Literal

import numpy as np
import pandas as pd

from app.core.config import settings
from app.core.exceptions import StudioError

TaskType = Literal["regression", "classification", "clustering"]

CHURN_DISCLAIMER = (
    "Synthetic SaaS/telecom customer dataset generated deterministically for educational ML "
    "experimentation. Values do not represent real customers."
)

SEGMENTATION_DISCLAIMER = (
    "Synthetic retail customer behaviour dataset generated deterministically for educational "
    "unsupervised clustering. Values do not represent real shoppers."
)

CHURN_FEATURES = [
    "tenure_months",
    "monthly_charges",
    "support_tickets",
    "usage_gb",
    "contract_type",
    "internet_service",
]
CHURN_TARGET = "churn"

SEGMENTATION_FEATURES = [
    "annual_income_k",
    "spending_score",
    "visit_frequency",
    "avg_basket_usd",
    "membership_years",
    "preferred_channel",
]

MAX_CSV_BYTES = settings.max_csv_bytes
MAX_CSV_ROWS = settings.max_csv_rows


def generate_customer_churn_dataset(
    seed: int = 42,
    n_records: int = 650,
) -> pd.DataFrame:
    """Generate a reproducible synthetic binary classification dataset with controlled data issues."""
    rng = np.random.default_rng(seed)
    n_base = n_records - 15

    tenure_months = rng.integers(1, 72, size=n_base).astype(float)
    contract_choices = ["Month-to-Month", "One Year", "Two Year"]
    contract_type = rng.choice(contract_choices, size=n_base, p=[0.52, 0.26, 0.22]).astype(object)
    internet_choices = ["Fiber", "DSL", "Mobile", "None"]
    internet_service = rng.choice(internet_choices, size=n_base, p=[0.45, 0.30, 0.15, 0.10]).astype(object)

    base_charge = np.where(
        internet_service == "Fiber",
        88.0,
        np.where(internet_service == "DSL", 58.0, np.where(internet_service == "Mobile", 42.0, 24.0)),
    )
    monthly_charges = np.clip(base_charge + rng.normal(0, 12.0, size=n_base), 18.0, 145.0)
    monthly_charges = np.round(monthly_charges, 2)

    support_tickets = rng.poisson(lam=np.where(contract_type == "Month-to-Month", 2.6, 1.1), size=n_base).astype(float)
    usage_gb = np.clip(
        rng.normal(loc=np.where(internet_service == "Fiber", 260, 120), scale=65, size=n_base),
        5.0,
        650.0,
    )
    usage_gb = np.round(usage_gb, 1)

    # Deterministic logistic churn probability with noise
    logit = (
        -1.35
        - 0.042 * tenure_months
        + 0.024 * monthly_charges
        + 0.48 * support_tickets
        - 0.002 * usage_gb
        + np.where(contract_type == "Month-to-Month", 1.25, np.where(contract_type == "One Year", -0.3, -1.1))
        + np.where(internet_service == "Fiber", 0.35, 0.0)
        + rng.normal(0, 0.55, size=n_base)
    )
    prob = 1.0 / (1.0 + np.exp(-logit))
    churn = np.where(prob >= 0.5, "Yes", "No")

    df = pd.DataFrame(
        {
            "tenure_months": tenure_months,
            "monthly_charges": monthly_charges,
            "support_tickets": support_tickets,
            "usage_gb": usage_gb,
            "contract_type": contract_type,
            "internet_service": internet_service,
            "churn": churn,
        }
    )

    # Controlled missing values (~5% across numeric & categorical features, never target)
    for col, count in [("monthly_charges", 16), ("usage_gb", 18), ("support_tickets", 10), ("contract_type", 8)]:
        idx = rng.choice(n_base, size=count, replace=False)
        df.loc[idx, col] = np.nan

    # Controlled inconsistent categorical labels
    inconsistent_map = {
        "Month-to-Month": "month-to-month",
        "One Year": "ONE YEAR",
        "Two Year": "two  year",
    }
    messy_idx = rng.choice(n_base, size=18, replace=False)
    for i in messy_idx:
        val = df.at[i, "contract_type"]
        if pd.notna(val) and str(val) in inconsistent_map:
            df.at[i, "contract_type"] = inconsistent_map[str(val)]

    # Controlled duplicate rows (15 exact duplicates)
    dup_indices = rng.choice(n_base, size=15, replace=False)
    df = pd.concat([df, df.iloc[dup_indices]], ignore_index=True)

    # Shuffle deterministically
    df = df.sample(frac=1.0, random_state=seed).reset_index(drop=True)
    return df


def generate_customer_segmentation_dataset(
    seed: int = 42,
    n_records: int = 500,
) -> pd.DataFrame:
    """Generate a reproducible synthetic unsupervised clustering dataset with 4 natural customer segments."""
    rng = np.random.default_rng(seed)
    n_base = n_records - 12
    sizes = [n_base // 4, n_base // 4, n_base // 4, n_base - 3 * (n_base // 4)]

    # 4 natural customer archetypes: VIP Big Spenders, Budget Loyalists, High-Income Cautious, Occasional Shoppers
    centers = [
        # income_k, spending_score, visit_freq, avg_basket, tenure_yrs, channel_probs
        (98.0, 82.0, 14.0, 185.0, 6.2, [0.55, 0.35, 0.10]),
        (36.0, 74.0, 12.5, 62.0, 4.5, [0.25, 0.55, 0.20]),
        (94.0, 24.0, 3.8, 120.0, 2.8, [0.45, 0.25, 0.30]),
        (42.0, 28.0, 4.2, 48.0, 1.9, [0.20, 0.35, 0.45]),
    ]
    channels = ["Mobile App", "Web", "In-Store"]

    rows: list[pd.DataFrame] = []
    for size, (inc, spend, freq, basket, yrs, c_probs) in zip(sizes, centers):
        part = pd.DataFrame(
            {
                "annual_income_k": np.round(np.clip(rng.normal(inc, 11.5, size), 15.0, 160.0), 1),
                "spending_score": np.round(np.clip(rng.normal(spend, 9.5, size), 1.0, 100.0), 1),
                "visit_frequency": np.round(np.clip(rng.normal(freq, 2.2, size), 1.0, 30.0), 1),
                "avg_basket_usd": np.round(np.clip(rng.normal(basket, 22.0, size), 12.0, 340.0), 2),
                "membership_years": np.round(np.clip(rng.normal(yrs, 1.3, size), 0.2, 14.0), 1),
                "preferred_channel": rng.choice(channels, size=size, p=c_probs).astype(object),
            }
        )
        rows.append(part)

    df = pd.concat(rows, ignore_index=True)

    # Controlled missing values
    for col, count in [("annual_income_k", 12), ("spending_score", 10), ("avg_basket_usd", 10), ("preferred_channel", 6)]:
        idx = rng.choice(len(df), size=count, replace=False)
        df.loc[idx, col] = np.nan

    # Controlled duplicate rows
    dup_idx = rng.choice(len(df), size=12, replace=False)
    df = pd.concat([df, df.iloc[dup_idx]], ignore_index=True)
    df = df.sample(frac=1.0, random_state=seed).reset_index(drop=True)
    return df


def suggest_task_and_target(df: pd.DataFrame) -> tuple[TaskType, str | None]:
    """Heuristically suggest a task type and default target column for an uploaded CSV."""
    cols = list(df.columns)
    if not cols:
        return "clustering", None

    # Prefer last non-ID-like column as target candidate
    candidate = cols[-1]
    series = df[candidate].dropna()
    if len(series) == 0:
        return "clustering", None

    n_unique = int(series.nunique())
    if pd.api.types.is_numeric_dtype(series):
        if n_unique <= 10 and n_unique >= 2:
            return "classification", candidate
        return "regression", candidate

    if 2 <= n_unique <= 15:
        return "classification", candidate

    return "clustering", None


def parse_uploaded_csv(
    *,
    csv_content: str,
    filename: str,
) -> tuple[pd.DataFrame, TaskType, str | None]:
    """Parse an uploaded CSV string safely into a Pandas DataFrame with validation."""
    raw_bytes = csv_content.encode("utf-8", errors="replace")
    if len(raw_bytes) == 0:
        raise StudioError("Uploaded CSV file is empty.", code="empty_csv", status_code=422)
    if len(raw_bytes) > MAX_CSV_BYTES:
        raise StudioError(
            "CSV exceeds the 5 MB limit for in-memory interactive sessions.",
            code="csv_too_large",
            status_code=422,
        )

    try:
        df = pd.read_csv(io.StringIO(csv_content))
    except Exception as exc:
        raise StudioError(
            f"Unable to parse CSV '{filename}': {exc}",
            code="invalid_csv",
            status_code=422,
        ) from exc

    # Clean whitespace from column names
    df.columns = [str(c).strip() for c in df.columns]
    # Drop completely empty columns
    df = df.dropna(axis=1, how="all")

    if len(df.columns) < 2:
        raise StudioError(
            "CSV must contain at least 2 non-empty columns.",
            code="insufficient_columns",
            status_code=422,
        )
    if len(df) < 12:
        raise StudioError(
            "CSV must contain at least 12 rows so splitting and model evaluation are meaningful.",
            code="insufficient_rows",
            status_code=422,
        )
    if len(df) > MAX_CSV_ROWS:
        df = df.iloc[:MAX_CSV_ROWS].copy()

    suggested_task, suggested_target = suggest_task_and_target(df)
    return df, suggested_task, suggested_target


def build_feature_input_schema(
    df: pd.DataFrame,
    feature_columns: list[str],
) -> list[dict[str, Any]]:
    """Build dynamic input field descriptors (min, max, median, step, categories) for Live Inference."""
    schema: list[dict[str, Any]] = []
    for col in feature_columns:
        if col not in df.columns:
            continue
        series = df[col].dropna()
        if pd.api.types.is_numeric_dtype(df[col]) and not pd.api.types.is_bool_dtype(df[col]):
            if len(series) == 0:
                min_v, max_v, med_v, step_v = 0.0, 100.0, 50.0, 1.0
                is_int = False
            else:
                min_v = float(series.min())
                max_v = float(series.max())
                med_v = float(series.median())
                if min_v == max_v:
                    max_v = min_v + 10.0
                is_int = bool(np.all(np.isclose(series.to_numpy(dtype=float) % 1.0, 0.0)))
                span = max_v - min_v
                step_v = 1.0 if is_int else round(max(span / 100.0, 0.01), 3)
            schema.append(
                {
                    "name": col,
                    "kind": "integer" if is_int else "numeric",
                    "min": round(min_v, 3),
                    "max": round(max_v, 3),
                    "default": int(round(med_v)) if is_int else round(med_v, 3),
                    "step": step_v,
                    "options": [],
                }
            )
        else:
            cats = [str(v) for v in series.astype(str).value_counts().index.tolist()[:30]]
            schema.append(
                {
                    "name": col,
                    "kind": "categorical",
                    "min": None,
                    "max": None,
                    "default": cats[0] if cats else "",
                    "step": None,
                    "options": cats,
                }
            )
    return schema

