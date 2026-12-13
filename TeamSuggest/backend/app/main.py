from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core import health as health_checks
from app.core.errors import install_error_handlers
from app.core.logging import setup_logging
from app.middleware.http import BodySizeLimitMiddleware, RequestContextMiddleware


def create_app() -> FastAPI:
    s = get_settings()
    setup_logging(s.log_level)
    app = FastAPI(
        title="TeamSuggest API", version="1.0.0",
        docs_url="/docs" if s.docs_enabled else None,
        redoc_url=None, openapi_url="/openapi.json" if s.docs_enabled else None,
    )
    install_error_handlers(app)

    # Order matters: the LAST added middleware is the OUTERMOST.
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=s.max_request_bytes)
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_credentials=True,
                       allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
                       allow_headers=["Authorization", "Content-Type"], max_age=600)
    app.add_middleware(RequestContextMiddleware, hsts=s.is_production)

    app.include_router(api_router)

    @app.get("/", include_in_schema=False)
    def root():
        return {
            "service": "teamsuggest-api",
            "status": "ok",
            "health": "/health",
            "docs": "/docs" if s.docs_enabled else None,
        }

    @app.get("/health", tags=["ops"])
    def health():
        """Liveness: the process is up (no DB call). Used by Render's health check."""
        return health_checks.liveness()

    @app.get("/health/ready", tags=["ops"])
    def ready():
        """Readiness: DB round-trip + migrations at head. 503 otherwise (no internal detail in the body)."""
        ok, body = health_checks.readiness()
        return JSONResponse(body, status_code=200 if ok else 503)

    return app


app = create_app()
