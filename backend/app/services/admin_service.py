"""Admin Management service: analytics, user/donor/receiver monitoring, reports, and audit logs."""

from collections import defaultdict
import csv
from datetime import datetime, timedelta, timezone
import io
import json

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AdminAuditLog
from app.models.donation import Donation
from app.models.matching import Notification, ReceiverRequirement, ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import ReceiverPreference, User
from app.services.geo import haversine_distance_km
from app.services.matching_engine import (
    compute_match_score,
    ensure_utc,
    evaluate_eligibility,
    get_effective_expiry,
    resolve_receiver_context,
)
from app.services.notification_service import create_notification
from app.services.serializers import (
    serialize_allocation,
    serialize_donation,
    serialize_notification,
    serialize_receiver_profile,
    serialize_request,
    serialize_requirement,
)
from app.services.volunteer_service import (
    ACTIVE_DELIVERY_STATUSES,
    list_all_deliveries,
    list_volunteers_with_stats,
)


def paginate_items(items: list, page: int, page_size: int) -> dict:
    """Apply consistent 1-based pagination metadata to a list."""
    total = len(items)
    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = min(max(1, page), total_pages)
    start = (safe_page - 1) * page_size
    end = start + page_size
    return {
        "items": items[start:end],
        "total": total,
        "page": safe_page,
        "pageSize": page_size,
        "totalPages": total_pages,
    }


def record_audit_log(
    db: Session,
    *,
    admin_id: str,
    action: str,
    target_type: str,
    target_id: str,
    details: dict | str | None = None,
) -> AdminAuditLog:
    """Persist an immutable administrative audit log entry."""
    serialized_details = (
        json.dumps(details)
        if isinstance(details, dict)
        else details
    )
    entry = AdminAuditLog(
        admin_id=admin_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details=serialized_details,
    )
    db.add(entry)
    return entry


def _serialize_admin_user(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "organization": user.organization,
        "phone": user.phone,
        "address": user.address,
        "coordinates": {"lat": user.lat, "lng": user.lng},
        "isActive": user.is_active,
        "accountStatus": user.account_status,
        "suspensionReason": user.suspension_reason,
        "suspendedAt": user.suspended_at.isoformat() if user.suspended_at else None,
        "volunteerAvailable": user.volunteer_available,
        "createdAt": user.created_at.isoformat(),
    }


def _parse_iso_date(value: str | None, end_of_day: bool = False) -> datetime | None:
    if not value:
        return None
    normalized = value.strip()
    if len(normalized) == 10:
        dt = datetime.fromisoformat(normalized).replace(tzinfo=timezone.utc)
        if end_of_day:
            return dt + timedelta(days=1) - timedelta(microseconds=1)
        return dt
    return ensure_utc(datetime.fromisoformat(normalized.replace("Z", "+00:00")))


def _build_platform_alerts(
    db: Session,
    *,
    donations: list[Donation],
    requirements: list[ReceiverRequirement],
    deliveries: list[dict],
    users: list[User],
) -> list[dict]:
    """Derive live operational alerts from database state."""
    now = datetime.now(timezone.utc)
    alerts: list[dict] = []

    for don in donations:
        eff_exp = get_effective_expiry(don)
        if don.status == "Expired" or (
            don.status == "Available" and don.remaining_quantity > 0 and eff_exp <= now
        ):
            alerts.append(
                {
                    "id": f"alert-exp-{don.id}",
                    "severity": "warning",
                    "category": "expired_donation",
                    "title": f"Expired / Past-Deadline Donation: {don.title}",
                    "message": (
                        f"{don.remaining_quantity:g} {don.unit} remaining from "
                        f"{(don.donor.organization or don.donor.name) if don.donor else 'Donor'}."
                    ),
                    "relatedEntityId": don.id,
                    "createdAt": eff_exp.isoformat(),
                }
            )

    for req in requirements:
        remaining = max(0.0, req.required_quantity - req.fulfilled_quantity)
        if req.status != "Fulfilled" and remaining > 0 and req.urgency in ("Critical", "High"):
            alerts.append(
                {
                    "id": f"alert-urg-{req.id}",
                    "severity": "critical" if req.urgency == "Critical" else "warning",
                    "category": "urgent_requirement",
                    "title": f"{req.urgency} Urgency {req.category} Need",
                    "message": (
                        f"{(req.receiver.organization or req.receiver.name) if req.receiver else 'Receiver'} "
                        f"still needs {remaining:g} units for {req.beneficiaries_count} beneficiaries."
                    ),
                    "relatedEntityId": req.id,
                    "createdAt": ensure_utc(req.created_at).isoformat(),
                }
            )

    for deliv in deliveries:
        if deliv["deliveryStatus"] in ("Failed", "Cancelled"):
            alerts.append(
                {
                    "id": f"alert-deliv-{deliv['id']}",
                    "severity": "critical" if deliv["deliveryStatus"] == "Failed" else "warning",
                    "category": "delivery_issue",
                    "title": f"Delivery {deliv['deliveryStatus']}: {deliv['donationTitle']}",
                    "message": (
                        f"{deliv['quantity']:g} {deliv['unit']} to {deliv['receiverName']} "
                        f"requires admin review or reassignment."
                    ),
                    "relatedEntityId": deliv["id"],
                    "createdAt": deliv["updatedAt"],
                }
            )
        elif deliv["deliveryStatus"] == "Assigned" and not deliv["assignedVolunteerId"]:
            alerts.append(
                {
                    "id": f"alert-unassigned-{deliv['id']}",
                    "severity": "info",
                    "category": "unassigned_delivery",
                    "title": f"Unassigned Delivery: {deliv['donationTitle']}",
                    "message": (
                        f"Allocated to {deliv['receiverName']} ({deliv['distanceKm']} km). "
                        "Assign a volunteer to dispatch."
                    ),
                    "relatedEntityId": deliv["id"],
                    "createdAt": deliv["createdAt"],
                }
            )

    for usr in users:
        if usr.account_status == "suspended":
            alerts.append(
                {
                    "id": f"alert-susp-{usr.id}",
                    "severity": "info",
                    "category": "suspended_account",
                    "title": f"Suspended Account: {usr.name} ({usr.role})",
                    "message": usr.suspension_reason or "Suspended by administrator.",
                    "relatedEntityId": usr.id,
                    "createdAt": (
                        ensure_utc(usr.suspended_at).isoformat()
                        if usr.suspended_at
                        else ensure_utc(usr.created_at).isoformat()
                    ),
                }
            )

    severity_order = {"critical": 0, "warning": 1, "info": 2}
    alerts.sort(key=lambda a: (severity_order.get(a["severity"], 3), a["createdAt"]), reverse=False)
    return alerts[:25]


