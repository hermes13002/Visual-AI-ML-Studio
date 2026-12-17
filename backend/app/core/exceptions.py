"""Domain exceptions and consistent HTTP error handling."""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class StudioError(Exception):
    """Base domain error mapped to a structured HTTP response."""

    def __init__(
        self,
        message: str,
        *,
        code: str = "studio_error",
        status_code: int = 400,
        details: dict | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.details = details or {}


class SessionNotFoundError(StudioError):
    def __init__(self, session_id: str) -> None:
        super().__init__(
            f"Experiment session '{session_id}' was not found.",
            code="session_not_found",
            status_code=404,
            details={"session_id": session_id},
        )


class ExperimentNotFoundError(StudioError):
    def __init__(self, experiment_id: str) -> None:
        super().__init__(
            f"Experiment '{experiment_id}' is not registered in the catalog.",
            code="experiment_not_found",
            status_code=404,
            details={"experiment_id": experiment_id},
        )


class PhaseLockedError(StudioError):
    def __init__(self, phase_id: str, required_phase: str) -> None:
        super().__init__(
            f"Phase '{phase_id}' is locked until '{required_phase}' is completed.",
            code="phase_locked",
            status_code=409,
            details={"phase_id": phase_id, "required_phase": required_phase},
        )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach consistent JSON error handlers to the FastAPI app."""

    @app.exception_handler(StudioError)
    async def handle_studio_error(_request: Request, exc: StudioError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                }
            },
        )

