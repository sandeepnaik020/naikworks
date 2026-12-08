from datetime import datetime
from typing import Any, Dict, Optional

from sqlalchemy import Column, DateTime, Index, JSON, String, Text, func

from backend.core.database import Base


class GenerationRecord(Base):
    __tablename__ = "generation_records"
    __table_args__ = (Index("ix_generation_session_created", "session_id", "created_at"),)

    id = Column(String(36), primary_key=True)
    session_id = Column(String(36), nullable=False, index=True)
    kind = Column(String(32), nullable=False, index=True)
    title = Column(String(240), nullable=False)
    payload = Column(JSON, nullable=True)
    file_path = Column(Text, nullable=True)
    content_type = Column(String(120), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    def as_history_item(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "title": self.title,
            "created_at": self.created_at,
            "payload": self.payload,
            "has_download": bool(self.file_path),
        }
