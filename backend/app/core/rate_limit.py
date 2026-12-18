"""Zero-dependency sliding-window per-IP rate limiter for production endpoints."""

from __future__ import annotations

import os
import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.config import settings
from app.core.exceptions import StudioError


class SlidingWindowRateLimiter:
    """In-memory per-IP sliding window rate limiter (60-second window)."""

    def __init__(self, max_requests: int, window_seconds: int = 60, scope: str = "api") -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.scope = scope
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def _client_ip(self, request: Request) -> str:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return request.client.host if request.client else "unknown"

    def __call__(self, request: Request) -> None:
        if not settings.rate_limit_enabled or os.getenv("PYTEST_CURRENT_TEST"):
            return

        now = time.monotonic()
        cutoff = now - self.window_seconds
        ip = self._client_ip(request)
        bucket = self._hits[ip]

        while bucket and bucket[0] < cutoff:
            bucket.popleft()

        if len(bucket) >= self.max_requests:
            raise StudioError(
                f"Rate limit exceeded for {self.scope} ({self.max_requests} requests per {self.window_seconds}s). Please wait a moment and try again.",
                code="rate_limit_exceeded",
                status_code=429,
            )

        bucket.append(now)

        # Prevent unbounded IP key growth
        if len(self._hits) > 2000:
            stale_ips = [k for k, q in self._hits.items() if not q or q[-1] < cutoff]
            for k in stale_ips:
                self._hits.pop(k, None)


train_rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.rate_limit_train_per_min,
    window_seconds=60,
    scope="model training",
)

upload_rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.rate_limit_upload_per_min,
    window_seconds=60,
    scope="CSV upload",
)

