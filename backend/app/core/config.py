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
    default_random_seed: int = int(os.getenv("DEFAULT_RANDOM_SEED", "42"))
    synthetic_dataset_size: int = int(os.getenv("SYNTHETIC_DATASET_SIZE", "600"))


settings = Settings()
