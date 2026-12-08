import uuid
from typing import Optional

from fastapi import Header, HTTPException


def get_session_id(x_session_id: Optional[str] = Header(default=None, alias="X-Session-ID")) -> str:
    """Return a validated anonymous workspace ID; it is not an authentication credential."""
    if not x_session_id:
        return str(uuid.uuid4())
    try:
        return str(uuid.UUID(x_session_id))
    except (ValueError, AttributeError) as exc:
        raise HTTPException(status_code=400, detail="X-Session-ID must be a UUID.") from exc
