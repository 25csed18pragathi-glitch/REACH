"""Resource Matching (RM) and Notification SQLAlchemy models."""

from datetime import datetime, timezone
import uuid

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class ReceiverRequirement(Base):
    """Explicit receiver resource need used by the RM matching engine."""

    __tablename__ = "receiver_requirements"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    receiver_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    required_quantity: Mapped[float] = mapped_column(Float, nullable=False)
    fulfilled_quantity: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0
    )
    urgency: Mapped[str] = mapped_column(
        String(24), nullable=False, default="Medium"
    )  # Low, Medium, High, Critical
    beneficiaries_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=20
    )
    collection_ready: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="Open", index=True
    )  # Open, Partially Fulfilled, Fulfilled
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

    receiver = relationship("User", back_populates="requirements")
    allocations = relationship(
        "ResourceAllocation", back_populates="requirement"
    )


class ResourceAllocation(Base):
    """Tracks partial or full resource allocations between a donation and receiver."""

    __tablename__ = "resource_allocations"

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
    request_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("donation_requests.id", ondelete="SET NULL"),
        unique=True,
        nullable=True,
    )
    requirement_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("receiver_requirements.id", ondelete="SET NULL"),
        nullable=True,
    )
    allocated_by_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    requested_quantity: Mapped[float] = mapped_column(Float, nullable=False)
    allocated_quantity: Mapped[float] = mapped_column(Float, nullable=False)
    distance_km: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    match_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    match_reasons: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]"
    )  # JSON list of explanation strings
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="Allocated", index=True
    )  # Allocated, In Transit, Completed, Cancelled
    assigned_volunteer_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    delivery_status: Mapped[str | None] = mapped_column(
        String(32), nullable=True, index=True
    )  # Assigned, Accepted, Pickup In Progress, Picked Up, In Transit, Completed, Failed, Cancelled
    delivery_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    live_location_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    volunteer_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    volunteer_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    volunteer_location_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    idempotency_key: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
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

    donation = relationship("Donation", back_populates="allocations")
    receiver = relationship(
        "User", foreign_keys=[receiver_id], back_populates="allocations_received"
    )
    allocated_by = relationship("User", foreign_keys=[allocated_by_id])
    assigned_volunteer = relationship("User", foreign_keys=[assigned_volunteer_id])
    request = relationship("DonationRequest")
    requirement = relationship("ReceiverRequirement", back_populates="allocations")


class Notification(Base):
    """Deduplicated in-app notifications for matching, requests, and allocations."""

    __tablename__ = "notifications"
    __table_args__ = (
        UniqueConstraint("user_id", "dedupe_key", name="uq_notification_user_dedupe"),
    )

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    user_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    related_entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    dedupe_key: Mapped[str] = mapped_column(String(160), nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    user = relationship("User", back_populates="notifications")
