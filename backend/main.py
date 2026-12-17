"""FastAPI application entrypoint for REACH."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import app.models  # noqa: F401 - ensure all ORM models are registered on Base
from app.api.routes.admin import router as admin_router
from app.api.routes.auth import router as auth_router
from app.api.routes.donations import router as donations_router
from app.api.routes.health import router as health_router
from app.api.routes.location import router as location_router
from app.api.routes.matching import router as matching_router
from app.api.routes.notifications import router as notifications_router
from app.api.routes.receiver import router as receiver_router
from app.api.routes.requests import router as requests_router
from app.core.config import settings
from app.db.seed import ensure_schema_updates, seed_demo_data
from app.db.session import Base, SessionLocal, engine


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize database tables and seed demo records on startup."""
    Base.metadata.create_all(bind=engine)
    ensure_schema_updates(engine)
    db = SessionLocal()
    try:
        seed_demo_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.PROJECT_VERSION,
    description="Resource Exchange and Community Help (REACH) Backend API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(donations_router)
app.include_router(receiver_router)
app.include_router(requests_router)
app.include_router(matching_router)
app.include_router(notifications_router)
app.include_router(admin_router)
app.include_router(location_router)


@app.get("/", tags=["root"])
def root() -> dict[str, str]:
    """Provide basic API metadata."""
    return {
        "message": "REACH API is running",
        "tagline": "Surplus to support, one connection at a time.",
        "docs": "/docs",
    }