def get_admin_dashboard(db: Session) -> dict:
    """Compute real-time KPIs, Recharts time-series, alerts, and recent activity."""
    users = db.query(User).order_by(User.created_at.asc()).all()
    donations = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .order_by(Donation.created_at.asc())
        .all()
    )
    requests = (
        db.query(DonationRequest)
        .options(joinedload(DonationRequest.donation), joinedload(DonationRequest.receiver))
        .order_by(DonationRequest.created_at.desc())
        .all()
    )
    allocations = (
        db.query(ResourceAllocation)
        .options(joinedload(ResourceAllocation.donation), joinedload(ResourceAllocation.receiver))
        .order_by(ResourceAllocation.created_at.desc())
        .all()
    )
    requirements = (
        db.query(ReceiverRequirement)
        .options(joinedload(ReceiverRequirement.receiver))
        .all()
    )
    audit_logs = (
        db.query(AdminAuditLog)
        .options(joinedload(AdminAuditLog.admin))
        .order_by(AdminAuditLog.created_at.desc())
        .limit(10)
        .all()
    )

    deliveries = list_all_deliveries(db)
    volunteer_stats = list_volunteers_with_stats(db)
    now = datetime.now(timezone.utc)

    total_donors = sum(1 for u in users if u.role == "donor")
    total_receivers = sum(1 for u in users if u.role == "receiver")
    total_volunteers = sum(1 for u in users if u.role == "volunteer")
    active_users = sum(1 for u in users if u.is_active and u.account_status == "active")
    suspended_users = sum(1 for u in users if u.account_status == "suspended")

    total_food_donations = sum(1 for d in donations if d.category == "Food")
    available_donations = sum(
        1 for d in donations if d.status == "Available" and d.remaining_quantity > 0
    )
    expired_donations = sum(
        1
        for d in donations
        if d.status == "Expired"
        or (d.status == "Available" and get_effective_expiry(d) <= now)
    )
    cancelled_donations = sum(1 for d in donations if d.status == "Expired")
    cancelled_deliveries = sum(1 for d in deliveries if d["deliveryStatus"] == "Cancelled")

    pending_requests = sum(1 for r in requests if r.status == "Pending")
    approved_requests = sum(
        1 for r in requests if r.status in ("Approved", "In Transit", "Fulfilled")
    )
    successful_allocations = [a for a in allocations if a.status != "Cancelled"]
    active_deliveries = sum(
        1 for d in deliveries if d["deliveryStatus"] in ACTIVE_DELIVERY_STATUSES
    )
    completed_deliveries = sum(
        1 for d in deliveries if d["deliveryStatus"] in ("Completed", "Delivered")
    )

    total_resources_distributed = round(
        sum(a.allocated_quantity for a in successful_allocations), 1
    )
    donation_by_id = {d.id: d for d in donations}
    estimated_food_wastage_prevented = round(
        sum(
            a.allocated_quantity
            for a in successful_allocations
            if donation_by_id.get(a.donation_id)
            and donation_by_id[a.donation_id].category == "Food"
        ),
        1,
    )

    # Chart 1: User registration trends by day
    reg_by_day: dict[str, dict[str, int]] = defaultdict(
        lambda: {"donors": 0, "receivers": 0, "volunteers": 0, "total": 0}
    )
    for u in users:
        day = ensure_utc(u.created_at).strftime("%Y-%m-%d")
        reg_by_day[day]["total"] += 1
        if u.role == "donor":
            reg_by_day[day]["donors"] += 1
        elif u.role == "receiver":
            reg_by_day[day]["receivers"] += 1
        elif u.role == "volunteer":
            reg_by_day[day]["volunteers"] += 1
    user_registration_trends = [
        {"date": k, **v} for k, v in sorted(reg_by_day.items())
    ]

    # Chart 2: Donations over time by day
    don_by_day: dict[str, dict[str, float]] = defaultdict(
        lambda: {"count": 0, "units": 0.0, "foodCount": 0}
    )
    for d in donations:
        day = ensure_utc(d.created_at).strftime("%Y-%m-%d")
        don_by_day[day]["count"] += 1
        don_by_day[day]["units"] += d.quantity
        if d.category == "Food":
            don_by_day[day]["foodCount"] += 1
    donations_over_time = [
        {"date": k, **v} for k, v in sorted(don_by_day.items())
    ]

    # Chart 3: Resource distribution by category
    category_distribution = []
    for cat in ("Food", "Clothes", "Essentials"):
        avail = sum(
            d.remaining_quantity
            for d in donations
            if d.category == cat and d.status == "Available"
        )
        alloc_u = sum(
            a.allocated_quantity
            for a in successful_allocations
            if donation_by_id.get(a.donation_id)
            and donation_by_id[a.donation_id].category == cat
        )
        unful_u = sum(
            max(0.0, r.required_quantity - r.fulfilled_quantity)
            for r in requirements
            if r.category == cat and r.status != "Fulfilled"
        )
        category_distribution.append(
            {
                "category": cat,
                "availableUnits": round(avail, 1),
                "allocatedUnits": round(alloc_u, 1),
                "unfulfilledUnits": round(unful_u, 1),
            }
        )

    # Chart 4: Donation status distribution
    status_counts: dict[str, int] = defaultdict(int)
    for d in donations:
        status_counts[d.status] += 1
    donation_status_distribution = [
        {"status": st, "count": status_counts.get(st, 0)}
        for st in ("Available", "Reserved", "Picked Up", "Expired")
    ]

    # Chart 5: Requests vs Successful Allocations by category
    req_vs_alloc = []
    for cat in ("Food", "Clothes", "Essentials"):
        req_count = sum(
            1
            for r in requests
            if donation_by_id.get(r.donation_id)
            and donation_by_id[r.donation_id].category == cat
        )
        alloc_count = sum(
            1
            for a in successful_allocations
            if donation_by_id.get(a.donation_id)
            and donation_by_id[a.donation_id].category == cat
        )
        req_vs_alloc.append(
            {
                "category": cat,
                "requests": req_count,
                "allocations": alloc_count,
            }
        )

    # Chart 6: Volunteer performance
    volunteer_performance = [
        {
            "name": v["name"],
            "activeTasks": v["activeTasksCount"],
            "completedDeliveries": v["completedDeliveriesCount"],
            "failedOrCancelled": v["failedTasksCount"] + v["cancelledTasksCount"],
            "completionRate": v["completionRate"],
        }
        for v in volunteer_stats
    ]

    # Chart 7: Monthly food distribution trends
    food_by_month: dict[str, dict[str, float]] = defaultdict(
        lambda: {"donatedUnits": 0.0, "distributedUnits": 0.0}
    )
    for d in donations:
        if d.category == "Food":
            month_key = ensure_utc(d.created_at).strftime("%Y-%m")
            food_by_month[month_key]["donatedUnits"] += d.quantity
    for a in successful_allocations:
        don = donation_by_id.get(a.donation_id)
        if don and don.category == "Food":
            month_key = ensure_utc(a.created_at).strftime("%Y-%m")
            food_by_month[month_key]["distributedUnits"] += a.allocated_quantity
    monthly_food_trends = [
        {"month": k, **v} for k, v in sorted(food_by_month.items())
    ]

    # Recent platform activities
    recent_activities: list[dict] = []
    for log in audit_logs:
        recent_activities.append(
            {
                "id": f"act-log-{log.id}",
                "type": "admin_action",
                "title": log.action.replace("_", " ").title(),
                "description": f"{log.target_type}:{log.target_id} by {log.admin.name if log.admin else log.admin_id}",
                "timestamp": ensure_utc(log.created_at).isoformat(),
            }
        )
    for alloc in allocations[:6]:
        recent_activities.append(
            {
                "id": f"act-alloc-{alloc.id}",
                "type": "allocation",
                "title": f"Allocation ({alloc.status})",
                "description": (
                    f"{alloc.allocated_quantity:g} {alloc.donation.unit if alloc.donation else 'units'} "
                    f"of {alloc.donation.title if alloc.donation else 'Donation'} → "
                    f"{(alloc.receiver.organization or alloc.receiver.name) if alloc.receiver else alloc.receiver_id}"
                ),
                "timestamp": ensure_utc(alloc.created_at).isoformat(),
            }
        )
    for req in requests[:6]:
        recent_activities.append(
            {
                "id": f"act-req-{req.id}",
                "type": "request",
                "title": f"Request {req.status}",
                "description": (
                    f"{(req.receiver.organization or req.receiver.name) if req.receiver else req.receiver_id} "
                    f"requested {req.requested_quantity:g} of {req.donation.title if req.donation else 'Donation'}"
                ),
                "timestamp": ensure_utc(req.created_at).isoformat(),
            }
        )
    recent_activities.sort(key=lambda x: x["timestamp"], reverse=True)

    alerts = _build_platform_alerts(
        db,
        donations=donations,
        requirements=requirements,
        deliveries=deliveries,
        users=users,
    )

    return {
        "kpis": {
            "totalUsers": len(users),
            "totalDonors": total_donors,
            "totalReceivers": total_receivers,
            "totalVolunteers": total_volunteers,
            "activeUsers": active_users,
            "suspendedUsers": suspended_users,
            "totalDonations": len(donations),
            "totalFoodDonations": total_food_donations,
            "availableDonations": available_donations,
            "pendingRequests": pending_requests,
            "approvedRequests": approved_requests,
            "successfulAllocations": len(successful_allocations),
            "activeDeliveries": active_deliveries,
            "completedDeliveries": completed_deliveries,
            "cancelledDonations": cancelled_donations + cancelled_deliveries,
            "expiredDonations": expired_donations,
            "totalResourcesDistributed": total_resources_distributed,
            "estimatedFoodWastagePrevented": estimated_food_wastage_prevented,
        },
        "charts": {
            "userRegistrationTrends": user_registration_trends,
            "donationsOverTime": donations_over_time,
            "resourceDistributionByCategory": category_distribution,
            "donationStatusDistribution": donation_status_distribution,
            "requestsVsAllocations": req_vs_alloc,
            "volunteerPerformance": volunteer_performance,
            "monthlyFoodDistributionTrends": monthly_food_trends,
        },
        "recentActivities": recent_activities[:12],
        "alerts": alerts,
    }


