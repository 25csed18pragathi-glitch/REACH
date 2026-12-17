"""User and ReceiverPreference SQLAlchemy models."""

from datetime import datetime, timezone
import uuid

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class User(Base):
    """Represents a registered REACH user (donor, receiver, volunteer, admin)."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    organization: Mapped[str | None] = mapped_column(String(150), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    lat: Mapped[float] = mapped_column(Float, nullable=False, default=12.9716)
    lng: Mapped[float] = mapped_column(Float, nullable=False, default=77.5946)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    donations = relationship(
        "Donation", back_populates="donor", cascade="all, delete-orphan"
    )
    requests = relationship(
        "DonationRequest", back_populates="receiver", cascade="all, delete-orphan"
    )
    receiver_preference = relationship(
        "ReceiverPreference",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )


class ReceiverPreference(Base):
    """Stores receiver category filters and preferred search radius (1-50 km)."""

    __tablename__ = "receiver_preferences"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    required_categories: Mapped[str] = mapped_column(
        Text, nullable=False, default='["Food","Clothes","Essentials"]'
    )
    preferred_radius_km: Mapped[int] = mapped_column(
        Integer, nullable=False, default=12
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    user = relationship("User", back_populates="receiver_preference")
