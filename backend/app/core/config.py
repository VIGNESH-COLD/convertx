"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ConvertX"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "dev-insecure-secret-key-change-in-production"
    API_V1_PREFIX: str = "/api"

    ALLOWED_ORIGINS: str = "*"

    DATABASE_URL: str = "sqlite:///./convertx_data/convertx.db"

    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/1"
    USE_CELERY: bool = False
    MAX_CONCURRENT_WORKERS: int = 3

    STORAGE_BACKEND: str = "local"  # "local" or "r2"
    LOCAL_STORAGE_DIR: str = "./convertx_data/storage"
    TEMP_DIR: str = "./convertx_data/tmp"
    FILE_EXPIRATION_HOURS: int = 24

    R2_ACCOUNT_ID: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    R2_BUCKET_NAME: str = "convertx-files"
    R2_PUBLIC_URL: str = ""

    SUPABASE_URL: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_ANON_KEY: str = ""
    ALLOW_GUEST_AUTH: bool = True

    MAX_FILE_SIZE_MB: int = 250
    CHUNK_SIZE_MB: int = 5
    CONVERSION_TIMEOUT_SECONDS: int = 300
    MAX_ARCHIVE_UNCOMPRESSED_MB: int = 500
    MAX_ARCHIVE_FILES: int = 5000
    MAX_ARCHIVE_COMPRESSION_RATIO: int = 100
    RATE_LIMIT_PER_MINUTE: int = 60
    ENABLE_CLAMAV: bool = False
    CLAMAV_HOST: str = "localhost"
    CLAMAV_PORT: int = 3310
    ENABLE_BG_REMOVAL: bool = False

    @property
    def max_file_size_bytes(self) -> int:
        return self.MAX_FILE_SIZE_MB * 1024 * 1024

    @property
    def max_archive_uncompressed_bytes(self) -> int:
        return self.MAX_ARCHIVE_UNCOMPRESSED_MB * 1024 * 1024

    @property
    def cors_origins(self) -> List[str]:
        raw = self.ALLOWED_ORIGINS.strip()
        if raw == "*":
            return ["*"]
        return [item.strip() for item in raw.split(",") if item.strip()]

    @property
    def is_r2_configured(self) -> bool:
        return bool(
            self.STORAGE_BACKEND == "r2"
            and self.R2_ACCOUNT_ID
            and self.R2_ACCESS_KEY_ID
            and self.R2_SECRET_ACCESS_KEY
            and self.R2_BUCKET_NAME
        )

    def ensure_dirs(self) -> None:
        Path(self.LOCAL_STORAGE_DIR).mkdir(parents=True, exist_ok=True)
        Path(self.TEMP_DIR).mkdir(parents=True, exist_ok=True)
        if self.DATABASE_URL.startswith("sqlite:///"):
            db_path = self.DATABASE_URL.replace("sqlite:///", "", 1)
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings
