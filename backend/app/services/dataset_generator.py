"""Deterministic synthetic house-price dataset generator.

Generates ~600 synthetic residential property records using a fixed random seed
and an explainable pricing formula, then injects controlled data-quality issues
(missing values, exact duplicates, anomalies, and inconsistent location labels)
so users can inspect, clean, and model realistic tabular imperfections.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.core.config import settings

FEATURE_COLUMNS: tuple[str, ...] = (
    "area_sqm",
    "bedrooms",
    "bathrooms",
    "property_age",
    "location",
    "distance_to_city_centre",
)
TARGET_COLUMN = "price"
ALL_COLUMNS: tuple[str, ...] = (*FEATURE_COLUMNS, TARGET_COLUMN)

CANONICAL_LOCATIONS: tuple[str, ...] = (
    "Downtown",
    "Midtown",
    "Suburb",
    "Waterfront",
    "Rural",
)

LOCATION_PREMIUMS: dict[str, float] = {
    "Waterfront": 145_000.0,
    "Downtown": 95_000.0,
    "Midtown": 55_000.0,
    "Suburb": 20_000.0,
    "Rural": -25_000.0,
}

LOCATION_DISTANCE_RANGES: dict[str, tuple[float, float]] = {
    "Downtown": (0.4, 3.5),
    "Midtown": (2.5, 8.0),
    "Waterfront": (1.5, 11.0),
    "Suburb": (7.0, 20.0),
    "Rural": (18.0, 42.0),
}

SYNTHETIC_DISCLAIMER = (
    "Synthetic dataset generated deterministically for educational ML experimentation "
    "(seed=42). Values do not represent real property-market transactions."
)


def generate_house_price_dataset(
    total_rows: int = settings.synthetic_dataset_size,
    seed: int = settings.default_random_seed,
) -> pd.DataFrame:
    """Generate a reproducible synthetic house-price DataFrame with controlled defects.

    Formula (before controlled anomalies & noise):
        price = 75_000
                + area_sqm * 2_450
                + bedrooms * 18_500
                + bathrooms * 14_000
                - property_age * 1_150
                - distance_to_city_centre * 3_200
                + location_premium
                + N(0, 16_000)
    """
    if total_rows < 50:
        raise ValueError("total_rows must be at least 50 to inject controlled defects.")

    rng = np.random.default_rng(seed)

    duplicate_count = 15
    base_count = total_rows - duplicate_count

    # 1. Sample canonical locations with realistic proportions
    location_probs = [0.22, 0.24, 0.28, 0.14, 0.12]
    locations = rng.choice(CANONICAL_LOCATIONS, size=base_count, p=location_probs)

    # 2. Generate correlated structural features
    bedrooms = rng.choice([1, 2, 3, 4, 5], size=base_count, p=[0.12, 0.25, 0.34, 0.20, 0.09])

    # Area scales logically with bedrooms plus realistic spread
    base_area = 38.0 + bedrooms * 28.0 + rng.normal(0.0, 16.0, size=base_count)
    area_sqm = np.clip(np.round(base_area, 1), 32.0, 320.0)

    # Bathrooms correlate with bedrooms (at least 1, at most bedrooms + 1)
    bath_offset = rng.choice([-1, 0, 1], size=base_count, p=[0.35, 0.50, 0.15])
    bathrooms = np.clip(bedrooms + bath_offset, 1, 5).astype(float)

    # Property age in years (0 to 75, slightly older in Downtown/Midtown)
    age_shift = np.where(np.isin(locations, ["Downtown", "Midtown"]), 10.0, 0.0)
    property_age = np.clip(
        np.round(rng.gamma(shape=2.4, scale=9.0, size=base_count) + age_shift),
        0.0,
        80.0,
    )

    # Distance to city centre depends on location zone
    distance_to_city_centre = np.empty(base_count, dtype=float)
    for loc, (low, high) in LOCATION_DISTANCE_RANGES.items():
        mask = locations == loc
        distance_to_city_centre[mask] = np.round(rng.uniform(low, high, size=int(mask.sum())), 2)

    # 3. Deterministic explainable pricing formula + realistic Gaussian noise
    loc_premium = np.array([LOCATION_PREMIUMS[loc] for loc in locations], dtype=float)
    noise = rng.normal(0.0, 16_000.0, size=base_count)
    raw_price = (
        75_000.0
        + area_sqm * 2_450.0
        + bedrooms * 18_500.0
        + bathrooms * 14_000.0
        - property_age * 1_150.0
        - distance_to_city_centre * 3_200.0
        + loc_premium
        + noise
    )
    price = np.round(np.clip(raw_price, 65_000.0, 1_150_000.0), -2)

    df = pd.DataFrame(
        {
            "area_sqm": area_sqm,
            "bedrooms": bedrooms.astype(float),
            "bathrooms": bathrooms,
            "property_age": property_age,
            "location": pd.Series(locations, dtype="object"),
            "distance_to_city_centre": distance_to_city_centre,
            "price": price,
        }
    )

    # 4. Inject inconsistent categorical labels (~32 rows)
    label_variants: dict[str, list[str]] = {
        "Downtown": ["downtown", "DownTown ", "DOWNTOWN"],
        "Midtown": ["midtown", "Mid-Town", " midtown"],
        "Suburb": ["suburb", "Sub-urb", "SUBURB"],
        "Waterfront": ["waterfront", "Water Front", "WATERFRONT"],
        "Rural": ["rural", "RURAL", "Rural "],
    }
    inconsistent_indices = rng.choice(base_count, size=32, replace=False)
    for idx in inconsistent_indices:
        canonical = str(df.at[idx, "location"])
        variants = label_variants[canonical]
        df.at[idx, "location"] = str(rng.choice(variants))

    # 5. Inject controlled anomalous records (8 rows, distinct from inconsistent labels)
    remaining_pool = np.setdiff1d(np.arange(base_count), inconsistent_indices)
    anomaly_indices = rng.choice(remaining_pool, size=8, replace=False)
    df.at[anomaly_indices[0], "area_sqm"] = 980.0
    df.at[anomaly_indices[1], "area_sqm"] = -45.0
    df.at[anomaly_indices[2], "property_age"] = 240.0
    df.at[anomaly_indices[3], "property_age"] = -8.0
    df.at[anomaly_indices[4], "distance_to_city_centre"] = 185.0
    df.at[anomaly_indices[5], "price"] = 3_450_000.0
    df.at[anomaly_indices[6], "price"] = 9_500.0
    df.at[anomaly_indices[7], "bathrooms"] = 14.0

    # 6. Inject missing values across features & a few target rows (avoiding anomaly rows)
    clean_pool = np.setdiff1d(np.arange(base_count), anomaly_indices)
    missing_plan: dict[str, int] = {
        "area_sqm": 14,
        "bathrooms": 12,
        "property_age": 16,
        "location": 10,
        "distance_to_city_centre": 11,
        "price": 3,
    }
    for col, count in missing_plan.items():
        chosen = rng.choice(clean_pool, size=count, replace=False)
        df.loc[chosen, col] = np.nan

    # 7. Append exact duplicate rows to reach total_rows
    dup_source_indices = rng.choice(clean_pool, size=duplicate_count, replace=False)
    duplicates = df.iloc[dup_source_indices].copy()
    combined = pd.concat([df, duplicates], ignore_index=True)

    # Deterministically shuffle row order so duplicates/anomalies are distributed naturally
    shuffled = combined.sample(frac=1.0, random_state=seed).reset_index(drop=True)
    return shuffled

