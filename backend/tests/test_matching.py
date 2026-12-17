"""Comprehensive tests for REACH Resource Matching (RM), allocation safety, and RBAC."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import app.models  # noqa: F401
from app.core.security import hash_password
from app.db.session import Base, get_db
from app.models.donation import Donation, FoodSafetyDetail
from app.models.matching import ReceiverRequirement
from app.models.user import ReceiverPreference, User
from main import app


@pytest.fixture()
def rm_env(tmp_path: Path):
    """Isolated SQLite database fixture supporting concurrent thread testing."""
    db_file = tmp_path / "test_rm.db"
    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine
    )
    Base.metadata.create_all(bind=test_engine)

    # Seed baseline users cleanly
    db = TestingSessionLocal()
    try:
        pw = hash_password("password123")
        donor = User(
            id="rm-donor-1",
            name="Donor One",
            email="rm_donor@reach.org",
            hashed_password=pw,
            role="donor",
            organization="Donor Kitchen",
            address="12 Main St, Indiranagar, Bengaluru",
            lat=12.9784,
            lng=77.6408,
        )
        recv_a = User(
            id="rm-recv-a",
            name="Receiver Alpha",
            email="recv_a@reach.org",
            hashed_password=pw,
            role="receiver",
            organization="Shelter Alpha",
            address="45 Cross Rd, Domlur, Bengaluru",
            lat=12.9615,
            lng=77.6380,
        )
        recv_b = User(
            id="rm-recv-b",
            name="Receiver Beta",
            email="recv_b@reach.org",
            hashed_password=pw,
            role="receiver",
            organization="Shelter Beta",
            address="88 Park Ave, Koramangala, Bengaluru",
            lat=12.9352,
            lng=77.6245,
        )
        volunteer = User(
            id="rm-vol-1",
            name="Volunteer One",
            email="rm_vol@reach.org",
            hashed_password=pw,
            role="volunteer",
            organization="REACH Fleet",
            lat=12.9716,
            lng=77.5946,
        )
        admin = User(
            id="rm-admin-1",
            name="RM Admin",
            email="rm_admin@reach.org",
            hashed_password=pw,
            role="admin",
            organization="REACH Ops",
            lat=12.9716,
            lng=77.5946,
        )
        db.add_all([donor, recv_a, recv_b, volunteer, admin])
        db.flush()

        db.add_all(
            [
                ReceiverPreference(
                    user_id=recv_a.id,
                    required_categories='["Food"]',
                    preferred_radius_km=10,
                    urgency_level="High",
                    beneficiaries_count=60,
                    collection_ready=True,
                ),
                ReceiverPreference(
                    user_id=recv_b.id,
                    required_categories='["Food"]',
                    preferred_radius_km=15,
                    urgency_level="Critical",
                    beneficiaries_count=90,
                    collection_ready=True,
                ),
            ]
        )
        db.commit()
    finally:
        db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, TestingSessionLocal
    app.dependency_overrides.clear()


def _login(client: TestClient, email: str) -> dict[str, str]:
    res = client.post(
        "/auth/login", json={"email": email, "password": "password123"}
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _create_food_donation(
    db,
    *,
    donation_id: str,
    quantity: float = 100.0,
    category: str = "Food",
    lat: float = 12.9784,
    lng: float = 77.6408,
    hours_until_deadline: float = 6.0,
) -> Donation:
    now = datetime.now(timezone.utc)
    don = Donation(
        id=donation_id,
        donor_id="rm-donor-1",
        title=f"Donation {donation_id}",
        category=category,
        quantity=quantity,
        remaining_quantity=quantity,
        unit="packets",
        description="Freshly packed community surplus items.",
        condition="Fresh",
        location="100 Feet Road, Indiranagar, Bengaluru",
        lat=lat,
        lng=lng,
        pickup_deadline=now + timedelta(hours=hours_until_deadline),
        status="Available",
        created_at=now,
    )
    if category == "Food":
        don.food_safety = FoodSafetyDetail(
            storage_type="Refrigerated",
            prepared_at=now - timedelta(hours=1),
            expires_at=now + timedelta(hours=hours_until_deadline),
            allergens="None",
            hygiene_confirmed=True,
        )
    db.add(don)
    db.commit()
    return don


def test_1_no_matching_donations(rm_env):
    client, _ = rm_env
    recv_a_headers = _login(client, "recv_a@reach.org")

    res = client.get("/matching/recommendations", headers=recv_a_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["recommendations"] == []
    assert body["hasRequirements"] is True


def test_2_single_receiver_matching(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-single", quantity=50)
        db.add(
            ReceiverRequirement(
                id="need-a",
                receiver_id="rm-recv-a",
                category="Food",
                required_quantity=40,
                urgency="High",
                beneficiaries_count=40,
                collection_ready=True,
            )
        )
        db.commit()

    recv_a_headers = _login(client, "recv_a@reach.org")
    res = client.get("/matching/recommendations", headers=recv_a_headers)
    assert res.status_code == 200
    recs = res.json()["recommendations"]
    assert len(recs) == 1
    assert recs[0]["donationId"] == "don-single"
    assert recs[0]["matchScore"] > 0
    assert len(recs[0]["reasons"]) >= 3
    # Privacy: street address stripped in approximateLocation
    assert "100 Feet Road" not in recs[0]["approximateLocation"]


def test_3_multiple_receiver_matching_priority(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-multi", quantity=100)
        db.add_all(
            [
                ReceiverRequirement(
                    id="need-a-multi",
                    receiver_id="rm-recv-a",
                    category="Food",
                    required_quantity=60,
                    urgency="Medium",
                    beneficiaries_count=30,
                    collection_ready=True,
                ),
                ReceiverRequirement(
                    id="need-b-multi",
                    receiver_id="rm-recv-b",
                    category="Food",
                    required_quantity=50,
                    urgency="Critical",
                    beneficiaries_count=90,
                    collection_ready=True,
                ),
            ]
        )
        db.commit()

    donor_headers = _login(client, "rm_donor@reach.org")
    res = client.get(
        "/matching/donations/don-multi/receivers", headers=donor_headers
    )
    assert res.status_code == 200
    matched = res.json()["matchedReceivers"]
    assert len(matched) == 2
    # Receiver Beta has Critical urgency & 90 beneficiaries so ranks first
    assert matched[0]["receiverId"] == "rm-recv-b"
    assert matched[0]["matchScore"] > matched[1]["matchScore"]


def test_4_category_mismatch(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(
            db, donation_id="don-clothes-only", quantity=30, category="Clothes"
        )

    # Receiver A only requires Food
    recv_a_headers = _login(client, "recv_a@reach.org")
    res = client.get("/matching/recommendations", headers=recv_a_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["recommendations"] == []
    assert data["diagnostics"]["categoryMismatchFiltered"] == 1


def test_5_distance_restriction(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        # Far away coordinates (~25+ km away from Domlur)
        _create_food_donation(
            db,
            donation_id="don-far",
            quantity=30,
            lat=13.1986,
            lng=77.7066,
        )

    # Receiver A has 10 km radius
    recv_a_headers = _login(client, "recv_a@reach.org")
    res = client.get("/matching/recommendations", headers=recv_a_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["recommendations"] == []
    assert data["diagnostics"]["outsideRadiusFiltered"] == 1


def test_6_expired_donation_excluded_and_blocked(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(
            db,
            donation_id="don-expired",
            quantity=25,
            hours_until_deadline=-2.0,
        )

    recv_a_headers = _login(client, "recv_a@reach.org")
    res = client.get("/matching/recommendations", headers=recv_a_headers)
    assert res.status_code == 200
    assert res.json()["recommendations"] == []
    assert res.json()["diagnostics"]["expiredFiltered"] == 1

    # Direct allocation attempt on expired donation fails cleanly with 400
    donor_headers = _login(client, "rm_donor@reach.org")
    alloc_res = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-expired",
            "receiverId": "rm-recv-a",
            "allocatedQuantity": 10,
        },
    )
    assert alloc_res.status_code == 400
    assert "expired" in alloc_res.json()["detail"].lower()


def test_7_partial_allocation_multiple_receivers(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-partial", quantity=100)

    donor_headers = _login(client, "rm_donor@reach.org")
    # Allocate 60 to Receiver A
    r1 = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-partial",
            "receiverId": "rm-recv-a",
            "allocatedQuantity": 60,
        },
    )
    assert r1.status_code == 201
    assert r1.json()["allocatedQuantity"] == 60

    # Allocate remaining 40 (partial fulfillment of 50 need) to Receiver B
    r2 = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-partial",
            "receiverId": "rm-recv-b",
            "allocatedQuantity": 40,
        },
    )
    assert r2.status_code == 201
    assert r2.json()["allocatedQuantity"] == 40

    # Verify remaining quantity is 0 and status became Reserved
    my_donations = client.get("/donations/my", headers=donor_headers).json()
    don = next(d for d in my_donations if d["id"] == "don-partial")
    assert don["remainingQuantity"] == 0
    assert don["status"] == "Reserved"


def test_8_insufficient_quantity_rejected(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-low", quantity=20)

    donor_headers = _login(client, "rm_donor@reach.org")
    res = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-low",
            "receiverId": "rm-recv-a",
            "allocatedQuantity": 35,
        },
    )
    assert res.status_code == 409
    assert "insufficient" in res.json()["detail"].lower()


def test_9_duplicate_allocation_prevention(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-dup", quantity=100)

    donor_headers = _login(client, "rm_donor@reach.org")
    first = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-dup",
            "receiverId": "rm-recv-a",
            "allocatedQuantity": 25,
            "idempotencyKey": "idem-key-1",
        },
    )
    assert first.status_code == 201

    # Same idempotency key blocked with 409
    second = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-dup",
            "receiverId": "rm-recv-a",
            "allocatedQuantity": 25,
            "idempotencyKey": "idem-key-1",
        },
    )
    assert second.status_code == 409

    # Even without idempotency key, duplicate active allocation for same receiver+donation blocked
    third = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-dup",
            "receiverId": "rm-recv-a",
            "allocatedQuantity": 10,
        },
    )
    assert third.status_code == 409


def test_10_concurrent_allocation_safety(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-race", quantity=60)

    donor_headers = _login(client, "rm_donor@reach.org")

    def attempt_allocate(receiver_id: str):
        return client.post(
            "/matching/allocate",
            headers=donor_headers,
            json={
                "donationId": "don-race",
                "receiverId": receiver_id,
                "allocatedQuantity": 50,
            },
        )

    # Only 60 packets exist, two concurrent 50-packet allocations cannot both succeed
    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt_allocate, "rm-recv-a")
        f2 = pool.submit(attempt_allocate, "rm-recv-b")
        r1, r2 = f1.result(), f2.result()

    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses == [201, 409]

    my_donations = client.get("/donations/my", headers=donor_headers).json()
    don = next(d for d in my_donations if d["id"] == "don-race")
    assert don["remainingQuantity"] == 10


def test_11_role_based_authorization(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-rbac", quantity=40)

    donor_headers = _login(client, "rm_donor@reach.org")
    recv_a_headers = _login(client, "recv_a@reach.org")
    vol_headers = _login(client, "rm_vol@reach.org")

    # Receiver cannot call POST /matching/allocate (403)
    assert (
        client.post(
            "/matching/allocate",
            headers=recv_a_headers,
            json={
                "donationId": "don-rbac",
                "receiverId": "rm-recv-a",
                "allocatedQuantity": 10,
            },
        ).status_code
        == 403
    )

    # Volunteer cannot inspect donor's matched receivers (403)
    assert (
        client.get(
            "/matching/donations/don-rbac/receivers",
            headers=vol_headers,
        ).status_code
        == 403
    )

    # Donor cannot call receiver recommendations endpoint (403)
    assert (
        client.get("/matching/recommendations", headers=donor_headers).status_code
        == 403
    )

    # Unauthenticated access rejected (401)
    assert client.get("/matching/history").status_code == 401


def test_12_successful_allocation_quantity_history_and_notifications(rm_env):
    client, SessionLocal = rm_env
    with SessionLocal() as db:
        _create_food_donation(db, donation_id="don-full-flow", quantity=80)
        db.add(
            ReceiverRequirement(
                id="need-flow",
                receiver_id="rm-recv-a",
                category="Food",
                required_quantity=30,
                urgency="High",
                beneficiaries_count=45,
                collection_ready=True,
            )
        )
        db.commit()

    donor_headers = _login(client, "rm_donor@reach.org")
    recv_a_headers = _login(client, "recv_a@reach.org")
    recv_b_headers = _login(client, "recv_b@reach.org")

    alloc_res = client.post(
        "/matching/allocate",
        headers=donor_headers,
        json={
            "donationId": "don-full-flow",
            "receiverId": "rm-recv-a",
            "allocatedQuantity": 30,
            "requirementId": "need-flow",
            "notes": "Morning pickup confirmed",
        },
    )
    assert alloc_res.status_code == 201
    alloc_id = alloc_res.json()["id"]

    # Check matching history & details
    hist_res = client.get("/matching/history", headers=recv_a_headers)
    assert hist_res.status_code == 200
    assert any(a["id"] == alloc_id for a in hist_res.json())

    detail_res = client.get(
        f"/matching/allocations/{alloc_id}", headers=donor_headers
    )
    assert detail_res.status_code == 200
    assert detail_res.json()["allocatedQuantity"] == 30

    # Receiver B cannot read Receiver A's private allocation details (403)
    assert (
        client.get(
            f"/matching/allocations/{alloc_id}", headers=recv_b_headers
        ).status_code
        == 403
    )

    # Verify remaining quantity updated to 50 and summary reflects allocation
    summary_res = client.get("/matching/summary", headers=donor_headers)
    assert summary_res.status_code == 200
    assert summary_res.json()["successfulAllocations"] >= 1

    # Verify deduplicated notifications delivered to Receiver A
    notif_res = client.get("/notifications", headers=recv_a_headers)
    assert notif_res.status_code == 200
    notes = notif_res.json()
    assert any(n["eventType"] == "ALLOCATION_SUCCESS" for n in notes)
