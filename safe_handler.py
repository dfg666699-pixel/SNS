"""
pyVexon.fns.safe_handler
━━━━━━━━━━━━━━━━━━━━━━━

A zero-overhead crash-isolation layer for every Telethon event handler.

Every handler registered through vexon_cmd / add_event_handler is wrapped here
so that an unhandled exception inside a single handler never blocks the
Telethon dispatch loop — critical for SaaS deployments with 2 000+ users.

Usage
-----
    from pyVexon.fns.safe_handler import safe_handler

    @safe_handler
    async def my_handler(event):
        ...

    # or wrap an existing handler:
    vexon_bot.add_event_handler(safe_handler(my_handler), events.NewMessage(...))
"""

from __future__ import annotations

import asyncio
import functools
import logging
from typing import Any, Awaitable, Callable

_LOG = logging.getLogger("pyVexon.safe_handler")


def safe_handler(
    func: Callable[..., Awaitable[Any]] | None = None,
    *,
    name: str | None = None,
    swallow: bool = True,
):
    """
    Decorator / wrapper for async Telethon handlers.

    Parameters
    ----------
    func    : The async handler to wrap.
    name    : Optional label used in log messages.
    swallow : If True (default) exceptions are caught and logged silently.
              Set to False to re-raise after logging (useful in development).
    """

    def _wrap(fn: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[Any]]:
        _name = name or getattr(fn, "__name__", "handler")

        @functools.wraps(fn)
        async def _inner(*args, **kwargs):
            try:
                return await fn(*args, **kwargs)
            except asyncio.CancelledError:
                raise  # must propagate so the loop can shut down cleanly
            except Exception as exc:
                _LOG.error(
                    "[safe_handler] %s raised %s: %s",
                    _name,
                    type(exc).__name__,
                    exc,
                    exc_info=True,
                )
                if not swallow:
                    raise
                return None

        _inner._is_safe_handler = True  # type: ignore[attr-defined]
        return _inner

    # Support both @safe_handler and @safe_handler(name="…")
    if func is not None and callable(func):
        return _wrap(func)
    return _wrap


def install_global_loop_guard(logger: logging.Logger | None = None) -> None:
    """
    Install a global exception handler on the running event loop.

    Any Task that exits with an unhandled exception is logged and discarded
    instead of crashing the whole loop.  Calling this function twice is safe
    (idempotent).
    """
    log = logger or _LOG

    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        return

    def _handler(_loop, context: dict) -> None:
        exc = context.get("exception")
        # Ignore clean cancellations — they are not errors
        if exc and isinstance(exc, asyncio.CancelledError):
            return
        if exc is not None:
            log.error(
                "[loop_guard] Unhandled task exception — %s: %s",
                type(exc).__name__,
                exc,
                exc_info=(type(exc), exc, exc.__traceback__),
            )
        else:
            log.error("[loop_guard] %s", context.get("message") or context)

    try:
        loop.set_exception_handler(_handler)
    except Exception:
        pass
