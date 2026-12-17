"""Resource Matching (RM) API routes."""

from datetime import datetime, timezone
import json

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.security import get_current_user, require_roles
from app.db.session import get_db
from app.models.donation import Donation
from app.models.matching import ReceiverRequirement, ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import ReceiverPreference, User
from app.schemas.auth import GeoCoordinatesSchema
from app.schemas.donation import DonationCategory, FoodSafetyDetailsSchema
from app.schemas.matching import (
    AllocationCreate,
    AllocationOut,
    CategoryStatSchema,
    DonationReceiversResponse,
    MatchRecommendationOut,
    MatchedReceiverOut,
    MatchingDiagnosticsSchema,
    MatchingSummaryOut,
    RecommendationsResponse,
    ScoreBreakdownSchema,
)
from app.services.allocation_service import allocate_resource
from app.services.geo import (
    mask_coordinates_for_privacy,
    mask_location_for_privacy,
)
from app.services.matching_engine import (
    compute_match_score,
    evaluate_eligibility,
    get_effective_expiry,
    resolve_receiver_context,
)
from app.services.notification_service import create_notification
from app.services.serializers import serialize_allocation

router = APIRouter(prefix="/matching", tags=["resource-matching"])


@router.get("/recommendations", response_model=RecommendationsResponse)
def get_recommendations(
    radius_km: int | None = Query(default=None, ge=1, le=50),
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> RecommendationsResponse:
    """Return eligible, scored donation recommendations for the authenticated receiver."""
    pref = (
        db.query(ReceiverPreference)
        .filter(ReceiverPreference.user_id == current_user.id)
        .first()
    )
    requirements = (
        db.query(ReceiverRequirement)
        .filter(ReceiverRequirement.receiver_id == current_user.id)
        .all()
    )

    effective_radius = radius_km or (pref.preferred_radius_km if pref else 12)
    pref_categories = (
        set(json.loads(pref.required_categories))
        if pref and pref.required_categories
        else set()
    )
    open_req_categories = {
        r.category
        for r in requirements
        if r.status in ("Open", "Partially Fulfilled")
        and (r.required_quantity - r.fulfilled_quantity) > 0
    }
    allowed_categories = open_req_categories or pref_categories

    has_requirements = bool(allowed_categories)
    if not has_requirements:
        return RecommendationsResponse(
            recommendations=[],
            preferredRadiusKm=effective_radius,
            hasRequirements=False,
            diagnostics=MatchingDiagnosticsSchema(),
        )

    active_request_donation_ids = {
        r.donation_id
        for r in db.query(DonationRequest)
        .filter(
            DonationRequest.receiver_id == current_user.id,
            DonationRequest.status.in_(["Pending", "Approved", "In Transit"]),
        )
        .all()
    }

    donations = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .all()
    )

    now = datetime.now(timezone.utc)
    diagnostics = MatchingDiagnosticsSchema(totalActiveDonations=len(donations))
    recommendations: list[MatchRecommendationOut] = []

    for donation in donations:
        # Resolve category-specific receiver parameters
        (
            req_qty,
            urgency,
            beneficiaries,
            collection_ready,
            submitted_at,
            matched_req_id,
        ) = resolve_receiver_context(
            receiver=current_user,
            pref=pref,
            requirements=requirements,
            category=donation.category,
        )

        eligible, fail_reason, distance = evaluate_eligibility(
            donation=donation,
            receiver_lat=current_user.lat,
            receiver_lng=current_user.lng,
            radius_km=float(effective_radius),
            allowed_categories=allowed_categories,
            collection_ready=collection_ready,
            now=now,
        )

        if not eligible:
            if fail_reason == "expired":
                diagnostics.expiredFiltered += 1
            elif fail_reason == "category_mismatch":
                diagnostics.categoryMismatchFiltered += 1
            elif fail_reason == "outside_radius":
                diagnostics.outsideRadiusFiltered += 1
            elif fail_reason == "zero_quantity":
                diagnostics.zeroQuantityFiltered += 1
            continue

        score, breakdown, reasons = compute_match_score(
            donation=donation,
            distance_km=distance,
            radius_km=float(effective_radius),
            required_quantity=req_qty,
            urgency=urgency,
            beneficiaries_count=beneficiaries,
            collection_ready=collection_ready,
            submitted_at=submitted_at,
            now=now,
        )

        food_safety_out = None
        if donation.food_safety is not None:
            fs = donation.food_safety
            food_safety_out = FoodSafetyDetailsSchema(
                storageType=fs.storage_type,  # type: ignore[arg-type]
                preparedAt=fs.prepared_at.isoformat() if fs.prepared_at else None,
                expiresAt=fs.expires_at.isoformat() if fs.expires_at else None,
                allergens=fs.allergens,
                hygieneConfirmed=fs.hygiene_confirmed,
            )

        masked_lat, masked_lng = mask_coordinates_for_privacy(
            donation.lat, donation.lng
        )
        effective_expiry = get_effective_expiry(donation)
        donor_display = (
            donation.donor.organization or donation.donor.name
            if donation.donor
            else "Community Donor"
        )

        recommendations.append(
            MatchRecommendationOut(
                donationId=donation.id,
                donorName=donor_display,
                title=donation.title,
                category=donation.category,  # type: ignore[arg-type]
                availableQuantity=donation.remaining_quantity,
                totalQuantity=donation.quantity,
                requiredQuantity=req_qty,
                unit=donation.unit,
                condition=donation.condition,
                approximateLocation=mask_location_for_privacy(donation.location),
                coordinates=GeoCoordinatesSchema(lat=masked_lat, lng=masked_lng),
                distanceKm=distance,
                pickupDeadline=donation.pickup_deadline.isoformat(),
                expiryTime=effective_expiry.isoformat(),
                foodSafety=food_safety_out,
                matchScore=score,
                scoreBreakdown=ScoreBreakdownSchema(**breakdown),
                reasons=reasons,
                alreadyRequested=donation.id in active_request_donation_ids,
                requirementId=matched_req_id,
            )
        )

    recommendations.sort(key=lambda item: (-item.matchScore, item.distanceKm))

    # Create a deduplicated notification for the top new recommendation (avoid duplicates)
    if recommendations and current_user.role == "receiver":
        top = recommendations[0]
        create_notification(
            db,
            user_id=current_user.id,
            event_type="NEW_RECOMMENDATION",
            title="New Resource Match Found",
            message=(
                f"{top.title} ({top.availableQuantity:g} {top.unit}) matches your "
                f"{top.category} need with a {top.matchScore}% match score."
            ),
            related_entity_id=top.donationId,
            dedupe_key=f"rec:{current_user.id}:{top.donationId}",
        )
        db.commit()

    return RecommendationsResponse(
        recommendations=recommendations,
        preferredRadiusKm=effective_radius,
        hasRequirements=True,
        diagnostics=diagnostics,
    )


