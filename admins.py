"""
Admin permission helpers used by decorators and assistant callbacks.
"""

from telethon.errors.rpcerrorlist import UserNotParticipantError
from telethon.tl import types

try:
    from .._misc import SUDO_M
except ImportError:
    SUDO_M = None


async def admin_check(
    event,
    require: str | None = None,
    silent: bool = False,
) -> bool:
    """
    Return True if the event sender has admin rights in the chat.

    Parameters
    ----------
    event   : Telethon event object.
    require : Optional specific admin right to check (e.g. "ban_users").
    silent  : If True, suppress error replies to the user.
    """
    # Owner and sudos always pass
    if SUDO_M and event.sender_id in SUDO_M.owner_and_sudos():
        return True

    # Anonymous admin — sender IS the chat (linked channel posting as group)
    if (
        isinstance(event.sender, (types.Chat, types.Channel))
        and event.sender_id == event.chat_id
    ):
        return not require  # anonymous admin has all rights unless a specific one is required

    # Fetch permissions from Telegram
    try:
        perms = await event.client.get_permissions(event.chat_id, event.sender_id)
    except UserNotParticipantError:
        if not silent:
            await event.reply("You need to join this chat first!")
        return False

    if not perms.is_admin:
        if not silent:
            await event.eor("Only admins can use this command!", time=8)
        return False

    if require and not getattr(perms, require, False):
        if not silent:
            await event.eor(f"You are missing the `{require}` admin right.", time=8)
        return False

    return True
