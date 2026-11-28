"""
Decorators for the assistant (bot) side: asst_cmd and callback.
"""

import re

from telethon.events import CallbackQuery, NewMessage

from .. import LOGS, asst, vexon_bot, udB
from ..fns.admins import admin_check
from . import owner_and_sudos


def asst_cmd(pattern=None, owner=False, **kwargs):
    """
    Register a handler on the assistant bot for incoming messages.

    Parameters
    ----------
    pattern : Command pattern (without leading slash — added automatically).
    owner   : If True, only the owner/sudos can trigger this command.
    """
    kwargs["forwards"] = False

    def decorator(func):
        if pattern:
            kwargs["pattern"] = re.compile(f"^/{pattern}")

        async def handler(event):
            if owner and event.sender_id not in owner_and_sudos():
                return
            try:
                await func(event)
            except Exception as exc:
                LOGS.exception(exc)

        asst.add_event_handler(handler, NewMessage(**kwargs))

    return decorator


def callback(data=None, from_users=None, admins=False, owner=False, **kwargs):
    """
    Register an inline button callback handler on the assistant bot.

    Parameters
    ----------
    data       : Callback data string or compiled regex.
    from_users : List of allowed user IDs (use "me" for the userbot owner).
    admins     : If True, requires the caller to be a group admin.
    owner      : If True, only the owner/sudos can trigger this callback.
    """
    _from_users = list(from_users or [])
    _resolve_me = "me" in _from_users
    if _resolve_me:
        _from_users.remove("me")

    def decorator(func):
        async def wrapper(event):
            resolved_users = list(_from_users)
            if _resolve_me and vexon_bot is not None:
                resolved_users.append(vexon_bot.uid)
            if admins and not await admin_check(event):
                return
            if resolved_users and event.sender_id not in resolved_users:
                try:
                    return await event.answer("Not for you!", alert=True)
                except Exception:
                    return
            if owner and event.sender_id not in owner_and_sudos():
                try:
                    return await event.answer("Access denied!", alert=True)
                except Exception:
                    return
            try:
                await func(event)
            except Exception as exc:
                LOGS.exception(exc)

        asst.add_event_handler(wrapper, CallbackQuery(data=data, **kwargs))

    return decorator
