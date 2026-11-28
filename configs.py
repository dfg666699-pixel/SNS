"""
Runtime configuration — reads from environment variables or command-line args.
All SaaS and userbot settings live here as class attributes of Var.
"""

import sys
from urllib.parse import urlparse

from decouple import config

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


def _arg(index: int, default=None):
    """Return sys.argv[index] if present, otherwise default."""
    return sys.argv[index] if len(sys.argv) > index else default


class Var:
    # ── Core (mandatory) ─────────────────────────────────────────────────────
    API_ID   = int(_arg(1) or config("API_ID",   default=0,    cast=int))
    API_HASH = _arg(2)      or config("API_HASH", default="")
    SESSION  = _arg(3)      or config("SESSION",  default=None)

    REDIS_URI      = _arg(4) or config("REDIS_URI", default=None) or config("REDIS_URL", default=None)
    REDIS_PASSWORD = _arg(5) or config("REDIS_PASSWORD", default=None)

    # ── Extras ───────────────────────────────────────────────────────────────
    BOT_TOKEN   = config("BOT_TOKEN",   default=None)
    LOG_CHANNEL = config("LOG_CHANNEL", default=0, cast=int)
    # ── Redis alternatives (Railway style) ───────────────────────────────────
    REDISPASSWORD = config("REDISPASSWORD", default=None)
    REDISHOST     = config("REDISHOST",     default=None)
    REDISPORT     = config("REDISPORT",     default=None)

    # ── Alternative databases ─────────────────────────────────────────────────
    DATABASE_URL = config("DATABASE_URL", default=None)
    MONGO_URI    = config("MONGO_URI",    default=None)

    # ── SaaS core ────────────────────────────────────────────────────────────
    SAAS_ENABLED    = config("SAAS_ENABLED",    default=True,  cast=bool)
    SAAS_ADMIN_ID   = config("SAAS_ADMIN_ID",   default=0, cast=int)
    SAAS_API_ID     = config("SAAS_API_ID",     default=0, cast=int)
    SAAS_API_HASH   = config("SAAS_API_HASH",   default="")
    SAAS_CARD       = config("SAAS_CARD",       default="____-____-____-____")
    SAAS_CARD_OWNER = config("SAAS_CARD_OWNER", default="مالک سرویس")
    SAAS_SUPPORT    = config("SAAS_SUPPORT",    default="@admin")
    SAAS_NAME       = config("SAAS_NAME",       default="Vexon Self")

    # ── SaaS channels / links ────────────────────────────────────────────────
    SAAS_CHANNEL_LINK  = config("SAAS_CHANNEL_LINK",  default="")
    SAAS_CHANNEL_LINK2 = config("SAAS_CHANNEL_LINK2", default="")
    SAAS_GROUP_LINK    = config("SAAS_GROUP_LINK",    default="")
    SAAS_BOT_USERNAME  = config("SAAS_BOT_USERNAME",  default="your_bot")

    # ── Panel helper bot ──────────────────────────────────────────────────────
    PANEL_BOT_TOKEN    = config("PANEL_BOT_TOKEN",    default="")
    PANEL_BOT_USERNAME = config("PANEL_BOT_USERNAME", default="")


# ── Parse full Redis URL into host + password ─────────────────────────────────
if Var.REDIS_URI and Var.REDIS_URI.startswith("redis"):
    try:
        _parsed = urlparse(Var.REDIS_URI)
        if _parsed.hostname:
            Var.REDIS_URI      = f"{_parsed.hostname}:{_parsed.port or 6379}"
            Var.REDIS_PASSWORD = Var.REDIS_PASSWORD or _parsed.password
    except Exception:
        pass  # keep REDIS_URI as-is if parsing fails