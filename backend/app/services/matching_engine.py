"""Transparent, weighted Resource Matching (RM) scoring & eligibility engine."""

from dataclasses import dataclass
from datetime import datetime, timezone

from app.models.donation import Donation
from app.models.matching import ReceiverRequirement
from app.models.user import ReceiverPreference, User
from app.services.geo import haversine_distance_km


@dataclass(frozen=True)
class MatchingWeights:
    """Configurable weights summing to 100 points for transparent match scoring."""

    urgency: float = 25.0
    beneficiaries: float = 20.0
    shortage_and_coverage: float = 20.0
    expiry_priority: float = 15.0
    distance_and_readiness: float = 12.0
    request_wait_fairness: float = 8.0


DEFAULT_WEIGHTS = MatchingWeights()

URGENCY_MULTIPLIER: dict[str, float] = {
    "Critical": 1.0,
    "High": 0.8,
    "Medium": 0.55,
    "Low": 0.25,
}


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_effective_expiry(donation: Donation) -> datetime:
    """Return the earliest hard deadline between pickup_deadline and food expiry."""
    pickup = ensure_utc(donation.pickup_deadline)
    if donation.food_safety and donation.food_safety.expires_at:
        food_exp = ensure_utc(donation.food_safety.expires_at)
        return min(pickup, food_exp)
    return pickup


def evaluate_eligibility(
    donation: Donation,
    receiver_lat: float,
    receiver_lng: float,
    radius_km: float,
    allowed_categories: set[str],
    collection_ready: bool = True,
    now: datetime | None = None,
) -> tuple[bool, str | None, float]:
    """Check all hard RM eligibility criteria and compute Haversine distance."""
    current_time = now or datetime.now(timezone.utc)
    distance = haversine_distance_km(
        receiver_lat, receiver_lng, donation.lat, donation.lng
    )

    if donation.status != "Available":
        return False, "unavailable_status", distance
    if donation.remaining_quantity <= 0:
        return False, "zero_quantity", distance
    if allowed_categories and donation.category not in allowed_categories:
        return False, "category_mismatch", distance

    effective_expiry = get_effective_expiry(donation)
    if effective_expiry <= current_time:
        return False, "expired", distance

    if distance > radius_km:
        return False, "outside_radius", distance

    hours_left = (effective_expiry - current_time).total_seconds() / 3600.0
    if not collection_ready and hours_left < 2.0:
        return False, "collection_unfeasible", distance

    return True, None, distance


