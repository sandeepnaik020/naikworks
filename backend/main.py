from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api.router import api_router
from backend.core.config import PROJECT_ROOT, settings
from backend.core.database import create_tables


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.absolute_storage_dir.mkdir(parents=True, exist_ok=True)
    create_tables()
    yield


app = FastAPI(
    title="Naikworks API",
    version="1.0.0",
    description="AI content tools for summaries, presentations, and Instagram-ready images.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Session-ID"],
)
app.include_router(api_router)


@app.get("/")
def root():
    return {"service": "Naikworks API", "docs": "/docs", "api": "/api/v1"}
