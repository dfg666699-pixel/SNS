"""
Session validation helpers.
Supports both Telethon and Pyrogram session string formats.
"""

import base64
import ipaddress
import struct
import sys

from telethon.errors.rpcerrorlist import AuthKeyDuplicatedError
from telethon.sessions.string import _STRUCT_PREFORMAT, CURRENT_VERSION, StringSession

from ..configs import Var
from . import LOGS
from .BaseClient import VexonClient

# Pyrogram session struct formats keyed by session string length
_PYRO_FORMATS = {
    351: ">B?256sI?",
    356: ">B?256sQ?",
    362: ">BI?256sQ?",
}

# Telegram DC IPv4 addresses
DC_IPV4 = {
    1: "149.154.175.53",
    2: "149.154.167.51",
    3: "149.154.175.100",
    4: "149.154.167.91",
    5: "91.108.56.130",
}


def _pyrogram_to_telethon(session: str) -> StringSession:
    """Convert a Pyrogram session string to a Telethon StringSession."""
    fmt = _PYRO_FORMATS.get(len(session))
    if not fmt:
        raise ValueError(f"Unknown Pyrogram session length: {len(session)}")
    padding = "=" * (-len(session) % 4)
    data = struct.unpack(fmt, base64.urlsafe_b64decode(session + padding))

    dc_id   = data[0]
    auth_id = 2 if len(session) in (351, 356) else 3
    auth_key = data[auth_id]

    packed = struct.pack(
        _STRUCT_PREFORMAT.format(4),
        dc_id,
        ipaddress.ip_address(DC_IPV4[dc_id]).packed,
        443,
        auth_key,
    )
    return StringSession(CURRENT_VERSION + base64.urlsafe_b64encode(packed).decode())


def validate_session(session: str | None, logger=LOGS, _exit: bool = True):
    """
    Validate and return a Telethon StringSession from a session string.

    Accepts both Telethon and Pyrogram session formats.
    Exits the process (or raises) on invalid / missing session.
    """
    if not session:
        logger.critical("❌ No session string found — exiting.")
        if _exit:
            sys.exit(1)
        return None

    # Telethon format
    if session.startswith(CURRENT_VERSION):
        if len(session.strip()) != 353:
            logger.critical("❌ Invalid session string — please regenerate it with session_generator.py.")
            if _exit:
                sys.exit(1)
            return None
        return StringSession(session)

    # Pyrogram format
    if len(session) in _PYRO_FORMATS:
        return _pyrogram_to_telethon(session)

    logger.critical("❌ Unrecognised session format — please regenerate it with session_generator.py.")
    if _exit:
        sys.exit(1)
    return None