def compute_match_score(
    donation: Donation,
    distance_km: float,
    radius_km: float,
    required_quantity: float,
    urgency: str,
    beneficiaries_count: int,
    collection_ready: bool,
    submitted_at: datetime | None = None,
    weights: MatchingWeights = DEFAULT_WEIGHTS,
    now: datetime | None = None,
) -> tuple[float, dict[str, float], list[str]]:
    """Calculate a transparent 0-100 match score with component breakdown and reasons."""
    current_time = now or datetime.now(timezone.utc)
    reasons: list[str] = []

    # 1. Urgency of receiver's requirement (25 pts)
    urg_mult = URGENCY_MULTIPLIER.get(urgency, 0.55)
    urgency_pts = round(weights.urgency * urg_mult, 1)
    reasons.append(
        f"{urgency} urgency requirement ({urgency_pts}/{int(weights.urgency)} pts)"
    )

    # 2. Number of beneficiaries supported (20 pts)
    ben_ratio = min(max(beneficiaries_count, 1), 100) / 100.0
    beneficiaries_pts = round(weights.beneficiaries * ben_ratio, 1)
    reasons.append(
        f"Supports {beneficiaries_count} beneficiaries ({beneficiaries_pts}/{int(weights.beneficiaries)} pts)"
    )

    # 3. Resource shortage & coverage fit (20 pts)
    safe_req = max(required_quantity, 1.0)
    coverage_ratio = min(donation.remaining_quantity / safe_req, 1.0)
    shortage_pressure = 1.0 if donation.remaining_quantity <= safe_req else 0.7
    shortage_pts = round(
        weights.shortage_and_coverage
        * (0.7 * coverage_ratio + 0.3 * shortage_pressure),
        1,
    )
    coverage_pct = int(round(coverage_ratio * 100))
    if coverage_pct == 100:
        reasons.append(
            f"Covers 100% of required {int(safe_req)} {donation.unit}"
        )
    else:
        reasons.append(
            f"Partial fulfillment available ({coverage_pct}% of {int(safe_req)} {donation.unit})"
        )

    # 4. Expiry & pickup deadline priority to prevent wastage (15 pts)
    effective_expiry = get_effective_expiry(donation)
    hours_left = max(
        0.0, (effective_expiry - current_time).total_seconds() / 3600.0
    )
    if hours_left <= 6:
        expiry_ratio = 1.0
    elif hours_left <= 12:
        expiry_ratio = 0.8
    elif hours_left <= 24:
        expiry_ratio = 0.6
    else:
        expiry_ratio = 0.35
    expiry_pts = round(weights.expiry_priority * expiry_ratio, 1)
    if hours_left <= 12:
        reasons.append(
            f"Expires/pickup due in {hours_left:.1f} hrs — prioritized to prevent wastage"
        )
    else:
        reasons.append(f"Pickup window open for {hours_left:.1f} hrs")

    # 5. Distance & collection readiness feasibility (12 pts — distance is bounded!)
    safe_radius = max(radius_km, 1.0)
    proximity_ratio = max(0.0, 1.0 - (distance_km / safe_radius))
    readiness_ratio = 1.0 if collection_ready else 0.25
    distance_pts = round(
        weights.distance_and_readiness
        * (0.6 * proximity_ratio + 0.4 * readiness_ratio),
        1,
    )
    reasons.append(
        f"{distance_km} km away (within {int(safe_radius)} km radius)"
        + (" · Collection ready" if collection_ready else " · Pickup scheduling needed")
    )

    # 6. Request / requirement submission wait fairness (8 pts)
    wait_hours = 0.0
    if submitted_at is not None:
        wait_hours = max(
            0.0,
            (current_time - ensure_utc(submitted_at)).total_seconds() / 3600.0,
        )
    wait_ratio = min(wait_hours / 12.0, 1.0)
    wait_pts = round(weights.request_wait_fairness * (0.25 + 0.75 * wait_ratio), 1)

    total_score = round(
        min(
            100.0,
            urgency_pts
            + beneficiaries_pts
            + shortage_pts
            + expiry_pts
            + distance_pts
            + wait_pts,
        ),
        1,
    )

    breakdown = {
        "urgency": urgency_pts,
        "beneficiaries": beneficiaries_pts,
        "shortageAndCoverage": shortage_pts,
        "expiryPriority": expiry_pts,
        "distanceAndReadiness": distance_pts,
        "waitFairness": wait_pts,
    }
    return total_score, breakdown, reasons


def resolve_receiver_context(
    receiver: User,
    pref: ReceiverPreference | None,
    requirements: list[ReceiverRequirement],
    category: str | None = None,
) -> tuple[float, str, int, bool, datetime | None, str | None]:
    """Resolve effective requirement parameters for a receiver & optional category."""
    open_reqs = [
        r
        for r in requirements
        if r.status in ("Open", "Partially Fulfilled")
        and (r.required_quantity - r.fulfilled_quantity) > 0
        and (category is None or r.category == category)
    ]
    if open_reqs:
        # Highest urgency then earliest created requirement
        urg_rank = {"Critical": 4, "High": 3, "Medium": 2, "Low": 1}
        open_reqs.sort(
            key=lambda r: (-urg_rank.get(r.urgency, 2), ensure_utc(r.created_at))
        )
        top = open_reqs[0]
        remaining_need = max(1.0, top.required_quantity - top.fulfilled_quantity)
        return (
            remaining_need,
            top.urgency,
            top.beneficiaries_count,
            top.collection_ready,
            top.created_at,
            top.id,
        )

    urgency = pref.urgency_level if pref else "Medium"
    beneficiaries = pref.beneficiaries_count if pref else 25
    ready = pref.collection_ready if pref else True
    return (20.0, urgency, beneficiaries, ready, None, None)
