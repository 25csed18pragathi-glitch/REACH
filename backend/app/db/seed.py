"""Idempotent sample data seeder for initial hackathon demo & testing."""

from datetime import datetime, timedelta, timezone
import json

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.donation import Donation, FoodSafetyDetail
from app.models.matching import ReceiverRequirement, ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import ReceiverPreference, User


def _missing_column_statements(
    inspector, table_name: str, column_defs: dict[str, str]
) -> list[str]:
    if table_name not in inspector.get_table_names():
        return []
    existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
    return [
        f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl}"
        for col_name, col_ddl in column_defs.items()
        if col_name not in existing_cols
    ]


def ensure_schema_updates(engine: Engine) -> None:
    """Safely add RM and Admin/VM columns to pre-existing SQLite/PostgreSQL tables if missing."""
    inspector = inspect(engine)
    statements: list[str] = []
    statements.extend(
        _missing_column_statements(
            inspector,
            "receiver_preferences",
            {
                "urgency_level": "VARCHAR(24) NOT NULL DEFAULT 'Medium'",
                "beneficiaries_count": "INTEGER NOT NULL DEFAULT 25",
                "collection_ready": "BOOLEAN NOT NULL DEFAULT TRUE",
            },
        )
    )
    statements.extend(
        _missing_column_statements(
            inspector,
            "users",
            {
                "is_active": "BOOLEAN NOT NULL DEFAULT TRUE",
                "account_status": "VARCHAR(24) NOT NULL DEFAULT 'active'",
                "suspension_reason": "TEXT",
                "suspended_at": "TIMESTAMP",
                "volunteer_available": "BOOLEAN NOT NULL DEFAULT TRUE",
                "max_travel_km": "FLOAT NOT NULL DEFAULT 15.0",
                "location_updated_at": "TIMESTAMP",
            },
        )
    )
    statements.extend(
        _missing_column_statements(
            inspector,
            "donation_requests",
            {
                "assigned_volunteer_id": "VARCHAR(64)",
                "delivery_status": "VARCHAR(32)",
                "delivery_notes": "TEXT",
                "live_location_enabled": "BOOLEAN NOT NULL DEFAULT FALSE",
                "volunteer_lat": "FLOAT",
                "volunteer_lng": "FLOAT",
                "volunteer_location_updated_at": "TIMESTAMP",
            },
        )
    )
    statements.extend(
        _missing_column_statements(
            inspector,
            "resource_allocations",
            {
                "assigned_volunteer_id": "VARCHAR(64)",
                "delivery_status": "VARCHAR(32)",
                "delivery_notes": "TEXT",
                "live_location_enabled": "BOOLEAN NOT NULL DEFAULT FALSE",
                "volunteer_lat": "FLOAT",
                "volunteer_lng": "FLOAT",
                "volunteer_location_updated_at": "TIMESTAMP",
            },
        )
    )
    if statements:
        with engine.begin() as conn:
            for sql in statements:
                conn.execute(text(sql))


