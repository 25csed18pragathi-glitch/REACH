"""Admin Management API routes (strictly protected by admin RBAC)."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session, joinedload

from app.core.security import require_roles
from app.db.session import get_db
from app.models.donation import Donation
from app.models.matching import ResourceAllocation
from app.models.user import User
from app.schemas.admin import (
    AdminDonationStatusUpdateRequest,
    AssignVolunteerRequest,
    DeliveryStatusUpdateRequest,
    UserStatusUpdateRequest,
    VolunteerAvailabilityUpdateRequest,
)
from app.services.admin_service import (
    export_admin_report_csv,
    generate_admin_report,
    get_admin_dashboard,
    get_admin_donation_detail,
    get_admin_donor_detail,
    get_admin_matching_overview,
    get_admin_notifications,
    get_admin_receiver_detail,
    get_admin_user_detail,
    list_admin_allocations,
    list_admin_donations,
    list_admin_donors,
    list_admin_receivers,
    list_admin_users,
    list_audit_logs,
    paginate_items,
    record_audit_log,
    update_admin_donation_status,
    update_user_account_status,
)
from app.services.serializers import serialize_allocation
from app.services.volunteer_service import (
    assign_volunteer_to_delivery,
    list_all_deliveries,
    list_volunteers_with_stats,
    update_delivery_status,
)

router = APIRouter(prefix="/admin", tags=["admin"])
require_admin = require_roles("admin")


@router.get("/dashboard")
def admin_dashboard(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    """Return real-time KPIs, Recharts datasets, recent activity, and operational alerts."""
    return get_admin_dashboard(db)


@router.get("/analytics")
def admin_analytics(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    """Return chart analytics and distribution summary for the admin workspace."""
    dashboard = get_admin_dashboard(db)
    return {
        "kpis": dashboard["kpis"],
        "charts": dashboard["charts"],
    }


@router.get("/users")
def admin_list_users(
    search: str | None = Query(default=None),
    role: str | None = Query(default=None),
    account_status: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return list_admin_users(
        db,
        search=search,
        role=role,
        account_status=account_status,
        is_active=is_active,
        page=page,
        page_size=page_size,
    )


@router.get("/users/{user_id}")
def admin_get_user(
    user_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return get_admin_user_detail(db, user_id)


@router.patch("/users/{user_id}/status")
def admin_update_user_status(
    user_id: str,
    payload: UserStatusUpdateRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return update_user_account_status(
        db,
        admin=current_admin,
        user_id=user_id,
        next_status=payload.status,
        reason=payload.reason,
    )


@router.get("/donors")
def admin_list_donors(
    search: str | None = Query(default=None),
    inactive_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return list_admin_donors(
        db,
        search=search,
        inactive_only=inactive_only,
        page=page,
        page_size=page_size,
    )


@router.get("/donors/{donor_id}")
def admin_get_donor(
    donor_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return get_admin_donor_detail(db, donor_id)


@router.get("/receivers")
def admin_list_receivers(
    search: str | None = Query(default=None),
    urgent_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return list_admin_receivers(
        db,
        search=search,
        urgent_only=urgent_only,
        page=page,
        page_size=page_size,
    )


@router.get("/receivers/{receiver_id}")
def admin_get_receiver(
    receiver_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return get_admin_receiver_detail(db, receiver_id)


@router.get("/volunteers")
def admin_list_volunteers(
    search: str | None = Query(default=None),
    available: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    volunteers = list_volunteers_with_stats(db, search=search, available=available)
    return paginate_items(volunteers, page, page_size)


@router.get("/volunteers/{volunteer_id}")
def admin_get_volunteer(
    volunteer_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    all_vols = list_volunteers_with_stats(db)
    vol = next((v for v in all_vols if v["id"] == volunteer_id), None)
    if vol is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Volunteer not found.",
        )
    history = list_all_deliveries(db, volunteer_id=volunteer_id)
    return {
        "volunteer": vol,
        "deliveries": history,
    }


@router.patch("/volunteers/{volunteer_id}/availability")
def admin_update_volunteer_availability(
    volunteer_id: str,
    payload: VolunteerAvailabilityUpdateRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    vol = (
        db.query(User)
        .filter(User.id == volunteer_id, User.role == "volunteer")
        .first()
    )
    if not vol:
        raise HTTPException(status_code=404, detail="Volunteer not found.")

    prev = vol.volunteer_available
    vol.volunteer_available = payload.available
    record_audit_log(
        db,
        admin_id=current_admin.id,
        action="VOLUNTEER_AVAILABILITY_UPDATED",
        target_type="volunteer",
        target_id=vol.id,
        details={
            "previousAvailable": prev,
            "newAvailable": payload.available,
            "reason": payload.reason,
        },
    )
    db.commit()
    all_vols = list_volunteers_with_stats(db)
    return next(v for v in all_vols if v["id"] == volunteer_id)


@router.get("/donations")
def admin_list_donations(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    unallocated_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return list_admin_donations(
        db,
        search=search,
        category=category,
        status_filter=status_filter,
        unallocated_only=unallocated_only,
        page=page,
        page_size=page_size,
    )


@router.get("/donations/{donation_id}")
def admin_get_donation(
    donation_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return get_admin_donation_detail(db, donation_id)


@router.patch("/donations/{donation_id}/status")
def admin_update_donation_status(
    donation_id: str,
    payload: AdminDonationStatusUpdateRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return update_admin_donation_status(
        db,
        admin=current_admin,
        donation_id=donation_id,
        next_status=payload.status,
        reason=payload.reason,
    )


@router.get("/allocations")
def admin_list_allocations(
    status_filter: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    partial_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return list_admin_allocations(
        db,
        status_filter=status_filter,
        category=category,
        partial_only=partial_only,
        page=page,
        page_size=page_size,
    )


@router.get("/allocations/{allocation_id}")
def admin_get_allocation(
    allocation_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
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
        raise HTTPException(status_code=404, detail="Allocation not found.")
    data = serialize_allocation(alloc, include_exact_location=True).model_dump()
    data["deliveryStatus"] = alloc.delivery_status
    data["assignedVolunteerId"] = alloc.assigned_volunteer_id
    return data


@router.get("/matching/overview")
def admin_matching_overview(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return get_admin_matching_overview(db)


@router.get("/deliveries")
def admin_list_deliveries(
    delivery_status: str | None = Query(default=None),
    volunteer_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    deliveries = list_all_deliveries(
        db,
        delivery_status=delivery_status,
        volunteer_id=volunteer_id,
    )
    return paginate_items(deliveries, page, page_size)


@router.patch("/deliveries/{delivery_id}/assign")
def admin_assign_volunteer(
    delivery_id: str,
    payload: AssignVolunteerRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    updated, prev_volunteer_id = assign_volunteer_to_delivery(
        db,
        delivery_id=delivery_id,
        volunteer_id=payload.volunteerId,
        notes=payload.notes,
    )
    action_name = (
        "VOLUNTEER_REASSIGNED"
        if prev_volunteer_id and prev_volunteer_id != payload.volunteerId
        else "VOLUNTEER_ASSIGNED"
    )
    record_audit_log(
        db,
        admin_id=current_admin.id,
        action=action_name,
        target_type="delivery",
        target_id=updated["id"],
        details={
            "previousVolunteerId": prev_volunteer_id,
            "volunteerId": payload.volunteerId,
            "volunteerName": updated["assignedVolunteerName"],
            "notes": payload.notes,
        },
    )
    db.commit()
    return updated


@router.patch("/deliveries/{delivery_id}/status")
def admin_update_delivery_status(
    delivery_id: str,
    payload: DeliveryStatusUpdateRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    updated, prev_status = update_delivery_status(
        db,
        delivery_id=delivery_id,
        next_delivery_status=payload.deliveryStatus,
        notes=payload.notes,
    )
    record_audit_log(
        db,
        admin_id=current_admin.id,
        action="DELIVERY_STATUS_UPDATED",
        target_type="delivery",
        target_id=updated["id"],
        details={
            "previousStatus": prev_status,
            "newStatus": payload.deliveryStatus,
            "notes": payload.notes,
        },
    )
    db.commit()
    return updated


@router.get("/notifications")
def admin_notifications(
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return get_admin_notifications(db, limit=limit)


@router.get("/reports")
def admin_reports(
    period: str = Query(default="daily", pattern="^(daily|weekly|monthly)$"),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    category: str | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return generate_admin_report(
        db,
        period=period,
        start_date=start_date,
        end_date=end_date,
        category=category,
    )


@router.get("/reports/export")
def admin_export_reports_csv(
    period: str = Query(default="daily", pattern="^(daily|weekly|monthly)$"),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    category: str | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    csv_text = export_admin_report_csv(
        db,
        period=period,
        start_date=start_date,
        end_date=end_date,
        category=category,
    )
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="reach_admin_report_{period}.csv"'
        },
    )


@router.get("/audit-logs")
def admin_audit_logs(
    action: str | None = Query(default=None),
    target_type: str | None = Query(default=None),
    admin_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return list_audit_logs(
        db,
        action=action,
        target_type=target_type,
        admin_id=admin_id,
        page=page,
        page_size=page_size,
    )
