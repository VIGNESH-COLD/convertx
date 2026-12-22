"""Storage adapter interfaces, local disk storage, and Cloudflare R2 (S3-compatible) storage."""

import hashlib
import os
import shutil
import tempfile
import uuid
from abc import ABC, abstractmethod
from contextlib import contextmanager
from pathlib import Path
from typing import Generator, Optional

from app.core.config import get_settings

try:
    import boto3
    from botocore.config import Config as BotoConfig

    HAS_BOTO3 = True
except Exception:
    HAS_BOTO3 = False


class StorageBackend(ABC):
    name: str

    @abstractmethod
    def save_file(self, local_path: Path, key: str, content_type: str = "application/octet-stream") -> str:
        """Persist a local file under the specified storage key."""

    @abstractmethod
    def save_bytes(self, data: bytes, key: str, content_type: str = "application/octet-stream") -> str:
        """Persist raw bytes under the specified storage key."""

    @abstractmethod
    def download_to(self, key: str, destination: Path) -> Path:
        """Download a stored object to a local path."""

    @abstractmethod
    def delete(self, key: str) -> None:
        """Delete a stored object safely."""

    @abstractmethod
    def exists(self, key: str) -> bool:
        """Check whether a stored object exists."""

    def get_local_path(self, key: str) -> Optional[Path]:
        """Return direct filesystem path if stored locally, else None."""
        return None

    def get_presigned_url(self, key: str, filename: str, expires_in: int = 3600) -> Optional[str]:
        """Return a presigned download URL if supported by backend."""
        return None


class LocalStorage(StorageBackend):
    name = "local"

    def __init__(self, root_dir: str) -> None:
        self.root = Path(root_dir).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _resolve(self, key: str) -> Path:
        safe_key = key.lstrip("/").replace("..", "")
        target = (self.root / safe_key).resolve()
        if not str(target).startswith(str(self.root)):
            raise ValueError("Invalid storage key path traversal detected.")
        return target

    def save_file(self, local_path: Path, key: str, content_type: str = "application/octet-stream") -> str:
        target = self._resolve(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(local_path, target)
        return key

    def save_bytes(self, data: bytes, key: str, content_type: str = "application/octet-stream") -> str:
        target = self._resolve(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return key

    def download_to(self, key: str, destination: Path) -> Path:
        source = self._resolve(key)
        if not source.exists():
            raise FileNotFoundError(f"Stored file not found: {key}")
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
        return destination

    def delete(self, key: str) -> None:
        target = self._resolve(key)
        if target.exists():
            try:
                target.unlink()
            except OSError:
                pass

    def exists(self, key: str) -> bool:
        return self._resolve(key).exists()

    def get_local_path(self, key: str) -> Optional[Path]:
        target = self._resolve(key)
        return target if target.exists() else None


class R2Storage(StorageBackend):
    """Cloudflare R2 storage adapter using S3-compatible boto3 API."""

    name = "r2"

    def __init__(self) -> None:
        if not HAS_BOTO3:
            raise RuntimeError("boto3 is required for Cloudflare R2 storage.")
        settings = get_settings()
        self.bucket = settings.R2_BUCKET_NAME
        endpoint_url = f"https://{settings.R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
        self.client = boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            aws_access_key_id=settings.R2_ACCESS_KEY_ID,
            aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
            region_name="auto",
            config=BotoConfig(signature_version="s3v4"),
        )

    def save_file(self, local_path: Path, key: str, content_type: str = "application/octet-stream") -> str:
        self.client.upload_file(
            str(local_path),
            self.bucket,
            key,
            ExtraArgs={"ContentType": content_type},
        )
        return key

    def save_bytes(self, data: bytes, key: str, content_type: str = "application/octet-stream") -> str:
        self.client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )
        return key

    def download_to(self, key: str, destination: Path) -> Path:
        destination.parent.mkdir(parents=True, exist_ok=True)
        self.client.download_file(self.bucket, key, str(destination))
        return destination

    def delete(self, key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except Exception:
            pass

    def exists(self, key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except Exception:
            return False

    def get_presigned_url(self, key: str, filename: str, expires_in: int = 3600) -> Optional[str]:
        try:
            return self.client.generate_presigned_url(
                "get_object",
                Params={
                    "Bucket": self.bucket,
                    "Key": key,
                    "ResponseContentDisposition": f'attachment; filename="{filename}"',
                },
                ExpiresIn=expires_in,
            )
        except Exception:
            return None


_storage_instance: Optional[StorageBackend] = None


def get_storage() -> StorageBackend:
    global _storage_instance
    if _storage_instance is None:
        settings = get_settings()
        if settings.is_r2_configured:
            _storage_instance = R2Storage()
        else:
            _storage_instance = LocalStorage(settings.LOCAL_STORAGE_DIR)
    return _storage_instance


def generate_storage_key(prefix: str, ext: str) -> str:
    clean_ext = ext.lstrip(".")
    suffix = f".{clean_ext}" if clean_ext else ""
    return f"{prefix}/{uuid.uuid4().hex}{suffix}"


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


@contextmanager
def job_temp_dir(prefix: str = "job_") -> Generator[Path, None, None]:
    """Create an isolated temporary working directory for a conversion job and always clean it up."""
    settings = get_settings()
    base = Path(settings.TEMP_DIR).resolve()
    base.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix=prefix, dir=str(base)))
    try:
        yield tmp
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
