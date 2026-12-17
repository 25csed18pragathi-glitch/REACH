"""Deduplicated in-app notification creation helpers."""

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.matching import Notification


def create_notification(
    db: Session,
    *,
    user_id: str,
    event_type: str,
    title: str,
    message: str,
    dedupe_key: str,
    related_entity_id: str | None = None,
) -> Notification | None:
    """Create a notification if an identical (user_id, dedupe_key) does not already exist."""
    existing = (
        db.query(Notification)
        .filter(
            Notification.user_id == user_id,
            Notification.dedupe_key == dedupe_key,
        )
        .first()
    )
    if existing is not None:
        return existing

    note = Notification(
        user_id=user_id,
        event_type=event_type,
        title=title,
        message=message,
        related_entity_id=related_entity_id,
        dedupe_key=dedupe_key,
    )
    try:
        with db.begin_nested():
            db.add(note)
            db.flush()
        return note
    except IntegrityError:
        return None