@router.get(
    "/donations/{donation_id}/receivers",
    response_model=DonationReceiversResponse,
)
def get_suitable_receivers_for_donation(
    donation_id: str,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> DonationReceiversResponse:
    """Rank suitable receivers for a specific donation (for donor/admin allocation)."""
    donation = (
        db.query(Donation)
        .options(joinedload(Donation.food_safety))
        .filter(Donation.id == donation_id)
        .first()
    )
    if not donation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation not found.",
        )
    if current_user.role != "admin" and donation.donor_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view matched receivers for your own donations.",
        )

    receivers = (
        db.query(User)
        .options(
            joinedload(User.receiver_preference),
            joinedload(User.requirements),
        )
        .filter(User.role == "receiver")
        .all()
    )

    existing_requests = (
        db.query(DonationRequest)
        .filter(DonationRequest.donation_id == donation.id)
        .all()
    )
    req_by_receiver = {r.receiver_id: r for r in existing_requests}

    now = datetime.now(timezone.utc)
    matched: list[MatchedReceiverOut] = []

    for receiver in receivers:
        pref = receiver.receiver_preference
        radius_km = float(pref.preferred_radius_km if pref else 12)
        pref_cats = (
            set(json.loads(pref.required_categories))
            if pref and pref.required_categories
            else set()
        )
        req_cats = {
            r.category
            for r in receiver.requirements
            if r.status in ("Open", "Partially Fulfilled")
            and (r.required_quantity - r.fulfilled_quantity) > 0
        }
        allowed_cats = req_cats or pref_cats
        if not allowed_cats:
            continue

        (
            req_qty,
            urgency,
            beneficiaries,
            collection_ready,
            submitted_at,
            matched_req_id,
        ) = resolve_receiver_context(
            receiver=receiver,
            pref=pref,
            requirements=list(receiver.requirements),
            category=donation.category,
        )

        existing_req = req_by_receiver.get(receiver.id)
        effective_req_qty = (
            existing_req.requested_quantity if existing_req else req_qty
        )
        effective_submitted = (
            existing_req.created_at if existing_req else submitted_at
        )

        eligible, _, distance = evaluate_eligibility(
            donation=donation,
            receiver_lat=receiver.lat,
            receiver_lng=receiver.lng,
            radius_km=radius_km,
            allowed_categories=allowed_cats,
            collection_ready=collection_ready,
            now=now,
        )
        if not eligible:
            continue

        score, breakdown, reasons = compute_match_score(
            donation=donation,
            distance_km=distance,
            radius_km=radius_km,
            required_quantity=effective_req_qty,
            urgency=urgency,
            beneficiaries_count=beneficiaries,
            collection_ready=collection_ready,
            submitted_at=effective_submitted,
            now=now,
        )

        masked_lat, masked_lng = mask_coordinates_for_privacy(
            receiver.lat, receiver.lng
        )

        matched.append(
            MatchedReceiverOut(
                receiverId=receiver.id,
                receiverName=receiver.name,
                organization=receiver.organization or receiver.name,
                approximateLocation=mask_location_for_privacy(receiver.address),
                coordinates=GeoCoordinatesSchema(lat=masked_lat, lng=masked_lng),
                distanceKm=distance,
                requiredQuantity=effective_req_qty,
                urgency=urgency,  # type: ignore[arg-type]
                beneficiariesCount=beneficiaries,
                collectionReady=collection_ready,
                matchScore=score,
                scoreBreakdown=ScoreBreakdownSchema(**breakdown),
                reasons=reasons,
                requirementId=matched_req_id,
                existingRequestId=existing_req.id if existing_req else None,
                existingRequestStatus=existing_req.status if existing_req else None,
                requestedQuantity=(
                    existing_req.requested_quantity if existing_req else None
                ),
                allocatedQuantity=(
                    existing_req.allocated_quantity if existing_req else None
                ),
            )
        )

    matched.sort(key=lambda m: (-m.matchScore, m.distanceKm))

    return DonationReceiversResponse(
        donationId=donation.id,
        donationTitle=donation.title,
        category=donation.category,  # type: ignore[arg-type]
        remainingQuantity=donation.remaining_quantity,
        unit=donation.unit,
        matchedReceivers=matched,
    )


