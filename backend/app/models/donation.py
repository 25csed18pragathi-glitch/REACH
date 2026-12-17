"""Donation and FoodSafetyDetail SQLAlchemy models."""

from datetime import datetime, timezone
import uuid

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class Donation(Base):
    """Represents a surplus donation posted by a donor."""

    __tablename__ = "donations"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    donor_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    quantity: Mapped[float] = mapped_column(Float, nullable=False)
    remaining_quantity: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(40), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    condition: Mapped[str] = mapped_column(String(100), nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_deadline: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="Available", index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    donor = relationship("User", back_populates="donations")
    food_safety = relationship(
        "FoodSafetyDetail",
        back_populates="donation",
        uselist=False,
        cascade="all, delete-orphan",
    )
    requests = relationship(
        "DonationRequest",
        back_populates="donation",
        cascade="all, delete-orphan",
    )
    allocations = relationship(
        "ResourceAllocation",
        back_populates="donation",
        cascade="all, delete-orphan",
    )


class FoodSafetyDetail(Base):
    """Stores food storage, expiry, allergen, and hygiene compliance data."""

    __tablename__ = "food_safety_details"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    donation_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("donations.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    storage_type: Mapped[str] = mapped_column(String(32), nullable=False)
    prepared_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    allergens: Mapped[str | None] = mapped_column(String(255), nullable=True)
    hygiene_confirmed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )

    donation = relationship("Donation", back_populates="food_safety")
