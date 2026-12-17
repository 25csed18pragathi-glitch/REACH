"""Comprehensive tests for REACH Admin Management Module, RBAC, VM/RM integration, and Audit Logs."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import app.models  # noqa: F401
from app.db.seed import ensure_schema_updates, seed_demo_data
from app.db.session import Base, get_db
from main import app


@pytest.fixture()
def admin_client(tmp_path: Path):
    db_file = tmp_path / "test_admin.db"
    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine
    )
    Base.metadata.create_all(bind=test_engine)
    ensure_schema_updates(test_engine)

    seed_db = TestingSessionLocal()
    try:
        seed_demo_data(seed_db)
    finally:
        seed_db.close()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


def _login(client: TestClient, email: str, password: str = "password123") -> dict[str, str]:
    res = client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_admin_rbac_and_non_admin_rejection(admin_client: TestClient):
    # Unauthenticated requests rejected with 401
    assert admin_client.get("/admin/dashboard").status_code == 401
    assert admin_client.get("/admin/audit-logs").status_code == 401

    # Non-admin users rejected with 403 across all admin sections
    for email in ("donor@reach.org", "receiver@reach.org", "volunteer@reach.org"):
        headers = _login(admin_client, email)
        assert admin_client.get("/admin/dashboard", headers=headers).status_code == 403
        assert admin_client.get("/admin/users", headers=headers).status_code == 403
        assert admin_client.get("/admin/donors", headers=headers).status_code == 403
        assert admin_client.get("/admin/receivers", headers=headers).status_code == 403
        assert admin_client.get("/admin/volunteers", headers=headers).status_code == 403
        assert admin_client.get("/admin/donations", headers=headers).status_code == 403
        assert admin_client.get("/admin/allocations", headers=headers).status_code == 403
        assert admin_client.get("/admin/deliveries", headers=headers).status_code == 403
        assert admin_client.get("/admin/reports", headers=headers).status_code == 403
        assert admin_client.get("/admin/audit-logs", headers=headers).status_code == 403

    # Admin login succeeds
    admin_headers = _login(admin_client, "admin@reach.org")
    dash = admin_client.get("/admin/dashboard", headers=admin_headers)
    assert dash.status_code == 200
    body = dash.json()
    assert body["kpis"]["totalUsers"] >= 6
    assert body["kpis"]["totalDonors"] >= 2
    assert body["kpis"]["totalReceivers"] >= 2
    assert body["kpis"]["totalVolunteers"] >= 1
    assert body["kpis"]["totalFoodDonations"] >= 2
    assert "categoryDistribution" in body["charts"] or "resourceDistributionByCategory" in body["charts"]
    assert len(body["charts"]["donationStatusDistribution"]) == 4


def test_admin_user_search_pagination_suspension_and_audit_logs(admin_client: TestClient):
    admin_headers = _login(admin_client, "admin@reach.org")

    # Pagination check
    page1 = admin_client.get(
        "/admin/users", headers=admin_headers, params={"page": 1, "page_size": 2}
    )
    assert page1.status_code == 200
    p1_data = page1.json()
    assert len(p1_data["items"]) == 2
    assert p1_data["total"] >= 6
    assert p1_data["totalPages"] >= 3

    # Search by email/phone/name + role filter
    search_res = admin_client.get(
        "/admin/users",
        headers=admin_headers,
        params={"search": "98765", "role": "donor"},
    )
    assert search_res.status_code == 200
    assert len(search_res.json()["items"]) == 1
    assert search_res.json()["items"][0]["id"] == "donor-1"

    # Admin cannot modify self
    self_mod = admin_client.patch(
        "/admin/users/admin-1/status",
        headers=admin_headers,
        json={"status": "inactive"},
    )
    assert self_mod.status_code == 400

    # Suspension requires reason
    missing_reason = admin_client.patch(
        "/admin/users/donor-2/status",
        headers=admin_headers,
        json={"status": "suspended"},
    )
    assert missing_reason.status_code == 422

    # Suspend donor-2 with reason
    susp = admin_client.patch(
        "/admin/users/donor-2/status",
        headers=admin_headers,
        json={"status": "suspended", "reason": "Repeated late pickup"},
    )
    assert susp.status_code == 200
    assert susp.json()["accountStatus"] == "suspended"
    assert susp.json()["isActive"] is False

    # Suspended user cannot log in
    blocked_login = admin_client.post(
        "/auth/login",
        json={"email": "bakery@reach.org", "password": "password123"},
    )
    assert blocked_login.status_code == 403
    assert "suspended" in blocked_login.json()["detail"].lower()

    # Restore user
    restore = admin_client.patch(
        "/admin/users/donor-2/status",
        headers=admin_headers,
        json={"status": "active", "reason": "Verified compliance"},
    )
    assert restore.status_code == 200
    assert restore.json()["accountStatus"] == "active"
    assert restore.json()["isActive"] is True

    # User profile & activity history
    detail = admin_client.get("/admin/users/donor-2", headers=admin_headers)
    assert detail.status_code == 200
    assert len(detail.json()["auditHistory"]) >= 2

    # Audit log recorded both actions
    logs_res = admin_client.get("/admin/audit-logs", headers=admin_headers)
    assert logs_res.status_code == 200
    actions = {item["action"] for item in logs_res.json()["items"]}
    assert "USER_SUSPENDED" in actions
    assert "USER_RESTORED" in actions


def test_admin_donor_receiver_donation_and_matching_monitoring(admin_client: TestClient):
    admin_headers = _login(admin_client, "admin@reach.org")

    donors = admin_client.get("/admin/donors", headers=admin_headers)
    assert donors.status_code == 200
    assert donors.json()["total"] >= 2

    donor_detail = admin_client.get("/admin/donors/donor-1", headers=admin_headers)
    assert donor_detail.status_code == 200
    assert donor_detail.json()["stats"]["totalDonations"] >= 3

    receivers = admin_client.get("/admin/receivers", headers=admin_headers)
    assert receivers.status_code == 200
    assert receivers.json()["total"] >= 2

    recv_detail = admin_client.get("/admin/receivers/receiver-1", headers=admin_headers)
    assert recv_detail.status_code == 200
    assert len(recv_detail.json()["requirements"]) >= 1

    # Donations monitoring + filtering
    dons = admin_client.get(
        "/admin/donations",
        headers=admin_headers,
        params={"category": "Food", "status": "Available"},
    )
    assert dons.status_code == 200
    assert len(dons.json()["items"]) >= 2

    don_detail = admin_client.get("/admin/donations/don-101", headers=admin_headers)
    assert don_detail.status_code == 200
    assert don_detail.json()["donation"]["id"] == "don-101"

    # Allocations & RM overview
    allocs = admin_client.get("/admin/allocations", headers=admin_headers)
    assert allocs.status_code == 200
    assert allocs.json()["total"] >= 1

    rm_overview = admin_client.get("/admin/matching/overview", headers=admin_headers)
    assert rm_overview.status_code == 200
    assert "liveRecommendations" in rm_overview.json()
    assert "fairnessMetrics" in rm_overview.json()


def test_admin_volunteer_delivery_assignment_and_vm_integration(admin_client: TestClient):
    admin_headers = _login(admin_client, "admin@reach.org")
    volunteer_headers = _login(admin_client, "volunteer@reach.org")

    # Register a second volunteer so we can test reassignment
    reg_v2 = admin_client.post(
        "/auth/register",
        json={
            "name": "Meera Logistics",
            "email": "volunteer2@reach.org",
            "password": "password123",
            "role": "volunteer",
            "phone": "+91 99111 22334",
        },
    )
    assert reg_v2.status_code == 201
    vol2_id = reg_v2.json()["user"]["id"]

    # Check volunteers endpoint
    vols = admin_client.get("/admin/volunteers", headers=admin_headers)
    assert vols.status_code == 200
    assert vols.json()["total"] >= 2

    # Toggle availability
    avail_res = admin_client.patch(
        f"/admin/volunteers/{vol2_id}/availability",
        headers=admin_headers,
        json={"available": False, "reason": "Vehicle maintenance"},
    )
    assert avail_res.status_code == 200
    assert avail_res.json()["volunteerAvailable"] is False

    # List deliveries (seeded req-201 is Approved and standalone)
    delivs = admin_client.get("/admin/deliveries", headers=admin_headers)
    assert delivs.status_code == 200
    items = delivs.json()["items"]
    req_201_deliv = next(d for d in items if d["requestId"] == "req-201")
    deliv_id = req_201_deliv["id"]

    # Assign volunteer-1
    assign1 = admin_client.patch(
        f"/admin/deliveries/{deliv_id}/assign",
        headers=admin_headers,
        json={"volunteerId": "volunteer-1", "notes": "Morning route"},
    )
    assert assign1.status_code == 200
    assert assign1.json()["assignedVolunteerId"] == "volunteer-1"
    assert assign1.json()["deliveryStatus"] == "Assigned"

    # Reassign to vol2
    assign2 = admin_client.patch(
        f"/admin/deliveries/{deliv_id}/assign",
        headers=admin_headers,
        json={"volunteerId": vol2_id, "notes": "Closer to pickup"},
    )
    assert assign2.status_code == 200
    assert assign2.json()["assignedVolunteerId"] == vol2_id

    # Volunteer notifications received
    vol_notes = admin_client.get("/notifications", headers=volunteer_headers)
    assert vol_notes.status_code == 200
    assert any(n["eventType"] == "VOLUNTEER_TASK_ASSIGNED" for n in vol_notes.json())

    # Update delivery status via admin VM endpoint -> In Transit -> Completed
    st1 = admin_client.patch(
        f"/admin/deliveries/{deliv_id}/status",
        headers=admin_headers,
        json={"deliveryStatus": "In Transit"},
    )
    assert st1.status_code == 200
    assert st1.json()["deliveryStatus"] == "In Transit"
    assert st1.json()["workflowStatus"] == "In Transit"

    st2 = admin_client.patch(
        f"/admin/deliveries/{deliv_id}/status",
        headers=admin_headers,
        json={"deliveryStatus": "Completed"},
    )
    assert st2.status_code == 200
    assert st2.json()["deliveryStatus"] == "Completed"
    assert st2.json()["workflowStatus"] == "Fulfilled"

    # Volunteer detail reflects service history
    v2_detail = admin_client.get(f"/admin/volunteers/{vol2_id}", headers=admin_headers)
    assert v2_detail.status_code == 200
    assert v2_detail.json()["volunteer"]["completedDeliveriesCount"] == 1


def test_admin_reports_csv_export_and_notifications(admin_client: TestClient):
    admin_headers = _login(admin_client, "admin@reach.org")

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    yesterday = (datetime.now(timezone.utc) - timedelta(days=5)).strftime("%Y-%m-%d")

    for period in ("daily", "weekly", "monthly"):
        rep = admin_client.get(
            "/admin/reports",
            headers=admin_headers,
            params={
                "period": period,
                "start_date": yesterday,
                "end_date": today,
                "category": "Food",
            },
        )
        assert rep.status_code == 200
        body = rep.json()
        assert body["filters"]["period"] == period
        assert body["summary"]["totalDonations"] >= 2

    csv_res = admin_client.get(
        "/admin/reports/export",
        headers=admin_headers,
        params={"period": "monthly"},
    )
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "attachment" in csv_res.headers["content-disposition"]
    assert "REACH Admin Report" in csv_res.text

    notif_res = admin_client.get("/admin/notifications", headers=admin_headers)
    assert notif_res.status_code == 200
    assert "notifications" in notif_res.json()
    assert "alerts" in notif_res.json()


def test_safe_schema_migration_preserves_legacy_tables(tmp_path: Path):
    db_file = tmp_path / "legacy.db"
    legacy_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    with legacy_engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE users (
                    id VARCHAR(64) PRIMARY KEY,
                    name VARCHAR(120) NOT NULL,
                    email VARCHAR(255) NOT NULL,
                    hashed_password VARCHAR(255) NOT NULL,
                    role VARCHAR(32) NOT NULL,
                    created_at TIMESTAMP NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                "INSERT INTO users (id, name, email, hashed_password, role, created_at) "
                "VALUES ('u1', 'Legacy User', 'legacy@reach.org', 'hash', 'donor', '2026-01-01 00:00:00')"
            )
        )

    ensure_schema_updates(legacy_engine)
    cols = {c["name"] for c in inspect(legacy_engine).get_columns("users")}
    assert {"is_active", "account_status", "suspension_reason", "volunteer_available"}.issubset(cols)
    with legacy_engine.connect() as conn:
        row = conn.execute(text("SELECT is_active, account_status FROM users WHERE id = 'u1'")).first()
        assert row is not None
        assert bool(row[0]) is True
        assert row[1] == "active"


def test_delivery_cancellation_restores_inventory_and_prevents_double_restore(
    admin_client: TestClient,
):
    admin_headers = _login(admin_client, "admin@reach.org")
    donor_headers = _login(admin_client, "donor@reach.org")
    receiver_headers = _login(admin_client, "receiver@reach.org")

    # don-102 has 35 Clothes pieces remaining; need-102 requires 20 Clothes
    req_res = admin_client.post(
        "/requests",
        headers=receiver_headers,
        json={"donationId": "don-102", "requestedQuantity": 35, "notes": "Full batch"},
    )
    assert req_res.status_code == 201
    req_id = req_res.json()["id"]

    # Approve via matching/request workflow -> allocates 35, donation remaining=0 (Reserved), need-102 Fulfilled (20)
    app_res = admin_client.patch(
        f"/requests/{req_id}/status",
        headers=donor_headers,
        json={"status": "Approved"},
    )
    assert app_res.status_code == 200

    don_before = admin_client.get("/admin/donations/don-102", headers=admin_headers).json()["donation"]
    assert don_before["remainingQuantity"] == 0
    assert don_before["status"] == "Reserved"

    reqs_before = admin_client.get("/receiver/requirements", headers=receiver_headers).json()
    need_102_before = next(r for r in reqs_before if r["id"] == "need-102")
    assert need_102_before["fulfilledQuantity"] == 20
    assert need_102_before["status"] == "Fulfilled"

    deliveries = admin_client.get("/admin/deliveries", headers=admin_headers).json()["items"]
    deliv = next(d for d in deliveries if d["requestId"] == req_id)

    # Move delivery In Transit, then Cancel it
    tr_res = admin_client.patch(
        f"/admin/deliveries/{deliv['id']}/status",
        headers=admin_headers,
        json={"deliveryStatus": "In Transit"},
    )
    assert tr_res.status_code == 200
    assert tr_res.json()["workflowStatus"] == "In Transit"

    cancel_res = admin_client.patch(
        f"/admin/deliveries/{deliv['id']}/status",
        headers=admin_headers,
        json={"deliveryStatus": "Cancelled", "notes": "Vehicle breakdown"},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["deliveryStatus"] == "Cancelled"
    assert cancel_res.json()["workflowStatus"] == "Cancelled"

    # Inventory & donation status restored, requirement restored, request moved out of In Transit -> Rejected
    don_after = admin_client.get("/admin/donations/don-102", headers=admin_headers).json()["donation"]
    assert don_after["remainingQuantity"] == 35
    assert don_after["status"] == "Available"

    reqs_after = admin_client.get("/receiver/requirements", headers=receiver_headers).json()
    need_102_after = next(r for r in reqs_after if r["id"] == "need-102")
    assert need_102_after["fulfilledQuantity"] == 0
    assert need_102_after["status"] == "Open"

    my_reqs = admin_client.get("/requests/my", headers=receiver_headers).json()
    req_row = next(r for r in my_reqs if r["id"] == req_id)
    assert req_row["status"] == "Rejected"
    assert req_row["allocatedQuantity"] is None

    # Repeated cancellation must NOT double-restore inventory or error
    repeat_cancel = admin_client.patch(
        f"/admin/deliveries/{deliv['id']}/status",
        headers=admin_headers,
        json={"deliveryStatus": "Cancelled", "notes": "Duplicate cancel call"},
    )
    assert repeat_cancel.status_code == 200
    don_repeat = admin_client.get("/admin/donations/don-102", headers=admin_headers).json()["donation"]
    assert don_repeat["remainingQuantity"] == 35

    # Cancelled delivery cannot move back to In Transit
    reopen_res = admin_client.patch(
        f"/admin/deliveries/{deliv['id']}/status",
        headers=admin_headers,
        json={"deliveryStatus": "In Transit"},
    )
    assert reopen_res.status_code == 400


def test_no_inventory_restoration_after_delivery_completion(admin_client: TestClient):
    admin_headers = _login(admin_client, "admin@reach.org")
    donor_headers = _login(admin_client, "donor@reach.org")
    receiver_headers = _login(admin_client, "receiver@reach.org")

    # Allocate 20 from don-102 (remaining goes 35 -> 15) against need-102 (20 -> Fulfilled)
    alloc = admin_client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-102",
            "receiverId": "receiver-1",
            "allocatedQuantity": 20,
            "requirementId": "need-102",
        },
    )
    assert alloc.status_code == 201
    alloc_id = alloc.json()["id"]

    # Complete the delivery
    comp = admin_client.patch(
        f"/admin/deliveries/alloc:{alloc_id}/status",
        headers=admin_headers,
        json={"deliveryStatus": "Completed"},
    )
    assert comp.status_code == 200
    assert comp.json()["deliveryStatus"] == "Completed"

    # Attempt to cancel after completion -> rejected with 400, inventory untouched
    bad_cancel = admin_client.patch(
        f"/admin/deliveries/alloc:{alloc_id}/status",
        headers=admin_headers,
        json={"deliveryStatus": "Cancelled"},
    )
    assert bad_cancel.status_code == 400

    don = admin_client.get("/admin/donations/don-102", headers=admin_headers).json()["donation"]
    assert don["remainingQuantity"] == 15

    reqs = admin_client.get("/receiver/requirements", headers=receiver_headers).json()
    need_102 = next(r for r in reqs if r["id"] == "need-102")
    assert need_102["fulfilledQuantity"] == 20
    assert need_102["status"] == "Fulfilled"


def test_admin_donation_status_validation_blocks_exhausted_available_and_conflicts(
    admin_client: TestClient,
):
    admin_headers = _login(admin_client, "admin@reach.org")
    donor_headers = _login(admin_client, "donor@reach.org")

    # Seeded don-104 has remaining_quantity == 0 and status == "Picked Up"
    bad_avail = admin_client.patch(
        "/admin/donations/don-104/status",
        headers=admin_headers,
        json={"status": "Available"},
    )
    assert bad_avail.status_code == 400
    assert "exhausted" in bad_avail.json()["detail"].lower()

    bad_reserved = admin_client.patch(
        "/admin/donations/don-104/status",
        headers=admin_headers,
        json={"status": "Reserved"},
    )
    assert bad_reserved.status_code == 400

    # Create an active allocation on don-102 (remaining > 0) and move it In Transit
    alloc = admin_client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-102",
            "receiverId": "receiver-1",
            "allocatedQuantity": 10,
        },
    )
    assert alloc.status_code == 201
    alloc_id = alloc.json()["id"]

    # Marking don-102 as Picked Up while active allocation exists -> blocked (400)
    bad_picked = admin_client.patch(
        "/admin/donations/don-102/status",
        headers=admin_headers,
        json={"status": "Picked Up"},
    )
    assert bad_picked.status_code == 400

    # Move allocation In Transit -> marking donation Expired is blocked (400)
    admin_client.patch(
        f"/admin/deliveries/alloc:{alloc_id}/status",
        headers=admin_headers,
        json={"deliveryStatus": "In Transit"},
    )
    bad_expired = admin_client.patch(
        "/admin/donations/don-102/status",
        headers=admin_headers,
        json={"status": "Expired"},
    )
    assert bad_expired.status_code == 400

    # Valid workflow: unallocated donation don-105 (remaining=120) -> Reserved -> Available -> Expired
    r1 = admin_client.patch(
        "/admin/donations/don-105/status",
        headers=admin_headers,
        json={"status": "Reserved"},
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "Reserved"

    r2 = admin_client.patch(
        "/admin/donations/don-105/status",
        headers=admin_headers,
        json={"status": "Available"},
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == "Available"

    r3 = admin_client.patch(
        "/admin/donations/don-105/status",
        headers=admin_headers,
        json={"status": "Expired"},
    )
    assert r3.status_code == 200
    assert r3.json()["status"] == "Expired"


def test_pending_unallocated_request_rejection_does_not_alter_inventory(
    admin_client: TestClient,
):
    donor_headers = _login(admin_client, "donor@reach.org")
    receiver_headers = _login(admin_client, "receiver@reach.org")
    admin_headers = _login(admin_client, "admin@reach.org")

    # Submit a Pending request on don-102 (remaining=35), never approved/allocated
    req_res = admin_client.post(
        "/requests",
        headers=receiver_headers,
        json={"donationId": "don-102", "requestedQuantity": 15},
    )
    assert req_res.status_code == 201
    req_id = req_res.json()["id"]

    # Reject while still Pending -> remaining stays 35 (no over-restoration)
    rej = admin_client.patch(
        f"/requests/{req_id}/status",
        headers=donor_headers,
        json={"status": "Rejected"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "Rejected"

    don = admin_client.get("/admin/donations/don-102", headers=admin_headers).json()["donation"]
    assert don["remainingQuantity"] == 35