@router.post(
    "/allocate",
    response_model=AllocationOut,
    status_code=status.HTTP_201_CREATED,
)
def allocate_resources(
    payload: AllocationCreate,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> AllocationOut:
    """Atomically allocate partial or full donation quantity to a receiver."""
    allocation = allocate_resource(
        db,
        actor=current_user,
        donation_id=payload.donationId,
        receiver_id=payload.receiverId,
        allocated_quantity=payload.allocatedQuantity,
        request_id=payload.requestId,
        requirement_id=payload.requirementId,
        idempotency_key=payload.idempotencyKey,
        notes=payload.notes,
    )
    loaded = (
        db.query(ResourceAllocation)
        .options(
            joinedload(ResourceAllocation.donation).joinedload(Donation.donor),
            joinedload(ResourceAllocation.receiver),
        )
        .filter(ResourceAllocation.id == allocation.id)
        .first()
    )
    return serialize_allocation(loaded or allocation, include_exact_location=True)


@router.get("/history", response_model=list[AllocationOut])
def get_matching_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AllocationOut]:
    """Return matching & allocation history scoped by the caller's role."""
    query = (
        db.query(ResourceAllocation)
        .join(ResourceAllocation.donation)
        .options(
            joinedload(ResourceAllocation.donation).joinedload(Donation.donor),
            joinedload(ResourceAllocation.receiver),
        )
        .order_by(ResourceAllocation.created_at.desc())
    )

    if current_user.role == "donor":
        query = query.filter(Donation.donor_id == current_user.id)
    elif current_user.role == "receiver":
        query = query.filter(ResourceAllocation.receiver_id == current_user.id)
    elif current_user.role == "volunteer":
        query = query.filter(
            ResourceAllocation.status.in_(["Allocated", "In Transit", "Completed"])
        )

    return [
        serialize_allocation(a, include_exact_location=True)
        for a in query.all()
    ]


