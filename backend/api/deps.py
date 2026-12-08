from typing import Generator

from sqlalchemy.orm import Session

from backend.core.database import get_db


def database_session() -> Generator[Session, None, None]:
    yield from get_db()
