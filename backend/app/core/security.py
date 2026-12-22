"""Authentication, authorization, JWT verification (Supabase + guest mode), and rate limiting."""

import time
import uuid
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import get_settings

bearer_scheme = HTTPBearer(auto_error=False)
limiter = Limiter(key_func=get_remote_address)

ALGORITHM = "HS256"
GUEST_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days


def create_guest_token(device_id: Optional[str] = None) -> Dict[str, Any]:
    """Issue a signed guest JWT so users can use ConvertX immediately without blocking on sign-up."""
    settings = get_settings()
    user_id = f"guest_{uuid.uuid4().hex[:16]}"
    now = int(time.time())
    payload = {
        "sub": user_id,
        "role": "guest",
        "is_guest": True,
        "device_id": device_id or "mobile",
        "iat": now,
        "exp": now + GUEST_TOKEN_TTL_SECONDS,
    }
    token = jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "email": None,
            "is_guest": True,
            "provider": "guest",
        },
        "expires_in": GUEST_TOKEN_TTL_SECONDS,
    }


def decode_token(token: str) -> Dict[str, Any]:
    """Verify either a Supabase Auth JWT or a ConvertX guest JWT."""
    settings = get_settings()

    # 1. Try Supabase JWT secret first if configured
    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
            return {
                "id": payload.get("sub"),
                "email": payload.get("email"),
                "is_guest": False,
                "provider": "supabase",
                "role": payload.get("role", "authenticated"),
            }
        except JWTError:
            pass

    # 2. Try local guest JWT signed with SECRET_KEY
    if settings.ALLOW_GUEST_AUTH:
        try:
            payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
            return {
                "id": payload.get("sub"),
                "email": payload.get("email"),
                "is_guest": bool(payload.get("is_guest", True)),
                "provider": "guest",
                "role": payload.get("role", "guest"),
            }
        except JWTError:
            pass

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token.",
    )


async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> Dict[str, Any]:
    """Resolve authenticated user; supports seamless anonymous device scoping in dev/guest mode."""
    settings = get_settings()

    if credentials and credentials.credentials:
        return decode_token(credentials.credentials)

    # Support X-Device-Id scoping for frictionless guest usage when ALLOW_GUEST_AUTH is enabled
    if settings.ALLOW_GUEST_AUTH:
        device_id = request.headers.get("X-Device-Id") or "anonymous"
        safe_id = "".join(c for c in device_id if c.isalnum() or c in "-_")[:40] or "anonymous"
        return {
            "id": f"anon_{safe_id}",
            "email": None,
            "is_guest": True,
            "provider": "anonymous",
            "role": "guest",
        }

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required.",
    )