@router.get("/allocations/{allocation_id}", response_model=AllocationOut)
def get_allocation_details(
    allocation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AllocationOut:
    """Return detailed information for a specific resource allocation."""
    alloc = (
        db.query(ResourceAllocation)
        .options(
            joinedload(ResourceAllocation.donation).joinedload(Donation.donor),
            joinedload(ResourceAllocation.receiver),
        )
        .filter(ResourceAllocation.id == allocation_id)
        .first()
    )
    if not alloc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Allocation not found.",
        )

    is_donor_owner = alloc.donation and alloc.donation.donor_id == current_user.id
    is_receiver_owner = alloc.receiver_id == current_user.id
    if (
        current_user.role not in ("admin", "volunteer")
        and not is_donor_owner
        and not is_receiver_owner
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this allocation.",
        )

    return serialize_allocation(alloc, include_exact_location=True)


@router.get("/summary", response_model=MatchingSummaryOut)
def get_matching_summary(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MatchingSummaryOut:
    """Return aggregate Resource Matching analytics for the Matching Dashboard."""
    donations = db.query(Donation).all()
    requests = db.query(DonationRequest).all()
    allocations = db.query(ResourceAllocation).all()
    requirements = db.query(ReceiverRequirement).all()

    available_donations = [
        d for d in donations if d.status == "Available" and d.remaining_quantity > 0
    ]
    total_available_units = sum(d.remaining_quantity for d in available_donations)

    successful_allocations = [
        a for a in allocations if a.status != "Cancelled"
    ]
    pending_requests = [r for r in requests if r.status == "Pending"]
    unfulfilled_reqs = [
        r
        for r in requirements
        if r.status in ("Open", "Partially Fulfilled")
        and (r.required_quantity - r.fulfilled_quantity) > 0
    ]
    unfulfilled_units = sum(
        max(0.0, r.required_quantity - r.fulfilled_quantity)
        for r in unfulfilled_reqs
    )

    # Estimate beneficiaries reached from fulfilled/allocated requirements & allocations
    beneficiaries_reached = sum(
        r.beneficiaries_count
        for r in requirements
        if r.fulfilled_quantity > 0
    )

    categories: list[DonationCategory] = ["Food", "Clothes", "Essentials"]
    breakdown: list[CategoryStatSchema] = []
    donation_by_id = {d.id: d for d in donations}

    for cat in categories:
        avail = sum(
            d.remaining_quantity for d in available_donations if d.category == cat
        )
        alloc_units = sum(
            a.allocated_quantity
            for a in successful_allocations
            if donation_by_id.get(a.donation_id)
            and donation_by_id[a.donation_id].category == cat
        )
        unful = sum(
            max(0.0, r.required_quantity - r.fulfilled_quantity)
            for r in unfulfilled_reqs
            if r.category == cat
        )
        breakdown.append(
            CategoryStatSchema(
                category=cat,
                availableUnits=avail,
                allocatedUnits=alloc_units,
                unfulfilledUnits=unful,
            )
        )

    return MatchingSummaryOut(
        availableDonationsCount=len(available_donations),
        totalAvailableUnits=total_available_units,
        totalMatchingRequests=len(requests),
        successfulAllocations=len(successful_allocations),
        pendingRequests=len(pending_requests),
        unfulfilledRequirementsCount=len(unfulfilled_reqs),
        unfulfilledRequiredUnits=unfulfilled_units,
        totalBeneficiariesReached=beneficiaries_reached,
        categoryBreakdown=breakdown,
    )