def list_admin_users(
    db: Session,
    *,
    search: str | None = None,
    role: str | None = None,
    account_status: str | None = None,
    is_active: bool | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """List registered users with search, role/status filtering, and pagination."""
    users = db.query(User).order_by(User.created_at.desc()).all()
    q = (search or "").strip().lower()
    filtered = []
    for u in users:
        if q and not (
            q in u.name.lower()
            or q in u.email.lower()
            or (u.phone and q in u.phone.lower())
            or (u.organization and q in u.organization.lower())
        ):
            continue
        if role and u.role != role:
            continue
        if account_status and u.account_status != account_status:
            continue
        if is_active is not None and u.is_active != is_active:
            continue
        filtered.append(_serialize_admin_user(u))

    return paginate_items(filtered, page, page_size)


def get_admin_user_detail(db: Session, user_id: str) -> dict:
    """Fetch individual user profile and role-relevant activity history."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    donations = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .filter(Donation.donor_id == user.id)
        .order_by(Donation.created_at.desc())
        .all()
    )
    requests = (
        db.query(DonationRequest)
        .options(joinedload(DonationRequest.donation).joinedload(Donation.donor), joinedload(DonationRequest.receiver))
        .filter(DonationRequest.receiver_id == user.id)
        .order_by(DonationRequest.created_at.desc())
        .all()
    )
    allocations = (
        db.query(ResourceAllocation)
        .options(joinedload(ResourceAllocation.donation).joinedload(Donation.donor), joinedload(ResourceAllocation.receiver))
        .filter(
            (ResourceAllocation.receiver_id == user.id)
            | (ResourceAllocation.allocated_by_id == user.id)
        )
        .order_by(ResourceAllocation.created_at.desc())
        .all()
    )
    audit_entries = (
        db.query(AdminAuditLog)
        .options(joinedload(AdminAuditLog.admin))
        .filter(AdminAuditLog.target_id == user.id)
        .order_by(AdminAuditLog.created_at.desc())
        .limit(20)
        .all()
    )
    volunteer_deliveries = (
        list_all_deliveries(db, volunteer_id=user.id) if user.role == "volunteer" else []
    )

    return {
        "user": _serialize_admin_user(user),
        "donationsCount": len(donations),
        "requestsCount": len(requests),
        "allocationsCount": len(allocations),
        "volunteerDeliveriesCount": len(volunteer_deliveries),
        "recentDonations": [serialize_donation(d).model_dump() for d in donations[:10]],
        "recentRequests": [serialize_request(r).model_dump() for r in requests[:10]],
        "recentAllocations": [
            serialize_allocation(a, include_exact_location=True).model_dump()
            for a in allocations[:10]
        ],
        "volunteerDeliveries": volunteer_deliveries[:10],
        "auditHistory": [
            {
                "id": a.id,
                "action": a.action,
                "adminName": a.admin.name if a.admin else a.admin_id,
                "details": a.details,
                "createdAt": ensure_utc(a.created_at).isoformat(),
            }
            for a in audit_entries
        ],
    }


def update_user_account_status(
    db: Session,
    *,
    admin: User,
    user_id: str,
    next_status: str,
    reason: str | None = None,
) -> dict:
    """Activate, deactivate, suspend, or restore a user account safely with audit logging."""
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot modify their own account status or privileges.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    if user.role == "admin" and next_status in ("inactive", "suspended"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin accounts cannot be suspended or deactivated via this action.",
        )

    clean_reason = reason.strip() if reason else None
    if next_status == "suspended" and not clean_reason:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A suspension reason is required when suspending an account.",
        )

    prev_status = user.account_status
    now = datetime.now(timezone.utc)

    if next_status == "active":
        user.is_active = True
        user.account_status = "active"
        user.suspension_reason = None
        user.suspended_at = None
        action_name = "USER_RESTORED" if prev_status == "suspended" else "USER_ACTIVATED"
    elif next_status == "inactive":
        user.is_active = False
        user.account_status = "inactive"
        action_name = "USER_DEACTIVATED"
    elif next_status == "suspended":
        user.is_active = False
        user.account_status = "suspended"
        user.suspension_reason = clean_reason
        user.suspended_at = now
        action_name = "USER_SUSPENDED"
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Status must be 'active', 'inactive', or 'suspended'.",
        )

    record_audit_log(
        db,
        admin_id=admin.id,
        action=action_name,
        target_type="user",
        target_id=user.id,
        details={
            "email": user.email,
            "role": user.role,
            "previousStatus": prev_status,
            "newStatus": user.account_status,
            "reason": clean_reason,
        },
    )

    create_notification(
        db,
        user_id=user.id,
        event_type="ACCOUNT_STATUS_CHANGED",
        title=f"Account {user.account_status.title()}",
        message=(
            f"Your REACH account status was updated to {user.account_status}."
            + (f" Reason: {clean_reason}" if clean_reason else "")
        ),
        related_entity_id=user.id,
        dedupe_key=f"acct:{user.id}:{user.account_status}:{int(now.timestamp())}",
    )

    db.commit()
    db.refresh(user)
    return _serialize_admin_user(user)


def list_admin_donors(
    db: Session,
    *,
    search: str | None = None,
    inactive_only: bool = False,
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """List donors with contribution statistics, inactivity flags, and issue counts."""
    donors = (
        db.query(User)
        .filter(User.role == "donor")
        .order_by(User.created_at.desc())
        .all()
    )
    donations = (
        db.query(Donation)
        .options(joinedload(Donation.food_safety))
        .all()
    )
    by_donor: dict[str, list[Donation]] = defaultdict(list)
    for d in donations:
        by_donor[d.donor_id].append(d)

    now = datetime.now(timezone.utc)
    q = (search or "").strip().lower()
    rows = []
    for donor in donors:
        if q and not (
            q in donor.name.lower()
            or q in donor.email.lower()
            or (donor.organization and q in donor.organization.lower())
        ):
            continue
        d_list = by_donor.get(donor.id, [])
        active_cnt = sum(
            1 for d in d_list if d.status == "Available" and d.remaining_quantity > 0
        )
        completed_cnt = sum(1 for d in d_list if d.status == "Picked Up")
        expired_cnt = sum(
            1
            for d in d_list
            if d.status == "Expired"
            or (d.status == "Available" and get_effective_expiry(d) <= now)
        )
        total_units = sum(d.quantity for d in d_list)
        distributed_units = sum(max(0.0, d.quantity - d.remaining_quantity) for d in d_list)
        is_inactive_donor = (not donor.is_active) or len(d_list) == 0
        if inactive_only and not is_inactive_donor:
            continue

        rows.append(
            {
                **_serialize_admin_user(donor),
                "totalDonations": len(d_list),
                "activeDonations": active_cnt,
                "completedDonations": completed_cnt,
                "expiredDonations": expired_cnt,
                "totalUnitsPosted": round(total_units, 1),
                "distributedUnits": round(distributed_units, 1),
                "isInactiveDonor": is_inactive_donor,
                "issuesCount": expired_cnt,
            }
        )
    return paginate_items(rows, page, page_size)


def get_admin_donor_detail(db: Session, donor_id: str) -> dict:
    """Return full donor profile, donations by state, stats, and reported/expiry issues."""
    donor = db.query(User).filter(User.id == donor_id, User.role == "donor").first()
    if not donor:
        raise HTTPException(status_code=404, detail="Donor not found.")

    donations = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .filter(Donation.donor_id == donor.id)
        .order_by(Donation.created_at.desc())
        .all()
    )
    donation_ids = [d.id for d in donations]
    requests = (
        db.query(DonationRequest)
        .options(joinedload(DonationRequest.donation).joinedload(Donation.donor), joinedload(DonationRequest.receiver))
        .filter(DonationRequest.donation_id.in_(donation_ids))
        .order_by(DonationRequest.created_at.desc())
        .all()
        if donation_ids
        else []
    )
    rejected_requests = [r for r in requests if r.status == "Rejected"]
    now = datetime.now(timezone.utc)

    serialized = [serialize_donation(d).model_dump() for d in donations]
    issues = []
    for d in donations:
        eff_exp = get_effective_expiry(d)
        if d.status == "Expired" or (d.status == "Available" and eff_exp <= now):
            issues.append(
                {
                    "id": f"issue-exp-{d.id}",
                    "type": "expired_unclaimed",
                    "severity": "warning",
                    "message": f"'{d.title}' expired with {d.remaining_quantity:g} {d.unit} remaining.",
                    "createdAt": eff_exp.isoformat(),
                }
            )
    for r in rejected_requests:
        issues.append(
            {
                "id": f"issue-rej-{r.id}",
                "type": "rejected_request",
                "severity": "info",
                "message": f"Request from {(r.receiver.organization or r.receiver.name) if r.receiver else r.receiver_id} was rejected.",
                "createdAt": ensure_utc(r.updated_at).isoformat(),
            }
        )

    return {
        "donor": _serialize_admin_user(donor),
        "stats": {
            "totalDonations": len(donations),
            "activeDonations": sum(1 for d in donations if d.status == "Available" and d.remaining_quantity > 0),
            "completedDonations": sum(1 for d in donations if d.status == "Picked Up"),
            "expiredDonations": sum(1 for d in donations if d.status == "Expired"),
            "rejectedRequestsCount": len(rejected_requests),
            "totalUnitsPosted": round(sum(d.quantity for d in donations), 1),
            "distributedUnits": round(sum(max(0.0, d.quantity - d.remaining_quantity) for d in donations), 1),
        },
        "donations": serialized,
        "issues": issues,
    }


def list_admin_receivers(
    db: Session,
    *,
    search: str | None = None,
    urgent_only: bool = False,
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """List receivers with requirements, request counts, allocations, and urgency indicators."""
    receivers = (
        db.query(User)
        .options(
            joinedload(User.receiver_preference),
            joinedload(User.requirements),
            joinedload(User.requests),
            joinedload(User.allocations_received),
        )
        .filter(User.role == "receiver")
        .order_by(User.created_at.desc())
        .all()
    )

    q = (search or "").strip().lower()
    rows = []
    for rec in receivers:
        if q and not (
            q in rec.name.lower()
            or q in rec.email.lower()
            or (rec.organization and q in rec.organization.lower())
        ):
            continue
        pref = rec.receiver_preference
        open_reqs = [r for r in rec.requirements if r.status != "Fulfilled"]
        fulfilled_reqs = [r for r in rec.requirements if r.status == "Fulfilled"]
        has_urgent = any(
            r.urgency in ("Critical", "High") and r.status != "Fulfilled"
            for r in rec.requirements
        ) or (pref is not None and pref.urgency_level in ("Critical", "High"))
        if urgent_only and not has_urgent:
            continue

        rows.append(
            {
                **_serialize_admin_user(rec),
                "urgencyLevel": pref.urgency_level if pref else "Medium",
                "beneficiariesCount": pref.beneficiaries_count if pref else 25,
                "preferredRadiusKm": pref.preferred_radius_km if pref else 12,
                "collectionReady": pref.collection_ready if pref else True,
                "openRequirementsCount": len(open_reqs),
                "fulfilledRequirementsCount": len(fulfilled_reqs),
                "submittedRequestsCount": len(rec.requests),
                "allocationsCount": len([a for a in rec.allocations_received if a.status != "Cancelled"]),
                "hasUrgentNeeds": has_urgent,
            }
        )
    return paginate_items(rows, page, page_size)


def get_admin_receiver_detail(db: Session, receiver_id: str) -> dict:
    """Return full receiver profile, preferences, requirements, requests, and allocations."""
    rec = (
        db.query(User)
        .options(
            joinedload(User.receiver_preference),
            joinedload(User.requirements),
        )
        .filter(User.id == receiver_id, User.role == "receiver")
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Receiver not found.")

    pref = rec.receiver_preference
    if pref is None:
        pref = ReceiverPreference(user_id=rec.id)
        db.add(pref)
        db.commit()
        db.refresh(pref)

    requests = (
        db.query(DonationRequest)
        .options(joinedload(DonationRequest.donation).joinedload(Donation.donor), joinedload(DonationRequest.receiver))
        .filter(DonationRequest.receiver_id == rec.id)
        .order_by(DonationRequest.created_at.desc())
        .all()
    )
    allocations = (
        db.query(ResourceAllocation)
        .options(joinedload(ResourceAllocation.donation).joinedload(Donation.donor), joinedload(ResourceAllocation.receiver))
        .filter(ResourceAllocation.receiver_id == rec.id)
        .order_by(ResourceAllocation.created_at.desc())
        .all()
    )

    return {
        "receiver": _serialize_admin_user(rec),
        "profile": serialize_receiver_profile(rec, pref).model_dump(),
        "requirements": [serialize_requirement(r).model_dump() for r in rec.requirements],
        "requests": [serialize_request(r).model_dump() for r in requests],
        "allocations": [
            serialize_allocation(a, include_exact_location=True).model_dump()
            for a in allocations
        ],
    }


def list_admin_donations(
    db: Session,
    *,
    search: str | None = None,
    category: str | None = None,
    status_filter: str | None = None,
    unallocated_only: bool = False,
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """List all platform donations with search, category/status filters, and pagination."""
    donations = (
        db.query(Donation)
        .options(
            joinedload(Donation.donor),
            joinedload(Donation.food_safety),
            joinedload(Donation.requests),
            joinedload(Donation.allocations),
        )
        .order_by(Donation.created_at.desc())
        .all()
    )
    q = (search or "").strip().lower()
    now = datetime.now(timezone.utc)
    rows = []
    for d in donations:
        if q and not (
            q in d.title.lower()
            or q in d.location.lower()
            or (d.donor and q in (d.donor.organization or d.donor.name).lower())
        ):
            continue
        if category and d.category != category:
            continue
        if status_filter and d.status != status_filter:
            continue
        active_allocs = [a for a in d.allocations if a.status != "Cancelled"]
        if unallocated_only and len(active_allocs) > 0:
            continue

        eff_exp = get_effective_expiry(d)
        item = serialize_donation(d).model_dump()
        item["requestsCount"] = len(d.requests)
        item["allocationsCount"] = len(active_allocs)
        item["isExpired"] = d.status == "Expired" or eff_exp <= now
        item["effectiveExpiry"] = eff_exp.isoformat()
        rows.append(item)

    return paginate_items(rows, page, page_size)


def get_admin_donation_detail(db: Session, donation_id: str) -> dict:
    """Return full donation detail, requests, and allocations."""
    don = (
        db.query(Donation)
        .options(
            joinedload(Donation.donor),
            joinedload(Donation.food_safety),
            joinedload(Donation.requests).joinedload(DonationRequest.receiver),
            joinedload(Donation.allocations).joinedload(ResourceAllocation.receiver),
        )
        .filter(Donation.id == donation_id)
        .first()
    )
    if not don:
        raise HTTPException(status_code=404, detail="Donation not found.")

    return {
        "donation": serialize_donation(don).model_dump(),
        "requests": [serialize_request(r).model_dump() for r in don.requests],
        "allocations": [
            serialize_allocation(a, include_exact_location=True).model_dump()
            for a in don.allocations
        ],
    }


def update_admin_donation_status(
    db: Session,
    *,
    admin: User,
    donation_id: str,
    next_status: str,
    reason: str | None = None,
) -> dict:
    """Allow admin to update donation lifecycle status while enforcing inventory & allocation invariants."""
    if next_status not in ("Available", "Reserved", "Picked Up", "Expired"):
        raise HTTPException(status_code=422, detail="Invalid donation status.")

    don = (
        db.query(Donation)
        .options(
            joinedload(Donation.donor),
            joinedload(Donation.food_safety),
            joinedload(Donation.allocations),
        )
        .filter(Donation.id == donation_id)
        .first()
    )
    if not don:
        raise HTTPException(status_code=404, detail="Donation not found.")

    prev_status = don.status
    if prev_status == next_status:
        return serialize_donation(don).model_dump()

    active_allocs = [
        a for a in don.allocations if a.status in ("Allocated", "In Transit")
    ]
    in_transit_allocs = [a for a in don.allocations if a.status == "In Transit"]

    if next_status == "Available":
        if don.remaining_quantity <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Cannot change an exhausted donation (remaining quantity = 0) "
                    "to Available."
                ),
            )
        if get_effective_expiry(don) <= datetime.now(timezone.utc):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot mark an expired past-deadline donation as Available.",
            )

    if next_status == "Reserved" and don.remaining_quantity <= 0 and not active_allocs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot mark an exhausted donation as Reserved when no active allocations exist.",
        )

    if next_status == "Picked Up" and active_allocs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Cannot mark donation as Picked Up while active allocations are "
                "still Allocated or In Transit."
            ),
        )

    if next_status == "Expired" and in_transit_allocs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot mark donation as Expired while an allocation is In Transit.",
        )

    don.status = next_status
    record_audit_log(
        db,
        admin_id=admin.id,
        action="DONATION_STATUS_UPDATED",
        target_type="donation",
        target_id=don.id,
        details={
            "title": don.title,
            "previousStatus": prev_status,
            "newStatus": next_status,
            "reason": reason,
        },
    )
    db.commit()
    db.refresh(don)
    return serialize_donation(don).model_dump()


def list_admin_allocations(
    db: Session,
    *,
    status_filter: str | None = None,
    category: str | None = None,
    partial_only: bool = False,
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """List resource allocations with match scores, reasons, and partial allocation flag."""
    allocations = (
        db.query(ResourceAllocation)
        .options(
            joinedload(ResourceAllocation.donation).joinedload(Donation.donor),
            joinedload(ResourceAllocation.receiver),
        )
        .order_by(ResourceAllocation.created_at.desc())
        .all()
    )
    rows = []
    for alloc in allocations:
        don = alloc.donation
        if status_filter and alloc.status != status_filter:
            continue
        if category and (not don or don.category != category):
            continue
        is_partial = (
            don is not None and alloc.allocated_quantity < don.quantity
        ) or (alloc.allocated_quantity < alloc.requested_quantity)
        if partial_only and not is_partial:
            continue
        item = serialize_allocation(alloc, include_exact_location=True).model_dump()
        item["isPartial"] = is_partial
        item["deliveryStatus"] = alloc.delivery_status
        item["assignedVolunteerId"] = alloc.assigned_volunteer_id
        rows.append(item)

    return paginate_items(rows, page, page_size)


def get_admin_matching_overview(db: Session) -> dict:
    """Reuse RM matching engine to expose live recommendations, fairness, and unfulfilled needs."""
    donations = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .all()
    )
    receivers = (
        db.query(User)
        .options(joinedload(User.receiver_preference), joinedload(User.requirements))
        .filter(User.role == "receiver")
        .all()
    )
    allocations = (
        db.query(ResourceAllocation)
        .options(joinedload(ResourceAllocation.donation), joinedload(ResourceAllocation.receiver))
        .all()
    )
    requests = (
        db.query(DonationRequest)
        .options(joinedload(DonationRequest.donation).joinedload(Donation.donor), joinedload(DonationRequest.receiver))
        .all()
    )
    requirements = (
        db.query(ReceiverRequirement)
        .options(joinedload(ReceiverRequirement.receiver))
        .all()
    )

    now = datetime.now(timezone.utc)
    live_recommendations: list[dict] = []
    for don in donations:
        if don.status != "Available" or don.remaining_quantity <= 0:
            continue
        for rec in receivers:
            pref = rec.receiver_preference
            radius_km = float(pref.preferred_radius_km if pref else 12)
            pref_cats = (
                set(json.loads(pref.required_categories))
                if pref and pref.required_categories
                else {"Food", "Clothes", "Essentials"}
            )
            req_cats = {
                r.category
                for r in rec.requirements
                if r.status in ("Open", "Partially Fulfilled")
                and (r.required_quantity - r.fulfilled_quantity) > 0
            }
            allowed_cats = req_cats or pref_cats
            req_qty, urgency, beneficiaries, ready, submitted_at, req_id = resolve_receiver_context(
                receiver=rec,
                pref=pref,
                requirements=list(rec.requirements),
                category=don.category,
            )
            eligible, _, dist = evaluate_eligibility(
                donation=don,
                receiver_lat=rec.lat,
                receiver_lng=rec.lng,
                radius_km=radius_km,
                allowed_categories=allowed_cats,
                collection_ready=ready,
                now=now,
            )
            if not eligible:
                continue
            score, breakdown, reasons = compute_match_score(
                donation=don,
                distance_km=dist,
                radius_km=radius_km,
                required_quantity=req_qty,
                urgency=urgency,
                beneficiaries_count=beneficiaries,
                collection_ready=ready,
                submitted_at=submitted_at,
                now=now,
            )
            live_recommendations.append(
                {
                    "donationId": don.id,
                    "donationTitle": don.title,
                    "category": don.category,
                    "remainingQuantity": don.remaining_quantity,
                    "unit": don.unit,
                    "receiverId": rec.id,
                    "receiverName": rec.organization or rec.name,
                    "urgency": urgency,
                    "distanceKm": dist,
                    "matchScore": score,
                    "scoreBreakdown": breakdown,
                    "reasons": reasons,
                    "requirementId": req_id,
                }
            )

    live_recommendations.sort(key=lambda x: (-x["matchScore"], x["distanceKm"]))

    unfulfilled_requirements = [
        {
            **serialize_requirement(r).model_dump(),
            "receiverName": (r.receiver.organization or r.receiver.name) if r.receiver else r.receiver_id,
        }
        for r in requirements
        if r.status != "Fulfilled" and (r.required_quantity - r.fulfilled_quantity) > 0
    ]

    rejected_requests = [
        serialize_request(r).model_dump() for r in requests if r.status == "Rejected"
    ]

    partial_allocations = [
        serialize_allocation(a, include_exact_location=True).model_dump()
        for a in allocations
        if a.status != "Cancelled"
        and (
            (a.donation and a.allocated_quantity < a.donation.quantity)
            or a.allocated_quantity < a.requested_quantity
        )
    ]

    # Fairness metric: coverage ratio across receivers with requirements
    coverage_by_receiver: dict[str, dict] = {}
    for r in requirements:
        entry = coverage_by_receiver.setdefault(
            r.receiver_id,
            {
                "receiverId": r.receiver_id,
                "receiverName": (r.receiver.organization or r.receiver.name) if r.receiver else r.receiver_id,
                "required": 0.0,
                "fulfilled": 0.0,
            },
        )
        entry["required"] += r.required_quantity
        entry["fulfilled"] += r.fulfilled_quantity
    fairness = [
        {
            **item,
            "coveragePct": round((item["fulfilled"] / item["required"]) * 100.0, 1)
            if item["required"] > 0
            else 0.0,
        }
        for item in coverage_by_receiver.values()
    ]

    return {
        "liveRecommendations": live_recommendations[:25],
        "unfulfilledRequirements": unfulfilled_requirements,
        "rejectedRequests": rejected_requests,
        "partialAllocations": partial_allocations,
        "fairnessMetrics": fairness,
        "rejectedRequestsCount": len(rejected_requests),
        "partialAllocationsCount": len(partial_allocations),
        "unfulfilledRequirementsCount": len(unfulfilled_requirements),
    }


def get_admin_notifications(db: Session, *, limit: int = 50) -> dict:
    """Return persisted platform notifications alongside live operational alerts."""
    notes = (
        db.query(Notification)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .all()
    )
    donations = db.query(Donation).options(joinedload(Donation.donor), joinedload(Donation.food_safety)).all()
    requirements = db.query(ReceiverRequirement).options(joinedload(ReceiverRequirement.receiver)).all()
    users = db.query(User).all()
    deliveries = list_all_deliveries(db)
    alerts = _build_platform_alerts(
        db,
        donations=donations,
        requirements=requirements,
        deliveries=deliveries,
        users=users,
    )
    return {
        "notifications": [serialize_notification(n).model_dump() for n in notes],
        "alerts": alerts,
    }


def generate_admin_report(
    db: Session,
    *,
    period: str = "daily",
    start_date: str | None = None,
    end_date: str | None = None,
    category: str | None = None,
) -> dict:
    """Generate database-backed analytical reports with date-range and category filtering."""
    start_dt = _parse_iso_date(start_date, end_of_day=False)
    end_dt = _parse_iso_date(end_date, end_of_day=True)

    donations = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .all()
    )
    requests = (
        db.query(DonationRequest)
        .options(joinedload(DonationRequest.donation), joinedload(DonationRequest.receiver))
        .all()
    )
    allocations = (
        db.query(ResourceAllocation)
        .options(joinedload(ResourceAllocation.donation).joinedload(Donation.donor), joinedload(ResourceAllocation.receiver))
        .all()
    )
    deliveries = list_all_deliveries(db)
    volunteer_stats = list_volunteers_with_stats(db)
    now = datetime.now(timezone.utc)

    def in_range(dt: datetime) -> bool:
        utc_dt = ensure_utc(dt)
        if start_dt and utc_dt < start_dt:
            return False
        if end_dt and utc_dt > end_dt:
            return False
        return True

    filtered_donations = [
        d
        for d in donations
        if in_range(d.created_at) and (not category or d.category == category)
    ]
    donation_by_id = {d.id: d for d in donations}

    filtered_requests = [
        r
        for r in requests
        if in_range(r.created_at)
        and (
            not category
            or (
                donation_by_id.get(r.donation_id)
                and donation_by_id[r.donation_id].category == category
            )
        )
    ]
    filtered_allocations = [
        a
        for a in allocations
        if in_range(a.created_at)
        and (
            not category
            or (
                donation_by_id.get(a.donation_id)
                and donation_by_id[a.donation_id].category == category
            )
        )
    ]
    filtered_deliveries = [
        d
        for d in deliveries
        if in_range(datetime.fromisoformat(d["createdAt"]))
        and (not category or d["donationCategory"] == category)
    ]

    # Bucket key formatting for daily / weekly / monthly
    def bucket_key(dt: datetime) -> str:
        u = ensure_utc(dt)
        if period == "monthly":
            return u.strftime("%Y-%m")
        if period == "weekly":
            iso = u.isocalendar()
            return f"{iso.year}-W{iso.week:02d}"
        return u.strftime("%Y-%m-%d")

    buckets: dict[str, dict[str, float]] = defaultdict(
        lambda: {
            "donationsCount": 0,
            "donatedUnits": 0.0,
            "requestsCount": 0,
            "allocationsCount": 0,
            "allocatedUnits": 0.0,
            "expiredUnits": 0.0,
        }
    )

    for d in filtered_donations:
        b = bucket_key(d.created_at)
        buckets[b]["donationsCount"] += 1
        buckets[b]["donatedUnits"] += d.quantity
        if d.status == "Expired" or (d.status == "Available" and get_effective_expiry(d) <= now):
            buckets[b]["expiredUnits"] += d.remaining_quantity
    for r in filtered_requests:
        b = bucket_key(r.created_at)
        buckets[b]["requestsCount"] += 1
    for a in filtered_allocations:
        if a.status != "Cancelled":
            b = bucket_key(a.created_at)
            buckets[b]["allocationsCount"] += 1
            buckets[b]["allocatedUnits"] += a.allocated_quantity

    timeline = [{"period": k, **v} for k, v in sorted(buckets.items())]

    # Donor contributions
    donor_map: dict[str, dict] = {}
    for d in filtered_donations:
        donor_name = (d.donor.organization or d.donor.name) if d.donor else d.donor_id
        entry = donor_map.setdefault(
            d.donor_id,
            {
                "donorId": d.donor_id,
                "donorName": donor_name,
                "donationsCount": 0,
                "totalUnits": 0.0,
                "distributedUnits": 0.0,
            },
        )
        entry["donationsCount"] += 1
        entry["totalUnits"] += d.quantity
        entry["distributedUnits"] += max(0.0, d.quantity - d.remaining_quantity)

    successful_allocs = [a for a in filtered_allocations if a.status != "Cancelled"]
    expired_donations = [
        d
        for d in filtered_donations
        if d.status == "Expired"
        or (d.status == "Available" and get_effective_expiry(d) <= now)
    ]
    completed_deliveries = sum(
        1
        for d in filtered_deliveries
        if d["deliveryStatus"] in ("Completed", "Delivered")
    )
    delivery_completion_rate = (
        round((completed_deliveries / len(filtered_deliveries)) * 100.0, 1)
        if filtered_deliveries
        else 0.0
    )
    food_wastage_prevented = round(
        sum(
            a.allocated_quantity
            for a in successful_allocs
            if donation_by_id.get(a.donation_id)
            and donation_by_id[a.donation_id].category == "Food"
        ),
        1,
    )

    return {
        "filters": {
            "period": period,
            "startDate": start_date,
            "endDate": end_date,
            "category": category or "ALL",
        },
        "summary": {
            "totalDonations": len(filtered_donations),
            "totalDonatedUnits": round(sum(d.quantity for d in filtered_donations), 1),
            "totalRequests": len(filtered_requests),
            "successfulAllocations": len(successful_allocs),
            "totalDistributedUnits": round(sum(a.allocated_quantity for a in successful_allocs), 1),
            "expiredResourcesCount": len(expired_donations),
            "expiredUnits": round(sum(d.remaining_quantity for d in expired_donations), 1),
            "estimatedFoodWastagePrevented": food_wastage_prevented,
            "deliveryCompletionRate": delivery_completion_rate,
            "totalDeliveries": len(filtered_deliveries),
            "completedDeliveries": completed_deliveries,
        },
        "timeline": timeline,
        "donorContributions": sorted(
            donor_map.values(), key=lambda x: -x["totalUnits"]
        ),
        "volunteerPerformance": volunteer_stats,
        "expiredResources": [
            serialize_donation(d).model_dump() for d in expired_donations
        ],
    }


def export_admin_report_csv(
    db: Session,
    *,
    period: str = "daily",
    start_date: str | None = None,
    end_date: str | None = None,
    category: str | None = None,
) -> str:
    """Export the generated analytical report as a CSV string."""
    report = generate_admin_report(
        db,
        period=period,
        start_date=start_date,
        end_date=end_date,
        category=category,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)

    writer.writerow(["REACH Admin Report"])
    writer.writerow(["Period", period, "Category", category or "ALL", "Start", start_date or "-", "End", end_date or "-"])
    writer.writerow([])

    writer.writerow(["Summary Metric", "Value"])
    for key, val in report["summary"].items():
        writer.writerow([key, val])
    writer.writerow([])

    writer.writerow(
        [
            "Period Bucket",
            "Donations Count",
            "Donated Units",
            "Requests Count",
            "Allocations Count",
            "Allocated Units",
            "Expired Units",
        ]
    )
    for row in report["timeline"]:
        writer.writerow(
            [
                row["period"],
                row["donationsCount"],
                row["donatedUnits"],
                row["requestsCount"],
                row["allocationsCount"],
                row["allocatedUnits"],
                row["expiredUnits"],
            ]
        )
    writer.writerow([])

    writer.writerow(["Donor Name", "Donations Count", "Total Units", "Distributed Units"])
    for donor in report["donorContributions"]:
        writer.writerow(
            [
                donor["donorName"],
                donor["donationsCount"],
                donor["totalUnits"],
                donor["distributedUnits"],
            ]
        )

    return buf.getvalue()


def list_audit_logs(
    db: Session,
    *,
    action: str | None = None,
    target_type: str | None = None,
    admin_id: str | None = None,
    page: int = 1,
    page_size: int = 25,
) -> dict:
    """Return paginated administrative audit logs."""
    query = (
        db.query(AdminAuditLog)
        .options(joinedload(AdminAuditLog.admin))
        .order_by(AdminAuditLog.created_at.desc())
    )
    if action:
        query = query.filter(AdminAuditLog.action == action)
    if target_type:
        query = query.filter(AdminAuditLog.target_type == target_type)
    if admin_id:
        query = query.filter(AdminAuditLog.admin_id == admin_id)

    logs = query.all()
    rows = []
    for entry in logs:
        parsed_details = entry.details
        if entry.details:
            try:
                parsed_details = json.loads(entry.details)
            except json.JSONDecodeError:
                parsed_details = entry.details
        rows.append(
            {
                "id": entry.id,
                "adminId": entry.admin_id,
                "adminName": entry.admin.name if entry.admin else entry.admin_id,
                "adminEmail": entry.admin.email if entry.admin else None,
                "action": entry.action,
                "targetType": entry.target_type,
                "targetId": entry.target_id,
                "details": parsed_details,
                "createdAt": ensure_utc(entry.created_at).isoformat(),
            }
        )
    return paginate_items(rows, page, page_size)
