"""Central settings, read from environment variables (and .env in development)."""

import os
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


DEFAULT_JWT_SECRET = "dev-only-change-me"  # local development only; see the check in get_settings


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Storage. SQLite locally; set a postgresql+psycopg:// URL in production.
    database_url: str = "sqlite:///./twiggy.db"

    # Auth
    jwt_secret: str = DEFAULT_JWT_SECRET
    jwt_ttl_hours: int = 24 * 30

    # Public URL of this deployment (used in MCP auth metadata and by Genie to reach /mcp).
    public_base_url: str = "http://localhost:8000"
    # Where Genie connects to the MCP server. Empty = this same process, on $PORT (default 8000).
    internal_mcp_url: str = ""

    # LLM (OpenRouter, OpenAI-compatible API)
    openrouter_api_key: str = ""
    llm_base_url: str = "https://openrouter.ai/api/v1"
    llm_model: str = "anthropic/claude-haiku-5.5"
    llm_fallback_model: str = "deepseek/deepseek-v4.1-flash"

    # Business rules (code-level guardrails)
    high_value_threshold: int = 2000  # rupees; orders above this need an extra explicit confirmation
    confirmation_ttl_seconds: int = 300  # preview_order confirmation ids expire after 5 minutes
    max_quantity_per_item: int = 20

    # Order simulator: 1.0 = real time, 0.1 = a 30-minute order completes in 3 minutes.
    sim_time_scale: float = 0.1
    # Opening hours: the dataset's `is_open` flag is always enforced. Enforcing `open_hours`
    # against the IST clock as well is optional, so automated tests at 3 AM don't break.
    enforce_open_hours: bool = False
    # Abuse / cost protection for the public demo
    genie_turns_per_hour: int = 60
    accounts_per_ip_per_hour: int = 300  # covers automated graders creating many eval users
    daily_llm_budget_usd: float = 2.0

    # Carts can only hold dishes from restaurants in the user's own city.
    allow_cross_city: bool = False


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    # Render/Railway expose the public URL; use it when PUBLIC_BASE_URL wasn't set explicitly.
    if "PUBLIC_BASE_URL" not in os.environ:
        for var in ("RENDER_EXTERNAL_URL", "RAILWAY_PUBLIC_DOMAIN"):
            if os.environ.get(var):
                v = os.environ[var]
                s.public_base_url = v if v.startswith("http") else f"https://{v}"
                break
    if not s.internal_mcp_url:
        s.internal_mcp_url = f"http://127.0.0.1:{os.environ.get('PORT', '8000')}/mcp"
    # With a real database (i.e. a deployment), refuse the public default signing key: anyone could forge logins.
    if s.jwt_secret == DEFAULT_JWT_SECRET and not s.database_url.startswith("sqlite"):
        raise RuntimeError("JWT_SECRET is not set. Set a long random value before running against a real database.")
    return s
