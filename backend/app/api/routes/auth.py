"""Authentication routes: register, login, forgot-password, and current user."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.user import ReceiverPreference, User
from app.schemas.auth import (
    AuthResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RegisterRequest,
    UserOut,
)
from app.services.serializers import serialize_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Register a new Donor, Receiver, or Volunteer user account."""
    normalized_email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        name=payload.name.strip(),
        email=normalized_email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        organization=payload.organization.strip() if payload.organization else None,
        phone=payload.phone.strip() if payload.phone else None,
        address=payload.address.strip() if payload.address else "Bengaluru",
        lat=payload.coordinates.lat if payload.coordinates else 12.9716,
        lng=payload.coordinates.lng if payload.coordinates else 77.5946,
    )
    db.add(user)
    db.flush()

    if user.role == "receiver":
        db.add(ReceiverPreference(user_id=user.id))

    db.commit()
    db.refresh(user)

    token = create_access_token(subject=user.id, role=user.role)
    return AuthResponse(access_token=token, user=serialize_user(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Authenticate an existing user and return a JWT access token."""
    normalized_email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active or user.account_status != "active":
        reason = (
            f" Reason: {user.suspension_reason}"
            if user.account_status == "suspended" and user.suspension_reason
            else ""
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {user.account_status}.{reason}",
        )

    token = create_access_token(subject=user.id, role=user.role)
    return AuthResponse(access_token=token, user=serialize_user(user))


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest, db: Session = Depends(get_db)
) -> ForgotPasswordResponse:
    """Accept password reset requests without exposing account existence."""
    _ = db.query(User.id).filter(User.email == payload.email.strip().lower()).first()
    return ForgotPasswordResponse(
        message=(
            f"If an account exists for {payload.email}, "
            "password reset instructions have been sent."
        )
    )


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return the authenticated user's profile."""
    return serialize_user(current_user)
