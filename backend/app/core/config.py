"""Application configuration loaded from environment variables."""

import os
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables from root .env (or backend/.env if present)
BASE_DIR = Path(__file__).resolve().parents[3]  # REACH/
BACKEND_DIR = Path(__file__).resolve().parents[2]  # REACH/backend/

load_dotenv(BASE_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env", override=True)


class Settings:
    """Centralized settings for the REACH backend."""

    PROJECT_NAME: str = os.getenv("PROJECT_NAME", "REACH API")
    PROJECT_VERSION: str = os.getenv("PROJECT_VERSION", "0.1.0")
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")

    # Database URL: defaults to local SQLite; swap to postgresql+psycopg://... later
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{(BACKEND_DIR / 'reach.db').as_posix()}",
    )

    # JWT authentication configuration
    JWT_SECRET_KEY: str = os.getenv(
        "JWT_SECRET_KEY",
        "reach-hackathon-dev-secret-change-in-production",
    )
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(
        os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")
    )

    # Comma-separated list of allowed frontend origins for CORS
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173",
        ).split(",")
        if origin.strip()
    ]


settings = Settings()
