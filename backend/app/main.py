"""ConvertX FastAPI application entrypoint."""

import logging
import shutil
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from app.api.routes import auth, convert, formats, history, preview, upload
from app.core.config import get_settings
from app.core.security import limiter
from app.models.database import init_db
from app.workers.cleanup import cleanup_expired_files

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("convertx")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.ensure_dirs()
    init_db()
    # Reap any expired files from prior runs
    try:
        res = cleanup_expired_files()
        logger.info("Startup cleanup: %s", res)
    except Exception as exc:
        logger.warning("Startup cleanup skipped: %s", exc)
    logger.info("ConvertX API v%s started (storage=%s, celery=%s)", settings.APP_VERSION, settings.STORAGE_BACKEND, settings.USE_CELERY)
    yield


settings = get_settings()

app = FastAPI(
    title="ConvertX Universal File Converter API",
    version=settings.APP_VERSION,
    description="Production-oriented universal file conversion API powered by LibreOffice, FFmpeg, Pillow, Pandoc, and py7zr.",
    lifespan=lifespan,
)

app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={"detail": "Rate limit exceeded. Please wait a moment and try again."},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API routers
prefix = settings.API_V1_PREFIX
app.include_router(formats.router, prefix=prefix)
app.include_router(auth.router, prefix=prefix)
app.include_router(upload.router, prefix=prefix)
app.include_router(convert.router, prefix=prefix)
app.include_router(history.router, prefix=prefix)
app.include_router(preview.router, prefix=prefix)


@app.get("/health")
def health_check():
    engines = {
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "ffprobe": bool(shutil.which("ffprobe")),
        "libreoffice": bool(shutil.which("libreoffice")),
        "pandoc": bool(shutil.which("pandoc")),
        "imagemagick": bool(shutil.which("convert")),
        "ghostscript": bool(shutil.which("gs")),
        "7z": bool(shutil.which("7z")),
        "unrar": bool(shutil.which("unrar") or shutil.which("unrar-free")),
        "heif_convert": bool(shutil.which("heif-convert")),
    }
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "storage_backend": "r2" if settings.is_r2_configured else "local",
        "celery_enabled": settings.USE_CELERY,
        "engines": engines,
    }


@app.get("/")
def root():
    return {
        "name": "ConvertX API",
        "version": settings.APP_VERSION,
        "docs": "/docs",
        "health": "/health",
    }
