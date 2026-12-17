"""DonationRequest SQLAlchemy model."""

from datetime import datetime, timezone
import uuid

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class DonationRequest(Base):
    """Represents a receiver's full or partial claim on a donation."""

    __tablename__ = "donation_requests"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    donation_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("donations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    receiver_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    requested_quantity: Mapped[float] = mapped_column(Float, nullable=False)
    allocated_quantity: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="Pending", index=True
    )
    assigned_volunteer_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    delivery_status: Mapped[str | None] = mapped_column(
        String(32), nullable=True, index=True
    )
    delivery_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    live_location_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    volunteer_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    volunteer_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    volunteer_location_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    donation = relationship("Donation", back_populates="requests")
    receiver = relationship(
        "User", foreign_keys=[receiver_id], back_populates="requests"
    )
    assigned_volunteer = relationship("User", foreign_keys=[assigned_volunteer_id])
