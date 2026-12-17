"""Tests for deterministic synthetic house-price dataset generation."""

import pandas as pd

from app.services.dataset_generator import (
    ALL_COLUMNS,
    CANONICAL_LOCATIONS,
    generate_house_price_dataset,
)


def test_dataset_is_deterministic_with_fixed_seed() -> None:
    df_a = generate_house_price_dataset(total_rows=600, seed=42)
    df_b = generate_house_price_dataset(total_rows=600, seed=42)
    pd.testing.assert_frame_equal(df_a, df_b)


def test_dataset_schema_and_size() -> None:
    df = generate_house_price_dataset(total_rows=600, seed=42)
    assert len(df) == 600
    assert tuple(df.columns) == ALL_COLUMNS


def test_dataset_contains_controlled_quality_issues() -> None:
    df = generate_house_price_dataset(total_rows=600, seed=42)

    # 1. Missing values present across multiple columns
    assert int(df.isna().sum().sum()) >= 50
    assert int(df["area_sqm"].isna().sum()) > 0
    assert int(df["location"].isna().sum()) > 0

    # 2. Exact duplicate rows present
    assert int(df.duplicated().sum()) >= 10

    # 3. Inconsistent categorical labels present
    observed_locations = set(df["location"].dropna().unique())
    non_canonical = observed_locations - set(CANONICAL_LOCATIONS)
    assert len(non_canonical) >= 5

    # 4. Controlled anomalies present (negative area/age or extreme prices)
    assert (df["area_sqm"] < 0).any() or (df["area_sqm"] > 800).any()
    assert (df["property_age"] < 0).any() or (df["property_age"] > 150).any()
    assert (df["price"] > 2_000_000).any()


def test_dataset_pricing_formula_signal_is_explainable() -> None:
    df = generate_house_price_dataset(total_rows=600, seed=42)
    valid = df.dropna(subset=["area_sqm", "price"])
    valid = valid[(valid["area_sqm"] > 0) & (valid["area_sqm"] < 400) & (valid["price"] < 1_500_000)]
    corr = valid["area_sqm"].corr(valid["price"])
    assert corr > 0.70

