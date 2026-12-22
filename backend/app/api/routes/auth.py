"""Authentication routes supporting Supabase Auth verification and seamless guest sessions."""

from fastapi import APIRouter, Depends

from app.core.config import get_settings
from app.core.security import create_guest_token, get_current_user
from app.schemas.auth import AuthTokenResponse, GuestAuthRequest, UserProfile

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config")
def get_auth_config():
    settings = get_settings()
    return {
        "supabase_configured": bool(settings.SUPABASE_URL and settings.SUPABASE_ANON_KEY),
        "supabase_url": settings.SUPABASE_URL or None,
        "allow_guest_auth": settings.ALLOW_GUEST_AUTH,
    }


@router.post("/guest", response_model=AuthTokenResponse)
def issue_guest_session(payload: GuestAuthRequest):
    return create_guest_token(device_id=payload.device_id)


@router.get("/me", response_model=UserProfile)
async def get_me(user: dict = Depends(get_current_user)):
    return UserProfile(**user)
