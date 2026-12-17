"""Resource request creation, tracking, and allocation status transitions."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.security import require_roles
from app.db.session import get_db
from app.models.donation import Donation
from app.models.request import DonationRequest
from app.models.user import User
from app.schemas.request import (
    DonationRequestOut,
    RequestCreate,
    RequestStatusUpdate,
)
from app.services.serializers import serialize_request

router = APIRouter(prefix="/requests", tags=["requests"])


@router.get("/my", response_model=list[DonationRequestOut])
def get_my_requests(
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> list[DonationRequestOut]:
    """List resource requests submitted by the current receiver (or all for admin)."""
    query = (
        db.query(DonationRequest)
        .options(
            joinedload(DonationRequest.donation).joinedload(Donation.donor),
            joinedload(DonationRequest.receiver),
        )
        .order_by(DonationRequest.created_at.desc())
    )
    if current_user.role != "admin":
        query = query.filter(DonationRequest.receiver_id == current_user.id)
    return [serialize_request(r) for r in query.all()]


@router.post(
    "",
    response_model=DonationRequestOut,
    status_code=status.HTTP_201_CREATED,
)
def create_request(
    payload: RequestCreate,
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> DonationRequestOut:
    """Create a full or partial quantity request for an available donation."""
    donation = (
        db.query(Donation)
        .options(joinedload(Donation.donor))
        .filter(Donation.id == payload.donationId)
        .first()
    )
    if not donation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation not found.",
        )
    if donation.status != "Available" or donation.remaining_quantity <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This donation is no longer available for requests.",
        )
    if payload.requestedQuantity > donation.remaining_quantity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Requested quantity exceeds remaining inventory "
                f"({donation.remaining_quantity} {donation.unit})."
            ),
        )

    req = DonationRequest(
        donation_id=donation.id,
        receiver_id=current_user.id,
        requested_quantity=payload.requestedQuantity,
        notes=payload.notes.strip() if payload.notes else None,
        status="Pending",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return serialize_request(req)


@router.patch("/{request_id}/status", response_model=DonationRequestOut)
def update_request_status(
    request_id: str,
    payload: RequestStatusUpdate,
    current_user: User = Depends(require_roles("donor", "volunteer", "admin")),
    db: Session = Depends(get_db),
) -> DonationRequestOut:
    """Update request status with role-based permissions and inventory allocation."""
    req = (
        db.query(DonationRequest)
        .options(
            joinedload(DonationRequest.donation).joinedload(Donation.donor),
            joinedload(DonationRequest.receiver),
        )
        .filter(DonationRequest.id == request_id)
        .first()
    )
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation request not found.",
        )

    donation = req.donation
    next_status = payload.status
    prev_status = req.status

    if current_user.role == "donor":
        if donation.donor_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only manage requests for your own donations.",
            )
        if next_status not in ("Approved", "Rejected", "Fulfilled"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Donors can only set status to Approved, Rejected, or Fulfilled.",
            )
    elif current_user.role == "volunteer":
        allowed_volunteer_transitions = {
            ("Approved", "In Transit"),
            ("In Transit", "Fulfilled"),
        }
        if (prev_status, next_status) not in allowed_volunteer_transitions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Volunteers can only transition Approved -> In Transit "
                    "or In Transit -> Fulfilled."
                ),
            )

    if next_status == "Approved" and prev_status != "Approved":
        if req.requested_quantity > donation.remaining_quantity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Insufficient remaining quantity to approve "
                    f"({donation.remaining_quantity} {donation.unit} left)."
                ),
            )
        req.allocated_quantity = req.requested_quantity
        donation.remaining_quantity = max(
            0.0, donation.remaining_quantity - req.requested_quantity
        )
        if donation.remaining_quantity == 0:
            donation.status = "Reserved"

    elif next_status == "Rejected" and prev_status in ("Approved", "In Transit"):
        restored = req.allocated_quantity or req.requested_quantity
        donation.remaining_quantity = min(
            donation.quantity, donation.remaining_quantity + restored
        )
        if donation.status == "Reserved" and donation.remaining_quantity > 0:
            donation.status = "Available"
        req.allocated_quantity = None

    elif next_status == "Fulfilled":
        if req.allocated_quantity is None:
            if req.requested_quantity > donation.remaining_quantity:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Insufficient remaining quantity to fulfill request.",
                )
            req.allocated_quantity = req.requested_quantity
            donation.remaining_quantity = max(
                0.0, donation.remaining_quantity - req.requested_quantity
            )
        if donation.remaining_quantity == 0:
            donation.status = "Picked Up"

    req.status = next_status
    db.commit()
    db.refresh(req)
    return serialize_request(req)
