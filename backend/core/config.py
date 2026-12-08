from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "Naikworks API"
    app_env: str = "development"
    database_url: str = "sqlite:///./backend/data/naikworks.db"
    ai_provider: str = "groq"
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_text_model: str = "openai/gpt-oss-20b"
    openai_api_key: str = ""
    openai_text_model: str = "gpt-4o-mini"
    openai_image_model: str = "gpt-image-1"
    # "auto" uses OpenAI when OPENAI_API_KEY is set, otherwise the free Pollinations service.
    image_provider: str = "auto"
    pollinations_base_url: str = "https://image.pollinations.ai/prompt"
    # Max tokens (prompt + response) per AI request. 0 = auto: 8000 for Groq's free tier.
    ai_token_budget: int = 0
    storage_dir: Path = Path("backend/storage")
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    max_upload_bytes: int = 20 * 1024 * 1024
    max_total_text_chars: int = 120_000
    max_upload_files: int = 8
    # Data analyst: spreadsheets/CSV/JSON can be much larger than documents.
    data_max_upload_bytes: int = 200 * 1024 * 1024
    data_query_timeout_seconds: int = 30
    data_max_result_rows: int = 200_000
    groq_analyst_model: str = "openai/gpt-oss-120b"
    groq_verifier_model: str = "openai/gpt-oss-20b"

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def resolved_image_provider(self) -> str:
        provider = self.image_provider.strip().lower()
        if provider == "auto":
            return "openai" if self.openai_api_key else "pollinations"
        return provider

    @property
    def resolved_token_budget(self) -> int:
        if self.ai_token_budget > 0:
            return self.ai_token_budget
        return 8000 if self.ai_provider.strip().lower() == "groq" else 60000

    @property
    def analyst_model(self) -> str:
        return self.groq_analyst_model if self.ai_provider.strip().lower() == "groq" else self.openai_text_model

    @property
    def verifier_model(self) -> str:
        return self.groq_verifier_model if self.ai_provider.strip().lower() == "groq" else self.openai_text_model

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def absolute_storage_dir(self) -> Path:
        return self.storage_dir if self.storage_dir.is_absolute() else PROJECT_ROOT / self.storage_dir


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
