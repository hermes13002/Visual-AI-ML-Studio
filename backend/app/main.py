"""FastAPI entrypoint for the Interactive Visual AI & Machine Learning Studio."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import (
    cleaning_eda,
    digits_nn,
    evaluation_inference,
    experiments,
    health,
    model_training,
    sessions,
    splitting_features,
)
from app.core.config import settings
from app.core.exceptions import register_exception_handlers


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_title,
        version=settings.app_version,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_origin_regex=settings.cors_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    app.include_router(health.router, prefix=settings.api_prefix)
    app.include_router(experiments.router, prefix=settings.api_prefix)
    app.include_router(experiments.algorithms_router, prefix=settings.api_prefix)
    app.include_router(sessions.router, prefix=settings.api_prefix)
    app.include_router(cleaning_eda.router, prefix=settings.api_prefix)
    app.include_router(splitting_features.router, prefix=settings.api_prefix)
    app.include_router(model_training.router, prefix=settings.api_prefix)
    app.include_router(evaluation_inference.router, prefix=settings.api_prefix)
    app.include_router(digits_nn.router, prefix=settings.api_prefix)

    return app


app = create_app()

