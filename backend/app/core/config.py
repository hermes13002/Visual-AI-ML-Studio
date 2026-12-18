"""Application configuration loaded from environment variables with safe defaults."""

import os
from dataclasses import dataclass


def _parse_origins(raw: str) -> tuple[str, ...]:
    return tuple(origin.strip() for origin in raw.split(",") if origin.strip())


@dataclass(frozen=True)
class Settings:
    app_title: str = os.getenv("APP_TITLE", "Interactive Visual AI & ML Studio API")
    app_version: str = os.getenv("APP_VERSION", "0.2.0")
    api_prefix: str = os.getenv("API_PREFIX", "/api")
    cors_origins: tuple[str, ...] = _parse_origins(
        os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    )
    cors_origin_regex: str | None = os.getenv("CORS_ORIGIN_REGEX") or None
    default_random_seed: int = int(os.getenv("DEFAULT_RANDOM_SEED", "42"))
    synthetic_dataset_size: int = int(os.getenv("SYNTHETIC_DATASET_SIZE", "600"))
    # Production memory & abuse guardrails
    max_sessions: int = int(os.getenv("MAX_SESSIONS", "80"))
    session_ttl_minutes: int = int(os.getenv("SESSION_TTL_MINUTES", "45"))
    max_cleaning_snapshots: int = int(os.getenv("MAX_CLEANING_SNAPSHOTS", "5"))
    max_csv_bytes: int = int(os.getenv("MAX_CSV_BYTES", str(3 * 1024 * 1024)))
    max_csv_rows: int = int(os.getenv("MAX_CSV_ROWS", "5000"))
    max_agglomerative_rows: int = int(os.getenv("MAX_AGGLOMERATIVE_ROWS", "2500"))
    silhouette_sample_size: int = int(os.getenv("SILHOUETTE_SAMPLE_SIZE", "2000"))
    rate_limit_enabled: bool = os.getenv("RATE_LIMIT_ENABLED", "true").lower() in ("1", "true", "yes")
    rate_limit_train_per_min: int = int(os.getenv("RATE_LIMIT_TRAIN_PER_MIN", "30"))
    rate_limit_upload_per_min: int = int(os.getenv("RATE_LIMIT_UPLOAD_PER_MIN", "10"))


settings = Settings()
