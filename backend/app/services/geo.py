"""Geospatial and location-privacy utility functions."""

import math


def haversine_distance_km(
    lat1: float, lng1: float, lat2: float, lng2: float
) -> float:
    """Calculate the great-circle distance in kilometers between two coordinates."""
    earth_radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    c = 2 * math.asin(math.sqrt(a))
    return round(earth_radius_km * c, 1)


def mask_location_for_privacy(address: str | None) -> str:
    """Strip fine-grained street prefixes so exact personal addresses stay private."""
    if not address:
        return "Local Neighborhood"
    parts = [part.strip() for part in address.split(",") if part.strip()]
    if len(parts) >= 2:
        # Keep only neighborhood/city (last two segments), omitting street/building
        return ", ".join(parts[-2:])
    return parts[0]


def mask_coordinates_for_privacy(lat: float, lng: float) -> tuple[float, float]:
    """Round coordinates to ~1.1 km precision for pre-allocation map privacy."""
    return round(lat, 2), round(lng, 2)
