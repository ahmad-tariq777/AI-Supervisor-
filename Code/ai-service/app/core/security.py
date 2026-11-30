import hmac
import logging

from fastapi import Header, HTTPException

from app.config import get_settings
from app.core.logging import get_logger, log_event

logger = get_logger(__name__)


def _reject(reason: str) -> HTTPException:
    log_event(logger, logging.WARNING, "security.service_key_rejected", reason=reason)
    return HTTPException(
        status_code=401,
        detail={
            "code": "SERVICE_KEY_INVALID",
            "message": "A valid service key is required",
        },
    )


def require_service_key(x_service_key: str | None = Header(default=None)) -> None:
    if not x_service_key:
        raise _reject("missing")
    expected = get_settings().ai_service_key
    if not hmac.compare_digest(x_service_key.encode("utf-8"), expected.encode("utf-8")):
        raise _reject("mismatch")
