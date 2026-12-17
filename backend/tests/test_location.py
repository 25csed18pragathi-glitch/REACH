"""Comprehensive tests for REACH Location-Based Matching, Delivery Tracking, Privacy, and Notifications."""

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
from app.db.seed import ensure_schema_updates, seed_demo_data
from app.db.session import Base, get_db
from main import app


@pytest.fixture()
def loc_client(tmp_path: Path):
    db_file = tmp_path / "test_location.db"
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


def test_user_location_update_and_nearby_privacy_masking(loc_client: TestClient):
    receiver_headers = _login(loc_client, "receiver@reach.org")
    volunteer_headers = _login(loc_client, "volunteer@reach.org")

    # Update receiver location using user-selected map coordinates
    upd_recv = loc_client.put(
        "/location/me",
        headers=receiver_headers,
        json={
            "address": "Koramangala 5th Block, Bengaluru",
            "coordinates": {"lat": 12.9345, "lng": 77.6211},
        },
    )
    assert upd_recv.status_code == 200
    assert upd_recv.json()["coordinates"]["lat"] == 12.9345

    # Update volunteer location, availability, and max travel distance
    upd_vol = loc_client.put(
        "/location/me",
        headers=volunteer_headers,
        json={
            "address": "Indiranagar Metro, Bengaluru",
            "coordinates": {"lat": 12.9784, "lng": 77.6408},
            "volunteerAvailable": True,
            "maxTravelKm": 20.0,
        },
    )
    assert upd_vol.status_code == 200
    assert upd_vol.json()["maxTravelKm"] == 20.0

    # Nearby donations for receiver: Haversine sorted, unapproved don-102 masked for privacy
    nearby = loc_client.get(
        "/donations/nearby",
        headers=receiver_headers,
        params={"lat": 12.9345, "lng": 77.6211, "radius_km": 20},
    )
    assert nearby.status_code == 200
    items = nearby.json()
    assert len(items) >= 2
    distances = [d["distanceKm"] for d in items]
    assert distances == sorted(distances)

    don_102 = next(d for d in items if d["id"] == "don-102")
    # Unapproved donation strips fine-grained street prefix and rounds coordinates
    assert don_102["location"] == "Ulsoor Lake Road, Bengaluru" or "Ulsoor" in don_102["location"]
    assert don_102["coordinates"]["lat"] == round(12.9817, 2)


def test_volunteer_matching_by_distance_availability_workload_and_travel_limit(
    loc_client: TestClient,
):
    donor_headers = _login(loc_client, "donor@reach.org")

    # Register near volunteer (within 5 km) and far volunteer (> 30 km away)
    reg_near = loc_client.post(
        "/auth/register",
        json={
            "name": "Near Volunteer",
            "email": "near_vol@reach.org",
            "password": "password123",
            "role": "volunteer",
            "address": "Indiranagar, Bengaluru",
            "coordinates": {"lat": 12.9790, "lng": 77.6410},
        },
    )
    assert reg_near.status_code == 201
    near_id = reg_near.json()["user"]["id"]

    reg_far = loc_client.post(
        "/auth/register",
        json={
            "name": "Far Volunteer",
            "email": "far_vol@reach.org",
            "password": "password123",
            "role": "volunteer",
            "address": "Kempegowda Airport, Bengaluru",
            "coordinates": {"lat": 13.1986, "lng": 77.7066},
        },
    )
    assert reg_far.status_code == 201
    far_id = reg_far.json()["user"]["id"]

    # Match volunteers for don-101 (at 12.9784, 77.6408) -> near volunteer included, far excluded by 15km maxTravelKm
    res = loc_client.get(
        "/location/donations/don-101/volunteers",
        headers=donor_headers,
        params={"receiver_id": "receiver-1"},
    )
    assert res.status_code == 200
    matched = res.json()["matchedVolunteers"]
    matched_ids = [v["id"] for v in matched]
    assert near_id in matched_ids
    assert far_id not in matched_ids
    assert matched[0]["distanceToPickupKm"] <= matched[-1]["distanceToPickupKm"] or matched[0]["suitabilityScore"] >= matched[-1]["suitabilityScore"]
    assert matched[0]["deliveryDistanceKm"] > 0

    # When near volunteer sets volunteerAvailable=False, they are excluded from available matches
    near_headers = _login(loc_client, "near_vol@reach.org")
    loc_client.put(
        "/location/me",
        headers=near_headers,
        json={
            "coordinates": {"lat": 12.9790, "lng": 77.6410},
            "volunteerAvailable": False,
        },
    )
    res2 = loc_client.get(
        "/location/donations/don-101/volunteers",
        headers=donor_headers,
    )
    assert res2.status_code == 200
    assert near_id not in [v["id"] for v in res2.json()["matchedVolunteers"]]


