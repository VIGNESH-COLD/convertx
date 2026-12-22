"""Celery application configuration with Redis broker and periodic temp-file cleanup beat schedule."""

from celery import Celery
from celery.schedules import crontab

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "convertx",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=["app.workers.conversion_worker"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=settings.CONVERSION_TIMEOUT_SECONDS + 30,
    task_soft_time_limit=settings.CONVERSION_TIMEOUT_SECONDS,
    worker_prefetch_multiplier=1,
    beat_schedule={
        "cleanup-expired-files-hourly": {
            "task": "app.workers.conversion_worker.cleanup_expired_files_task",
            "schedule": crontab(minute=15),
        }
    },
)
