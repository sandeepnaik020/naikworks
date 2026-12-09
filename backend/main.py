from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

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


FRONTEND_DIST = PROJECT_ROOT / "dist"

if (FRONTEND_DIST / "index.html").is_file():
    # Production: serve the built React app from the same origin as the API.
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
else:

    @app.get("/")
    def root():
        return {"service": "Naikworks API", "docs": "/docs", "api": "/api/v1"}