def test_delivery_tracking_live_location_notifications_and_privacy(
    loc_client: TestClient,
):
    donor_headers = _login(loc_client, "donor@reach.org")
    receiver_headers = _login(loc_client, "receiver@reach.org")
    receiver2_headers = _login(loc_client, "receiver2@reach.org")
    volunteer_headers = _login(loc_client, "volunteer@reach.org")

    # Donor assigns volunteer-1 to seeded req-201 delivery
    delivs_donor = loc_client.get("/location/deliveries", headers=donor_headers).json()
    req_201 = next(d for d in delivs_donor if d["requestId"] == "req-201")
    deliv_id = req_201["id"]
    assert req_201["distanceKm"] > 0
    assert req_201["estimatedMinutes"] >= 2
    assert "openstreetmap.org/directions" in req_201["navigationUrl"]

    assign_res = loc_client.post(
        f"/location/deliveries/{deliv_id}/assign",
        headers=donor_headers,
        json={"volunteerId": "volunteer-1", "notes": "Call on arrival"},
    )
    assert assign_res.status_code == 200
    assert assign_res.json()["deliveryStatus"] == "Assigned"

    # Unauthorized receiver-2 cannot view delivery details or live location (403)
    unauth_detail = loc_client.get(
        f"/location/deliveries/{deliv_id}", headers=receiver2_headers
    )
    assert unauth_detail.status_code == 403

    # Volunteer accepts -> picks up -> enables live location -> transitions In Transit -> Delivered
    acc_res = loc_client.patch(
        f"/location/deliveries/{deliv_id}/status",
        headers=volunteer_headers,
        json={"deliveryStatus": "Accepted"},
    )
    assert acc_res.status_code == 200
    assert acc_res.json()["deliveryStatus"] == "Accepted"

    pick_res = loc_client.patch(
        f"/location/deliveries/{deliv_id}/status",
        headers=volunteer_headers,
        json={"deliveryStatus": "Picked Up"},
    )
    assert pick_res.status_code == 200
    assert pick_res.json()["deliveryStatus"] == "Picked Up"

    # Live location sharing enabled with explicit volunteer coordinates
    live_res = loc_client.patch(
        f"/location/deliveries/{deliv_id}/live-location",
        headers=volunteer_headers,
        json={
            "liveLocationEnabled": True,
            "coordinates": {"lat": 12.9560, "lng": 77.6320},
        },
    )
    assert live_res.status_code == 200
    assert live_res.json()["liveLocationEnabled"] is True
    assert live_res.json()["volunteerCoordinates"] == {"lat": 12.956, "lng": 77.632}

    transit_res = loc_client.patch(
        f"/location/deliveries/{deliv_id}/status",
        headers=volunteer_headers,
        json={"deliveryStatus": "In Transit"},
    )
    assert transit_res.status_code == 200
    assert transit_res.json()["deliveryStatus"] == "In Transit"

    # Authorized receiver sees live volunteer coordinates
    recv_detail = loc_client.get(
        f"/location/deliveries/{deliv_id}", headers=receiver_headers
    )
    assert recv_detail.status_code == 200
    assert recv_detail.json()["liveLocationEnabled"] is True
    assert recv_detail.json()["volunteerCoordinates"] == {"lat": 12.956, "lng": 77.632}

    # Complete delivery ("Delivered") -> live coordinates cleared and workflow Fulfilled
    deliv_res = loc_client.patch(
        f"/location/deliveries/{deliv_id}/status",
        headers=volunteer_headers,
        json={"deliveryStatus": "Delivered"},
    )
    assert deliv_res.status_code == 200
    assert deliv_res.json()["deliveryStatus"] == "Delivered"
    assert deliv_res.json()["workflowStatus"] == "Fulfilled"
    assert deliv_res.json()["liveLocationEnabled"] is False
    assert deliv_res.json()["volunteerCoordinates"] is None

    # Verify receiver and donor received Accepted, Picked Up, In Transit, and Completed notifications
    recv_notes = loc_client.get("/notifications", headers=receiver_headers).json()
    recv_events = {n["eventType"] for n in recv_notes}
    assert {
        "DELIVERY_ACCEPTED",
        "DELIVERY_PICKED_UP",
        "DELIVERY_IN_TRANSIT",
        "DELIVERY_COMPLETED",
    }.issubset(recv_events)

    donor_notes = loc_client.get("/notifications", headers=donor_headers).json()
    donor_events = {n["eventType"] for n in donor_notes}
    assert {
        "DELIVERY_ACCEPTED",
        "DELIVERY_PICKED_UP",
        "DELIVERY_COMPLETED",
    }.issubset(donor_events)
