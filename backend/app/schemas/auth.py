"""Pydantic schemas for authentication and user session endpoints."""

from typing import Optional

from pydantic import BaseModel


class GuestAuthRequest(BaseModel):
    device_id: Optional[str] = None


class UserProfile(BaseModel):
    id: str
    email: Optional[str] = None
    is_guest: bool = True
    provider: str = "guest"
    role: str = "guest"


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile
    expires_in: int
