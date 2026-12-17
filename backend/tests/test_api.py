"""Comprehensive integration tests for all REACH FastAPI endpoints."""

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
from app.db.seed import seed_demo_data
from app.db.session import Base, get_db
from main import app


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_reach.db"
    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine
    )
    Base.metadata.create_all(bind=test_engine)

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
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _auth_header(client: TestClient, email: str, password: str = "password123") -> dict[str, str]:
    res = client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_endpoint(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "sqlite"


def test_auth_register_login_me_and_forgot_password(client: TestClient):
    # Register new donor
    reg_res = client.post(
        "/auth/register",
        json={
            "name": "Rohan Kapoor",
            "email": "rohan@example.org",
            "password": "secret123",
            "role": "donor",
            "organization": "Kapoor Foods",
        },
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["token_type"] == "bearer"
    assert reg_data["user"]["email"] == "rohan@example.org"
    assert reg_data["user"]["role"] == "donor"

    # Duplicate email conflict
    dup_res = client.post(
        "/auth/register",
        json={
            "name": "Rohan Duplicate",
            "email": "rohan@example.org",
            "password": "secret123",
            "role": "donor",
        },
    )
    assert dup_res.status_code == 409

    # Admin role blocked from public registration
    admin_reg = client.post(
        "/auth/register",
        json={
            "name": "Bad Admin",
            "email": "badadmin@example.org",
            "password": "secret123",
            "role": "admin",
        },
    )
    assert admin_reg.status_code == 422

    # Invalid password login
    bad_login = client.post(
        "/auth/login",
        json={"email": "rohan@example.org", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Valid login + /auth/me
    headers = _auth_header(client, "rohan@example.org", "secret123")
    me_res = client.get("/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["name"] == "Rohan Kapoor"

    # Unauthenticated /auth/me
    assert client.get("/auth/me").status_code == 401

    # Forgot password
    fp_res = client.post(
        "/auth/forgot-password", json={"email": "rohan@example.org"}
    )
    assert fp_res.status_code == 200
    assert "rohan@example.org" in fp_res.json()["message"]


def test_donor_donation_crud_and_rbac(client: TestClient):
    donor_headers = _auth_header(client, "donor@reach.org")
    other_donor_headers = _auth_header(client, "bakery@reach.org")
    receiver_headers = _auth_header(client, "receiver@reach.org")

    deadline = (datetime.now(timezone.utc) + timedelta(hours=8)).isoformat()

    # Receiver cannot create donation (RBAC 403)
    forbidden = client.post(
        "/donations",
        headers=receiver_headers,
        json={
            "title": "Blocked Donation",
            "category": "Clothes",
            "quantity": 10,
            "unit": "pieces",
            "description": "Should not be allowed for receiver role.",
            "condition": "New",
            "location": "Bengaluru",
            "coordinates": {"lat": 12.97, "lng": 77.59},
            "pickupDeadline": deadline,
        },
    )
    assert forbidden.status_code == 403

    # Food without hygieneConfirmed fails validation (422)
    invalid_food = client.post(
        "/donations",
        headers=donor_headers,
        json={
            "title": "Unconfirmed Food Batch",
            "category": "Food",
            "quantity": 15,
            "unit": "meals",
            "description": "Prepared meals missing hygiene confirmation.",
            "condition": "Fresh",
            "location": "Indiranagar",
            "coordinates": {"lat": 12.9784, "lng": 77.6408},
            "pickupDeadline": deadline,
            "foodSafety": {"storageType": "Ambient", "hygieneConfirmed": False},
        },
    )
    assert invalid_food.status_code == 422

    # Valid food donation creation
    create_res = client.post(
        "/donations",
        headers=donor_headers,
        json={
            "title": "Hot Rice & Sambar Packs",
            "category": "Food",
            "quantity": 30,
            "unit": "meals",
            "description": "Packed cleanly in insulated containers for evening pickup.",
            "condition": "Freshly Prepared",
            "location": "Indiranagar, Bengaluru",
            "coordinates": {"lat": 12.9784, "lng": 77.6408},
            "pickupDeadline": deadline,
            "foodSafety": {
                "storageType": "Refrigerated",
                "allergens": "None",
                "hygieneConfirmed": True,
            },
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    donation_id = created["id"]
    assert created["remainingQuantity"] == 30
    assert created["foodSafety"]["storageType"] == "Refrigerated"

    # GET /donations/my returns donor's items
    my_res = client.get("/donations/my", headers=donor_headers)
    assert my_res.status_code == 200
    assert any(d["id"] == donation_id for d in my_res.json())

    # Another donor cannot edit someone else's donation (403)
    other_edit = client.put(
        f"/donations/{donation_id}",
        headers=other_donor_headers,
        json={"title": "Hijacked Title"},
    )
    assert other_edit.status_code == 403

    # Owner updates quantity & title
    put_res = client.put(
        f"/donations/{donation_id}",
        headers=donor_headers,
        json={"title": "Hot Rice & Sambar Family Packs", "quantity": 40},
    )
    assert put_res.status_code == 200
    assert put_res.json()["remainingQuantity"] == 40

    # Owner updates status
    patch_res = client.patch(
        f"/donations/{donation_id}/status",
        headers=donor_headers,
        json={"status": "Reserved"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "Reserved"

    # Owner deletes donation
    del_res = client.delete(f"/donations/{donation_id}", headers=donor_headers)
    assert del_res.status_code == 204


def test_receiver_profile_nearby_and_request_lifecycle(client: TestClient):
    donor_headers = _auth_header(client, "donor@reach.org")
    receiver_headers = _auth_header(client, "receiver@reach.org")
    volunteer_headers = _auth_header(client, "volunteer@reach.org")
    admin_headers = _auth_header(client, "admin@reach.org")

    # GET receiver profile
    prof_res = client.get("/receiver/profile", headers=receiver_headers)
    assert prof_res.status_code == 200
    profile = prof_res.json()
    assert profile["preferredRadiusKm"] == 12

    # Invalid radius > 50 fails validation
    bad_prof = client.put(
        "/receiver/profile",
        headers=receiver_headers,
        json={**profile, "preferredRadiusKm": 80},
    )
    assert bad_prof.status_code == 422

    # Valid profile update
    upd_prof = client.put(
        "/receiver/profile",
        headers=receiver_headers,
        json={
            **profile,
            "preferredRadiusKm": 20,
            "requiredCategories": ["Food", "Clothes"],
        },
    )
    assert upd_prof.status_code == 200
    assert upd_prof.json()["preferredRadiusKm"] == 20

    # Nearby donations search
    nearby_res = client.get(
        "/donations/nearby",
        headers=receiver_headers,
        params={
            "lat": profile["coordinates"]["lat"],
            "lng": profile["coordinates"]["lng"],
            "radius_km": 20,
            "categories": "Food,Clothes",
        },
    )
    assert nearby_res.status_code == 200
    nearby_list = nearby_res.json()
    assert len(nearby_list) >= 1
    assert all(d["distanceKm"] <= 20 for d in nearby_list)

    # Over-requesting quantity returns 400
    over_req = client.post(
        "/requests",
        headers=receiver_headers,
        json={"donationId": "don-102", "requestedQuantity": 999},
    )
    assert over_req.status_code == 400

    # Valid partial request on don-102 (35 pieces available)
    req_res = client.post(
        "/requests",
        headers=receiver_headers,
        json={
            "donationId": "don-102",
            "requestedQuantity": 15,
            "notes": "Winter shelter intake",
        },
    )
    assert req_res.status_code == 201
    req_id = req_res.json()["id"]
    assert req_res.json()["status"] == "Pending"

    # Receiver sees their request in /requests/my
    my_reqs = client.get("/requests/my", headers=receiver_headers)
    assert my_reqs.status_code == 200
    assert any(r["id"] == req_id for r in my_reqs.json())

    # Donor sees incoming request in /donations/requests
    don_reqs = client.get("/donations/requests", headers=donor_headers)
    assert don_reqs.status_code == 200
    assert any(r["id"] == req_id for r in don_reqs.json())

    # Volunteer cannot approve a Pending request directly (403)
    vol_bad = client.patch(
        f"/requests/{req_id}/status",
        headers=volunteer_headers,
        json={"status": "Approved"},
    )
    assert vol_bad.status_code == 403

    # Donor approves request -> allocatedQuantity=15, don-102 remaining becomes 20
    approve_res = client.patch(
        f"/requests/{req_id}/status",
        headers=donor_headers,
        json={"status": "Approved"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["allocatedQuantity"] == 15

    donor_items = client.get("/donations/my", headers=donor_headers).json()
    don_102 = next(d for d in donor_items if d["id"] == "don-102")
    assert don_102["remainingQuantity"] == 20

    # Volunteer transitions Approved -> In Transit -> Fulfilled
    transit_res = client.patch(
        f"/requests/{req_id}/status",
        headers=volunteer_headers,
        json={"status": "In Transit"},
    )
    assert transit_res.status_code == 200
    assert transit_res.json()["status"] == "In Transit"

    fulfill_res = client.patch(
        f"/requests/{req_id}/status",
        headers=volunteer_headers,
        json={"status": "Fulfilled"},
    )
    assert fulfill_res.status_code == 200
    assert fulfill_res.json()["status"] == "Fulfilled"

    # Admin can list all donations and requests
    assert client.get("/donations/my", headers=admin_headers).status_code == 200
    assert (
        client.get("/donations/requests", headers=admin_headers).status_code == 200
    )
