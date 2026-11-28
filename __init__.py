"""
pyVexon — core bootstrap.

Single source of truth for the shared globals used across the codebase:
    vexon_bot, asst, udB, HNDLR, DUAL_HNDLR, SUDO_HNDLR, LOGS, Var, …

Import order matters: startup/* reads from here, so keep this module lean.

Re-exported names (noqa: F401)
───────────────────────────────
  __version__    — `import pyVexon; pyVexon.__version__`
  vexon_version   — VexonClient(app_version=…) and startup logs
  HOSTED_ON      — _decorators.py and _database.py via `from pyVexon import *`
  TelethonLogger — VexonClient(base_logger=…) via `from . import *`
"""

import json
import sys

try:
    import telethonpatch  # noqa: F401 — must be imported before telethon
except ImportError:
    pass

from .version import (  # noqa: F401 — re-exported: see module docstring
    __version__,
    vexon_version,
)


run_as_module: bool = __package__ in sys.argv or sys.argv[0] == "-m"


class ULTConfig:
    """Runtime config values that can be changed without touching the DB."""
    lang:  str = "en"
    thumb: str = "resources/extras/vexon.jpg"


def _parse_user_data(raw) -> dict:
    """Parse a raw DB value into a dict, handling both str and dict forms."""
    if not raw:
        return {}
    data = json.loads(raw) if isinstance(raw, str) else raw
    return data if isinstance(data, dict) else {}


def _load_session_from_db(udB, admin_id: int) -> str | None:
    """
    Read the session string that the SaaS admin stored when they logged in
    via /start in the panel bot.  Returns None when nothing is found.
    """
    raw = udB.get_key(f"saas:user:{admin_id}")
    return _parse_user_data(raw).get("session")


def _clear_session_from_db(udB, admin_id: int) -> None:
    """
    Mark the admin's stored session as expired so the panel bot prompts
    them to log in again on next /start.
    """
    raw = udB.get_key(f"saas:user:{admin_id}")
    data = _parse_user_data(raw)
    if not data:
        return
    data["session"] = None
    data["bot_status"] = "stopped"
    udB.set_key(f"saas:user:{admin_id}", json.dumps(data))


if run_as_module:
    import time

    from .configs import Var
    from .startup import (  # noqa: F401 — HOSTED_ON / TelethonLogger re-exported; see docstring
        HOSTED_ON,
        LOGS,
        TelethonLogger,
    )
    from .startup._database import VexonDB
    from .startup.BaseClient import VexonClient
    from .startup.connections import validate_session
    from .startup.funcs import (
        _version_changes,
        autobot,
        enable_inline,
        update_envs,
    )

    start_time = time.time()
    _ult_cache: dict = {}
    _ignore_eval: list = []

    udB = VexonDB()
    update_envs()

    LOGS.info(f"Connecting to {udB.name} …")
    if udB.ping():
        LOGS.info(f"Connected to {udB.name} ✅")

    BOT_MODE  = bool(udB.get_key("BOTMODE"))
    USER_MODE = bool(udB.get_key("USER_MODE"))
    DUAL_MODE = bool(udB.get_key("DUAL_MODE"))

    if USER_MODE:
        DUAL_MODE = False

    if BOT_MODE:
        if DUAL_MODE:
            udB.del_key("DUAL_MODE")
            DUAL_MODE = False
        vexon_bot = None
        if not udB.get_key("BOT_TOKEN"):
            LOGS.critical("BOT_TOKEN not set — required for BOTMODE.")
            sys.exit(1)
    else:
        _session_str = Var.SESSION
        if not _session_str and Var.SAAS_ADMIN_ID:
            try:
                _session_str = _load_session_from_db(udB, Var.SAAS_ADMIN_ID)
                if _session_str:
                    LOGS.info(
                        f"✅ SESSION loaded from DB (uid={Var.SAAS_ADMIN_ID}) — "
                        "SESSION env var is not required."
                    )
            except Exception as _se:
                LOGS.warning(f"[session-from-db] {_se}")

        if not _session_str:
            LOGS.warning(
                "⚠️ No SESSION found — waiting for admin login. "
                "Please use /start in the panel bot."
            )
            vexon_bot = None
        else:
            try:
                vexon_bot = VexonClient(
                    validate_session(_session_str, LOGS),
                    udB=udB,
                    app_version=vexon_version,
                    device_model="Vexon",
                )
                vexon_bot.run_in_loop(autobot())
            except Exception as _boot_err:
                LOGS.warning(f"⚠️ Invalid or expired session — waiting for re-login: {_boot_err}")
                try:
                    if Var.SAAS_ADMIN_ID:
                        _clear_session_from_db(udB, Var.SAAS_ADMIN_ID)
                        LOGS.info("✅ Expired session cleared from DB.")
                except Exception as _ce:
                    LOGS.warning(f"[session-clear] {_ce}")
                vexon_bot = None

    if USER_MODE:
        asst = vexon_bot
    else:
        asst = VexonClient(
            "asst",
            bot_token=udB.get_key("BOT_TOKEN"),
            udB=udB,
        )

    if BOT_MODE:
        vexon_bot = asst
        owner_id = udB.get_key("OWNER_ID")
        if owner_id:
            try:
                vexon_bot.me = vexon_bot.run_in_loop(vexon_bot.get_entity(owner_id))
            except Exception as err:
                LOGS.exception(err)
    elif vexon_bot is not None:
        if not vexon_bot.me.bot:
            _uid = vexon_bot.uid
            udB.set_key("OWNER_ID", _uid)
            if not Var.SAAS_ADMIN_ID:
                try:
                    Var.SAAS_ADMIN_ID = _uid
                    LOGS.info(f"✅ SAAS_ADMIN_ID auto-set from session: {_uid}")
                except Exception:
                    pass

        if asst.me and not asst.me.bot_inline_placeholder and asst._bot:
            vexon_bot.run_in_loop(enable_inline(vexon_bot, asst.me.username))

    _version_changes(udB)

    HNDLR      = udB.get_key("HNDLR")      or "."
    DUAL_HNDLR = udB.get_key("DUAL_HNDLR") or "/"
    SUDO_HNDLR = udB.get_key("SUDO_HNDLR") or HNDLR

else:
    from logging import getLogger

    LOGS = getLogger("pyVexon")
    vexon_bot = asst = udB = None
