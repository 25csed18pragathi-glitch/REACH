"""Idempotent sample data seeder for initial hackathon demo & testing."""

from datetime import datetime, timedelta, timezone
import json

from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.donation import Donation, FoodSafetyDetail
from app.models.request import DonationRequest
from app.models.user import ReceiverPreference, User


def seed_demo_data(db: Session) -> None:
    """Populate initial demo users, donations, and requests if DB is empty."""
    if db.query(User).first() is not None:
        return

    now = datetime.now(timezone.utc)
    demo_password_hash = hash_password("password123")

    donor = User(
        id="donor-1",
        name="Aarav Mehta",
        email="donor@reach.org",
        hashed_password=demo_password_hash,
        role="donor",
        organization="GreenPlate Kitchen",
        phone="+91 98765 43210",
        address="Indiranagar, Bengaluru",
        lat=12.9784,
        lng=77.6408,
    )
    donor_bakery = User(
        id="donor-2",
        name="Maya Krishnan",
        email="bakery@reach.org",
        hashed_password=demo_password_hash,
        role="donor",
        organization="Sunrise Bakery & Cafe",
        phone="+91 98222 33445",
        address="Church Street, MG Road, Bengaluru",
        lat=12.9750,
        lng=77.6042,
    )
    receiver = User(
        id="receiver-1",
        name="Priya Nair",
        email="receiver@reach.org",
        hashed_password=demo_password_hash,
        role="receiver",
        organization="Hope Shelter Foundation",
        phone="+91 98111 22334",
        address="Koramangala 4th Block, Bengaluru",
        lat=12.9352,
        lng=77.6245,
    )
    volunteer = User(
        id="volunteer-1",
        name="Karthik Rao",
        email="volunteer@reach.org",
        hashed_password=demo_password_hash,
        role="volunteer",
        organization="REACH Community Fleet",
        phone="+91 99000 11223",
        address="MG Road, Bengaluru",
        lat=12.9716,
        lng=77.5946,
    )
    admin = User(
        id="admin-1",
        name="REACH Admin",
        email="admin@reach.org",
        hashed_password=demo_password_hash,
        role="admin",
        organization="REACH Operations",
        phone="+91 90000 00001",
        address="Bengaluru HQ",
        lat=12.9716,
        lng=77.5946,
    )

    db.add_all([donor, donor_bakery, receiver, volunteer, admin])
    db.flush()

    receiver_pref = ReceiverPreference(
        id="pref-1",
        user_id=receiver.id,
        required_categories=json.dumps(["Food", "Clothes", "Essentials"]),
        preferred_radius_km=12,
    )
    db.add(receiver_pref)

    don_food = Donation(
        id="don-101",
        donor_id=donor.id,
        title="Fresh Cooked Vegetable Pulao & Dal",
        category="Food",
        quantity=60,
        remaining_quantity=40,
        unit="meals",
        description="Surplus lunch prepared for a corporate event. Packed in food-grade containers and ready for immediate pickup.",
        image_url="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80",
        condition="Freshly Prepared",
        location="100 Feet Road, Indiranagar, Bengaluru",
        lat=12.9784,
        lng=77.6408,
        pickup_deadline=now + timedelta(hours=6),
        status="Available",
        created_at=now,
    )
    don_food.food_safety = FoodSafetyDetail(
        id="fs-101",
        storage_type="Refrigerated",
        prepared_at=now - timedelta(hours=2),
        expires_at=now + timedelta(hours=8),
        allergens="Contains dairy (ghee); nut-free",
        hygiene_confirmed=True,
    )

    don_clothes = Donation(
        id="don-102",
        donor_id=donor.id,
        title="Winter Blankets & Warm Jackets",
        category="Clothes",
        quantity=35,
        remaining_quantity=35,
        unit="pieces",
        description="Clean, freshly laundered fleece blankets and assorted adult jackets packed in sealed cartons.",
        image_url="https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=800&q=80",
        condition="Gently Used & Sanitized",
        location="Ulsoor Lake Road, Bengaluru",
        lat=12.9817,
        lng=77.6285,
        pickup_deadline=now + timedelta(hours=48),
        status="Available",
        created_at=now - timedelta(days=1),
    )

    don_bakery = Donation(
        id="don-103",
        donor_id=donor_bakery.id,
        title="Whole Wheat Bread Loaves & Croissants",
        category="Food",
        quantity=45,
        remaining_quantity=45,
        unit="packs",
        description="End-of-day baked goods wrapped individually. Ideal for breakfast distribution.",
        condition="Freshly Baked",
        location="Church Street, MG Road, Bengaluru",
        lat=12.9750,
        lng=77.6042,
        pickup_deadline=now + timedelta(hours=12),
        status="Available",
        created_at=now,
    )
    don_bakery.food_safety = FoodSafetyDetail(
        id="fs-103",
        storage_type="Ambient",
        prepared_at=now - timedelta(hours=4),
        expires_at=now + timedelta(hours=24),
        allergens="Wheat, gluten, trace dairy",
        hygiene_confirmed=True,
    )

    don_essentials = Donation(
        id="don-104",
        donor_id=donor.id,
        title="Family Hygiene & First-Aid Kits",
        category="Essentials",
        quantity=25,
        remaining_quantity=0,
        unit="kits",
        description="Sealed kits containing soap, toothpaste, sanitary pads, bandages, and antiseptic wipes.",
        condition="Brand New / Sealed",
        location="Domlur Flyover, Bengaluru",
        lat=12.9609,
        lng=77.6387,
        pickup_deadline=now + timedelta(hours=24),
        status="Picked Up",
        created_at=now - timedelta(days=3),
    )

    don_water = Donation(
        id="don-105",
        donor_id=donor_bakery.id,
        title="ORS Packets & Bottled Drinking Water",
        category="Essentials",
        quantity=120,
        remaining_quantity=120,
        unit="bottles",
        description="Unopened 1L drinking water cases with electrolyte packets for community relief camps.",
        condition="Brand New / Sealed",
        location="Jayanagar 4th Block, Bengaluru",
        lat=12.9299,
        lng=77.5824,
        pickup_deadline=now + timedelta(hours=36),
        status="Available",
        created_at=now - timedelta(days=1),
    )

    db.add_all([don_food, don_clothes, don_bakery, don_essentials, don_water])
    db.flush()

    req_1 = DonationRequest(
        id="req-201",
        donation_id=don_food.id,
        receiver_id=receiver.id,
        requested_quantity=20,
        allocated_quantity=20,
        notes="Pickup van arriving at 6:30 PM",
        status="Approved",
        created_at=now,
        updated_at=now,
    )
    req_2 = DonationRequest(
        id="req-202",
        donation_id=don_essentials.id,
        receiver_id=receiver.id,
        requested_quantity=25,
        allocated_quantity=25,
        notes="Distributed to 25 families in South Ward",
        status="Fulfilled",
        created_at=now - timedelta(days=3),
        updated_at=now - timedelta(days=2),
    )

    db.add_all([req_1, req_2])
    db.commit()
