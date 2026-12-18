"""API route for the real 64->32->16->10 Handwritten Digits Neural Network Lab."""

from typing import Any
from fastapi import APIRouter, Response

from app.services.digits_nn import get_cached_digits_nn

router = APIRouter(prefix="/labs", tags=["neural-labs"])


@router.get("/digits-nn")
def get_digits_neural_network(response: Response) -> dict[str, Any]:
    """Return real trained Adam MLP epoch snapshots, loss history, test samples, and mistakes."""
    response.headers["Cache-Control"] = "public, max-age=86400"
    return get_cached_digits_nn()

