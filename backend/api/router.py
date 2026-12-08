from fastapi import APIRouter

from backend.api.routes import datasets, history, images, presentations, summaries, system

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(system.router)
api_router.include_router(summaries.router)
api_router.include_router(presentations.router)
api_router.include_router(images.router)
api_router.include_router(history.router)
api_router.include_router(datasets.router)
