from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    # Empty by default so the server can start before every account exists.
    supabase_url: str = ""
    supabase_secret_key: SecretStr = SecretStr("")

    openrouter_api_key: SecretStr = SecretStr("")
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_model: str = "deepseek/deepseek-v4.1-flash-1214"
    # Free. Only used when the main model gives no usable answer. Empty = no backup.
    openrouter_backup_model: str = "nvidia/nemotron-3.5-super-vl:free"

    ai_max_tokens: int = 4000  # the most one reply may write; shorter trips get less
    ai_max_usd_in: float = 0.10  # per million tokens: dearer providers are never used
    ai_max_usd_out: float = 0.30
    ai_daily_usd: float = 0.10  # for the whole app; the planner pauses until midnight in India
    ai_timeout_s: float = 60


@lru_cache
def get_settings() -> Settings:
    return Settings()
