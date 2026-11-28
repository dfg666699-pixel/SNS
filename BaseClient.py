"""
VexonClient — custom TelegramClient with SaaS-aware handler wrapping.
"""

import contextlib
import sys
from logging import Logger

from telethon import utils as telethon_utils
from telethon.errors import (
    AccessTokenExpiredError,
    AccessTokenInvalidError,
    ApiIdInvalidError,
    AuthKeyDuplicatedError,
)

# Prefer telethonpatch for the extended TelegramClient; fall back to vanilla
# telethon if telethonpatch cannot be imported (e.g. telethon schema removed a
# type that telethonpatch still tries to import at import time).
try:
    from telethonpatch import TelegramClient
except ImportError:
    from telethon import TelegramClient  # type: ignore[assignment]

from ..configs import Var
from . import LOGS, TelethonLogger


class VexonClient(TelegramClient):
    """
    Extended TelegramClient that:
    - auto-wraps event handlers in safe_handler (crash isolation)
    - exposes convenience properties (full_name, uid, utils)
    """

    def __init__(
        self,
        session,
        api_id=None,
        api_hash=None,
        bot_token=None,
        udB=None,
        logger: Logger = LOGS,
        log_attempt: bool = True,
        exit_on_error: bool = True,
        *args,
        **kwargs,
    ):
        self._cache = {}
        self._dialogs = []
        self._handle_error = exit_on_error
        self._log_at = log_attempt
        self.logger = logger
        self.udB = udB
        kwargs["api_id"] = api_id or Var.API_ID
        kwargs["api_hash"] = api_hash or Var.API_HASH
        kwargs["base_logger"] = TelethonLogger
        super().__init__(session, **kwargs)
        self.run_in_loop(self.start_client(bot_token=bot_token))
        self.dc_id = self.session.dc_id

    def __repr__(self) -> str:
        return f"<Vexon.Client: {self.full_name} | bot={self._bot}>"

    def to_dict(self) -> dict:
        return self.me.to_dict() if self.me else {}

    def _clear_session_and_exit(self) -> None:
        """
        Clear the stored session from the DB so the next container restart
        enters 'waiting for login' mode instead of retrying a dead session
        forever — breaking the Railway crash-restart loop.
        """
        try:
            from pyVexon import _clear_session_from_db, Var as _Var
            if self.udB and _Var.SAAS_ADMIN_ID:
                _clear_session_from_db(self.udB, _Var.SAAS_ADMIN_ID)
                self.logger.info(
                    "✅ Expired session cleared from DB — "
                    "bot will wait for re-login via /start."
                )
        except Exception as _ce:
            self.logger.warning(f"[session-clear] {_ce}")
        sys.exit(1)

    async def start_client(self, **kwargs) -> None:
        """Authenticate the client and store `self.me`."""
        if self._log_at:
            self.logger.info("Trying to login...")
        try:
            await self.start(**kwargs)
        except ApiIdInvalidError:
            self.logger.critical("API_ID / API_HASH mismatch — check your credentials.")
            sys.exit(1)
        except AuthKeyDuplicatedError:
            # Transient on rolling deploys: old container still holds the auth key.
            # Retry a few times until the old container shuts down.
            # If all retries fail, the session is permanently dead — clear it from
            # DB so the next restart doesn't loop forever.
            import asyncio as _asyncio
            _recovered = False
            for _attempt in range(1, 6):
                self.logger.warning(
                    f"⚠️ AUTH_KEY_DUPLICATED (deploy overlap) — "
                    f"retry {_attempt}/5 in 10s..."
                )
                await _asyncio.sleep(10)
                try:
                    await self.start(**kwargs)
                    _recovered = True
                    break
                except AuthKeyDuplicatedError:
                    if _attempt == 5:
                        self.logger.critical(
                            "AUTH_KEY_DUPLICATED persists after 5 retries — "
                            "session is permanently invalidated. Clearing from DB "
                            "to break the restart loop."
                        )
                        self._clear_session_and_exit()
                except Exception as _err:
                    self.logger.critical(
                        f"Unexpected error during AUTH_KEY retry: {_err} — "
                        "clearing session from DB."
                    )
                    self._clear_session_and_exit()
            if not _recovered:
                return
        except EOFError:
            if self._handle_error:
                self.logger.critical("Session expired — please generate a new one.")
                sys.exit(1)
            self.logger.critical("Session expired.")
            return
        except (AccessTokenExpiredError, AccessTokenInvalidError):
            self.udB.del_key("BOT_TOKEN")
            self.logger.critical(
                "Bot token is expired or invalid. "
                "Create a new one via @BotFather and set BOT_TOKEN."
            )
            sys.exit(1)

        self.me = await self.get_me()
        if self.me.bot:
            display = f"@{self.me.username}"
        else:
            setattr(self.me, "phone", None)
            display = self.full_name
        if self._log_at:
            self.logger.info(f"Logged in as {display}")
        self._bot = await self.is_bot()

    def run_in_loop(self, coro):
        """Run a coroutine synchronously inside the event loop."""
        return self.loop.run_until_complete(coro)

    def run(self) -> None:
        """Block until the client disconnects."""
        self.run_until_disconnected()

    def add_event_handler(self, callback, event=None, *args, **kwargs):
        """
        Override: wrap every async callback in safe_handler so that
        unhandled exceptions are logged without crashing the dispatch loop.
        Critical for stability under high SaaS load (2000+ users).
        """
        if callback is not None and not getattr(callback, "_is_safe_handler", False):
            try:
                from pyVexon.fns.safe_handler import safe_handler
                callback = safe_handler(
                    callback,
                    name=getattr(callback, "__name__", "handler"),
                )
            except Exception:
                pass  # fallback: register without wrapping
        return super().add_event_handler(callback, event, *args, **kwargs)

    @property
    def utils(self):
        return telethon_utils

    @property
    def full_name(self) -> str:
        """Display name of the logged-in account."""
        return telethon_utils.get_display_name(self.me)

    @property
    def uid(self) -> int:
        """Telegram user ID of the logged-in account."""
        return self.me.id

    async def parse_id(self, text) -> int:
        """Resolve a username, invite link, or numeric ID to a peer ID."""
        with contextlib.suppress(ValueError):
            text = int(text)
        return await self.get_peer_id(text)
