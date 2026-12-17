"""Authentication and user schemas."""

from typing import Literal
from pydantic import BaseModel, EmailStr, Field

PublicRole = Literal["donor", "receiver", "volunteer"]
UserRole = Literal["donor", "receiver", "volunteer", "admin"]


class GeoCoordinatesSchema(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class UserOut(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: UserRole
    organization: str | None = None
    phone: str | None = None
    address: str | None = None
    coordinates: GeoCoordinatesSchema | None = None
    volunteerAvailable: bool = True
    maxTravelKm: float = 15.0


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    role: PublicRole
    organization: str | None = Field(default=None, max_length=150)
    phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=255)
    coordinates: GeoCoordinatesSchema | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    message: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
