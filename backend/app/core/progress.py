"""Real-time job progress tracker with Redis pub/sub support and in-memory fallback.

Allows background workers (Celery or threadpool) to emit real percentage updates,
status messages, and ETA values streamed over WebSockets and polling endpoints.
"""

import json
import threading
import time
from typing import Any, Callable, Dict, List, Optional

from app.core.config import get_settings

try:
    import redis  # type: ignore

    HAS_REDIS = True
except Exception:
    HAS_REDIS = False


class ProgressTracker:
    """Thread-safe progress hub with optional Redis synchronization."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._states: Dict[str, Dict[str, Any]] = {}
        self._cancelled: set[str] = set()
        self._subscribers: Dict[str, List[Callable[[Dict[str, Any]], None]]] = {}
        self._redis_client: Optional[Any] = None
        self._redis_checked = False

    def _get_redis(self) -> Optional[Any]:
        if not self._redis_checked:
            self._redis_checked = True
            settings = get_settings()
            if HAS_REDIS and settings.USE_CELERY and settings.REDIS_URL:
                try:
                    client = redis.from_url(settings.REDIS_URL, decode_responses=True)
                    client.ping()
                    self._redis_client = client
                except Exception:
                    self._redis_client = None
        return self._redis_client

    def publish(
        self,
        job_id: str,
        status: str,
        progress: float,
        message: str = "",
        eta_seconds: Optional[float] = None,
        extra: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "job_id": job_id,
            "status": status,
            "progress": round(max(0.0, min(100.0, float(progress))), 1),
            "message": message,
            "eta_seconds": round(eta_seconds, 1) if eta_seconds is not None else None,
            "timestamp": time.time(),
        }
        if extra:
            payload.update(extra)

        with self._lock:
            self._states[job_id] = payload
            callbacks = list(self._subscribers.get(job_id, []))

        for cb in callbacks:
            try:
                cb(payload)
            except Exception:
                pass

        rc = self._get_redis()
        if rc is not None:
            try:
                encoded = json.dumps(payload)
                rc.setex(f"convertx:job:{job_id}", 3600, encoded)
                rc.publish(f"convertx:progress:{job_id}", encoded)
            except Exception:
                pass

        return payload

    def get(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            if job_id in self._states:
                return dict(self._states[job_id])

        rc = self._get_redis()
        if rc is not None:
            try:
                raw = rc.get(f"convertx:job:{job_id}")
                if raw:
                    return json.loads(raw)
            except Exception:
                pass
        return None

    def request_cancel(self, job_id: str) -> None:
        with self._lock:
            self._cancelled.add(job_id)
        rc = self._get_redis()
        if rc is not None:
            try:
                rc.setex(f"convertx:cancel:{job_id}", 3600, "1")
            except Exception:
                pass

    def is_cancelled(self, job_id: str) -> bool:
        with self._lock:
            if job_id in self._cancelled:
                return True
        rc = self._get_redis()
        if rc is not None:
            try:
                return bool(rc.get(f"convertx:cancel:{job_id}"))
            except Exception:
                pass
        return False

    def clear_cancel(self, job_id: str) -> None:
        with self._lock:
            self._cancelled.discard(job_id)

    def subscribe(self, job_id: str, callback: Callable[[Dict[str, Any]], None]) -> None:
        with self._lock:
            self._subscribers.setdefault(job_id, []).append(callback)

    def unsubscribe(self, job_id: str, callback: Callable[[Dict[str, Any]], None]) -> None:
        with self._lock:
            cbs = self._subscribers.get(job_id)
            if cbs and callback in cbs:
                cbs.remove(callback)
                if not cbs:
                    self._subscribers.pop(job_id, None)


progress_tracker = ProgressTracker()
