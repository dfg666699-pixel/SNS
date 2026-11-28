"""
Shared decorator factories for admin/sudo commands.
Imported by every plugin via `from . import *`.
"""

import inspect
import os
from pathlib import Path

from telethon import events

from .. import HNDLR, SUDO_HNDLR, udB
from ..dB._core import LIST
from . import CMD_HELP, SUDO_M
from ._decorators import compile_pattern, vexon_cmd
from ._wrappers import eod, eor


def _get_blacklist_chats():
    """Read blacklist chats fresh from DB at call time."""
    return udB.get_key("BLACKLIST_CHATS")


def admin_cmd(pattern=None, command=None, **kwargs):
    """
    Decorator factory for outgoing userbot commands restricted to the chat owner/admins.
    Automatically registers the command pattern in LIST for the .cmds helper.
    """
    _chats = _get_blacklist_chats()
    kwargs["func"] = lambda e: not e.via_bot_id
    kwargs["chats"] = _chats
    kwargs["blacklist_chats"] = bool(_chats)
    kwargs["outgoing"] = True
    kwargs["forwards"] = False

    if pattern:
        kwargs["pattern"] = compile_pattern(pattern, HNDLR)
        try:
            caller = Path(inspect.stack()[1].filename).stem
            LIST.setdefault(caller, []).append(pattern)
        except Exception:
            pass

    return events.NewMessage(**kwargs)


def sudo_cmd(allow_sudo=True, pattern=None, command=None, **kwargs):
    """
    Decorator factory for commands that sudo users can also trigger.
    """
    _chats = _get_blacklist_chats()
    kwargs["func"] = lambda e: not e.via_bot_id
    kwargs["chats"] = _chats
    kwargs["blacklist_chats"] = bool(_chats)
    kwargs["forwards"] = False

    if pattern:
        kwargs["pattern"] = compile_pattern(pattern, SUDO_HNDLR)

    if allow_sudo:
        sudos = SUDO_M.get_sudos()
        if sudos:
            kwargs["from_users"] = sudos
        kwargs["incoming"] = True

    return events.NewMessage(**kwargs)


# Aliases used by third-party addons
bot           = vexon_cmd
command       = vexon_cmd
register      = vexon_cmd
friday_on_cmd = admin_cmd