def seed_demo_data(db: Session) -> None:
    """Populate initial demo users, donations, requests, and RM records idempotently."""
    now = datetime.now(timezone.utc)
    demo_password_hash = hash_password("password123")

    if db.query(User).first() is None:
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
        receiver_two = User(
            id="receiver-2",
            name="Ananya Rao",
            email="receiver2@reach.org",
            hashed_password=demo_password_hash,
            role="receiver",
            organization="Asha Community Kitchen",
            phone="+91 98450 66778",
            address="Domlur 2nd Stage, Bengaluru",
            lat=12.9615,
            lng=77.6380,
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

        db.add_all([donor, donor_bakery, receiver, receiver_two, volunteer, admin])
        db.flush()

        receiver_pref = ReceiverPreference(
            id="pref-1",
            user_id=receiver.id,
            required_categories=json.dumps(["Food", "Clothes", "Essentials"]),
            preferred_radius_km=12,
            urgency_level="High",
            beneficiaries_count=45,
            collection_ready=True,
        )
        receiver_pref_two = ReceiverPreference(
            id="pref-2",
            user_id=receiver_two.id,
            required_categories=json.dumps(["Food", "Essentials"]),
            preferred_radius_km=15,
            urgency_level="Critical",
            beneficiaries_count=80,
            collection_ready=True,
        )
        db.add_all([receiver_pref, receiver_pref_two])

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
            pickup_deadline=now + timedelta(hours=18),
            status="Available",
            created_at=now,
        )
        don_food.food_safety = FoodSafetyDetail(
            id="fs-101",
            storage_type="Refrigerated",
            prepared_at=now - timedelta(hours=2),
            expires_at=now + timedelta(hours=20),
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
            pickup_deadline=now + timedelta(hours=24),
            status="Available",
            created_at=now,
        )
        don_bakery.food_safety = FoodSafetyDetail(
            id="fs-103",
            storage_type="Ambient",
            prepared_at=now - timedelta(hours=4),
            expires_at=now + timedelta(hours=28),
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
        db.flush()

    # Ensure RM demo records exist even when upgrading a pre-existing database
    if db.query(User).filter(User.id == "receiver-2").first() is None:
        receiver_two = User(
            id="receiver-2",
            name="Ananya Rao",
            email="receiver2@reach.org",
            hashed_password=demo_password_hash,
            role="receiver",
            organization="Asha Community Kitchen",
            phone="+91 98450 66778",
            address="Domlur 2nd Stage, Bengaluru",
            lat=12.9615,
            lng=77.6380,
        )
        db.add(receiver_two)
        db.flush()
        db.add(
            ReceiverPreference(
                id="pref-2",
                user_id=receiver_two.id,
                required_categories=json.dumps(["Food", "Essentials"]),
                preferred_radius_km=15,
                urgency_level="Critical",
                beneficiaries_count=80,
                collection_ready=True,
            )
        )

    if db.query(ReceiverRequirement).first() is None:
        has_r1 = db.query(User).filter(User.id == "receiver-1").first() is not None
        has_r2 = db.query(User).filter(User.id == "receiver-2").first() is not None
        reqs_to_add = []
        if has_r1:
            reqs_to_add.extend(
                [
                    ReceiverRequirement(
                        id="need-101",
                        receiver_id="receiver-1",
                        category="Food",
                        required_quantity=30,
                        fulfilled_quantity=0,
                        urgency="High",
                        beneficiaries_count=45,
                        collection_ready=True,
                        notes="Evening meal support for shelter residents",
                        status="Open",
                        created_at=now - timedelta(hours=3),
                    ),
                    ReceiverRequirement(
                        id="need-102",
                        receiver_id="receiver-1",
                        category="Clothes",
                        required_quantity=20,
                        fulfilled_quantity=0,
                        urgency="Medium",
                        beneficiaries_count=20,
                        collection_ready=True,
                        notes="Warm jackets for night outreach",
                        status="Open",
                        created_at=now - timedelta(hours=2),
                    ),
                ]
            )
        if has_r2:
            reqs_to_add.append(
                ReceiverRequirement(
                    id="need-103",
                    receiver_id="receiver-2",
                    category="Food",
                    required_quantity=35,
                    fulfilled_quantity=0,
                    urgency="Critical",
                    beneficiaries_count=80,
                    collection_ready=True,
                    notes="Urgent community kitchen dinner supply",
                    status="Open",
                    created_at=now - timedelta(hours=5),
                )
            )
        if reqs_to_add:
            db.add_all(reqs_to_add)

    if db.query(ResourceAllocation).first() is None:
        don_104 = db.query(Donation).filter(Donation.id == "don-104").first()
        r1 = db.query(User).filter(User.id == "receiver-1").first()
        d1 = db.query(User).filter(User.id == "donor-1").first()
        if don_104 and r1 and d1:
            db.add(
                ResourceAllocation(
                    id="alloc-101",
                    donation_id=don_104.id,
                    receiver_id=r1.id,
                    request_id="req-202",
                    allocated_by_id=d1.id,
                    requested_quantity=25,
                    allocated_quantity=25,
                    distance_km=3.2,
                    match_score=86.5,
                    match_reasons=json.dumps([
                        "High priority urgency match",
                        "Covers 100% of requested quantity",
                        "3.2 km away within 12 km radius",
                    ]),
                    status="Completed",
                    notes="Completed community hygiene kit distribution",
                    created_at=now - timedelta(days=3),
                    updated_at=now - timedelta(days=2),
                )
            )

    db.commit()
