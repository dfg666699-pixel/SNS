"""
Entry point — run with: python -m pyVexon
Initialises the userbot and optionally the SaaS system, then starts the event loop.
"""

import os
import shutil
import sys
import time

# Guard against `python pyVexon/__main__.py` (direct execution).
# Relative imports require a package context; re-launch as `python -m pyVexon`.
if __package__ is None or __package__ == "":
    import runpy
    import pathlib
    _pkg_dir = pathlib.Path(__file__).parent.parent
    sys.path.insert(0, str(_pkg_dir))
    runpy.run_module("pyVexon", run_name="__main__", alter_sys=True)
    sys.exit(0)

from . import LOGS, Var, asst, vexon_bot, start_time, udB

try:
    from .fns.safe_handler import install_global_loop_guard
except ImportError:
    install_global_loop_guard = None


def main() -> None:
    from .fns.helper import time_formatter
    from .startup.funcs import (
        check_restart,
        autopilot,
        customize,
        keep_redis_alive,
        ready,
        startup_stuff,
    )
    from .startup.loader import load_other_plugins

    if install_global_loop_guard:
        try:
            install_global_loop_guard(LOGS)
        except Exception as err:
            LOGS.warning(f"[loop-guard] not installed: {err}")

    _waiting_for_login = vexon_bot is None

    if not _waiting_for_login:
        try:
            vexon_bot.run_in_loop(startup_stuff())
        except Exception as _err:
            LOGS.warning(f"[startup_stuff] non-fatal error: {_err}")
        vexon_bot.me.phone = None

        if not vexon_bot.me.bot:
            udB.set_key("OWNER_ID", vexon_bot.uid)

        LOGS.info("Initialising...")
        vexon_bot.run_in_loop(autopilot())
        vexon_bot.loop.create_task(keep_redis_alive())

        load_other_plugins()

        vexon_bot.run_in_loop(customize())

        if not udB.get_key("LOG_OFF"):
            vexon_bot.run_in_loop(ready())

        vexon_bot.run_in_loop(check_restart(udB))
    else:
        LOGS.warning("🟡 Vexon is waiting for admin login — userbot is inactive.")
        LOGS.warning("🟡 Please use /start in the panel bot to activate the service.")
        asst.loop.create_task(keep_redis_alive())

    if Var.SAAS_ENABLED and Var.SAAS_ADMIN_ID:
        try:
            from saas import load_saas
            _runner = vexon_bot if not _waiting_for_login else asst
            _runner.run_in_loop(load_saas(
                asst,
                udB,
                config={
                    "admin_id":           Var.SAAS_ADMIN_ID,
                    "card_number":        Var.SAAS_CARD,
                    "card_owner":         Var.SAAS_CARD_OWNER,
                    "support_id":         Var.SAAS_SUPPORT,
                    "service_name":       Var.SAAS_NAME,
                    "default_api_id":     Var.SAAS_API_ID,
                    "default_api_hash":   Var.SAAS_API_HASH,
                    "channel_link":       Var.SAAS_CHANNEL_LINK,
                    "channel_link2":      Var.SAAS_CHANNEL_LINK2,
                    "group_link":         Var.SAAS_GROUP_LINK,
                    "bot_username":       Var.SAAS_BOT_USERNAME,
                    "panel_bot_token":    Var.PANEL_BOT_TOKEN,
                    "panel_bot_username": Var.PANEL_BOT_USERNAME,
                },
            ))
            LOGS.info("✅ SaaS system loaded successfully.")
        except Exception as err:
            LOGS.error(f"SaaS load error: {err}")

    for _dir in ("resources/downloads", "resources/auth"):
        if os.path.isdir(_dir):
            shutil.rmtree(_dir, ignore_errors=True)
            os.makedirs(_dir, exist_ok=True)

    elapsed = time_formatter((time.time() - start_time) * 1000)
    LOGS.info(f"Vexon started in {elapsed}  🚀")
    LOGS.info("─" * 60)


if __name__ == "__main__":
    main()
    if asst is not None:
        asst.run()
    else:
        LOGS.critical("Assistant client is not initialised — cannot start event loop.")
        import sys; sys.exit(1)