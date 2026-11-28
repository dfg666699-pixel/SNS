"""
vexon_cmd — the main decorator factory for userbot commands.

Every plugin uses @vexon_cmd(pattern="...") to register a handler.
This module also owns compile_pattern() which turns a bare pattern
string into a compiled regex with the correct command prefix.
"""

import asyncio
import inspect
import re
import sys
from io import BytesIO
from pathlib import Path
from time import gmtime, strftime
from traceback import format_exc

from telethon import Button
from telethon import __version__ as telever
from telethon.errors.common import AlreadyInConversationError
from telethon.errors.rpcerrorlist import (
    AuthKeyDuplicatedError,
    BotInlineDisabledError,
    BotMethodInvalidError,
    ChatSendInlineForbiddenError,
    ChatSendMediaForbiddenError,
    ChatSendStickersForbiddenError,
    FloodWaitError,
    MessageDeleteForbiddenError,
    MessageIdInvalidError,
    MessageNotModifiedError,
    UserIsBotError,
)
from telethon.events import MessageEdited, NewMessage, StopPropagation
from telethon.utils import get_display_name

from .. import (
    DUAL_HNDLR,
    DUAL_MODE,
    HNDLR,
    HOSTED_ON,
    LOGS,
    SUDO_HNDLR,
    _ignore_eval,
    asst,
    vexon_bot,
    udB,
)
from ..dB import DEVLIST
from ..dB._core import LIST
from ..exceptions import DependencyMissingError
from ..fns.admins import admin_check
from ..fns.helper import bash, time_formatter as tf
from ..version import __version__ as pyver, vexon_version as ult_ver
from . import SUDO_M, owner_and_sudos
from ._wrappers import eod

def _get_take_edits():
    return udB.get_key("TAKE_EDITS")

def _get_blacklist_chats():
    return udB.get_key("BLACKLIST_CHATS")

def _get_allow_sudo():
    return SUDO_M.should_allow_sudo

# Sudo users are allowed to run these patterns on the owner's account
_SUDO_ALLOWED_PATTERNS: list[str] = [
    r"افزایش\s+همگانی",
    r"کسر\s+همگانی",
]


def compile_pattern(data: str, hndlr: str) -> re.Pattern:
    """
    Compile a command pattern string into a regex.

    Strips leading dots/carets from data and prepends the chosen prefix.
    If hndlr is " " or "NO_HNDLR" the command works without any prefix.
    """
    data = data.lstrip("^.")
    if hndlr in (" ", "NO_HNDLR"):
        return re.compile(f"^{data}")
    return re.compile(f"\\{hndlr}{data}")


def vexon_cmd(pattern=None, vexon_bot=vexon_bot, asst=asst, **kwargs):
    """
    Decorator factory for userbot commands.

    Parameters (via **kwargs)
    -------------------------
    owner_only   : Only the owner can trigger this command.
    groups_only  : Reject private-chat triggers.
    admins_only  : Require the user to be a group admin.
    fullsudo     : Require the user to be in FULLSUDO list.
    only_devs    : Restrict to pyVexon developers (I_DEV flag).
    func         : Custom filter function for the event handler.
    """
    owner_only   = kwargs.pop("owner_only",   False)
    groups_only  = kwargs.pop("groups_only",  False)
    admins_only  = kwargs.pop("admins_only",  False)
    fullsudo     = kwargs.pop("fullsudo",     False)
    only_devs    = kwargs.pop("only_devs",    False)
    func         = kwargs.pop("func",         lambda e: not e.via_bot_id)

    # Blacklist chat handling — read fresh at decoration time
    _black_list_chats = _get_blacklist_chats()
    _chats, _blacklist_chats = None, False
    if _black_list_chats:
        _chats, _blacklist_chats = list(_black_list_chats), True

    def decor(dec):
        async def wrapp(ult):
            # ── SaaS: block commands if userbot is paused ─────────────────
            _saas_owner = getattr(getattr(ult, "client", None), "_saas_owner_id", None)
            if _saas_owner is not None:
                _runtime = bool(getattr(ult.client, "_saas_runtime_active", False))
                if not _runtime:
                    raise StopPropagation
                try:
                    from saas.db import SaaSDB
                    _user = SaaSDB(udB).get_user(_saas_owner) or {}
                    if _user.get("bot_status") != "running":
                        raise StopPropagation
                except StopPropagation:
                    raise
                except Exception:
                    pass

            # ── Command logger ─────────────────────────────────────────────
            if udB.get_key("COMMAND_LOGGER"):
                _cmd_text  = ult.text or ""
                _cmd_name  = (
                    pattern
                    if pattern
                    else (_cmd_text.split()[0].lstrip(HNDLR) if _cmd_text.strip() else "(unknown)")
                )
                _chat_name = get_display_name(ult.chat) if ult.chat else str(ult.chat_id)
                LOGS.info(f"[CMD] '{_cmd_name}' by {ult.sender_id} in {ult.chat_id} ({_chat_name})")
                _log_ch = udB.get_key("LOG_CHANNEL")
                if _log_ch:
                    try:
                        await asst.send_message(
                            _log_ch,
                            f"[CMD] `{_cmd_name}` by `{ult.sender_id}` in `{ult.chat_id}` ({_chat_name})",
                        )
                    except Exception as err:
                        LOGS.warning(f"Command log failed: {err}")

            # ── Permission checks ──────────────────────────────────────────
            if not ult.out:
                if owner_only:
                    return
                if ult.sender_id not in owner_and_sudos():
                    return
                # Sudo users cannot run commands on the owner account
                # unless the pattern is explicitly allowed
                if ult.sender_id != vexon_bot.uid and ult.sender_id in SUDO_M.get_sudos():
                    _cmd_text = ult.text or ""
                    if not any(re.search(p, _cmd_text) for p in _SUDO_ALLOWED_PATTERNS):
                        return
                if ult.sender_id in _ignore_eval:
                    return await eod(ult, "⛔️ شما اجازه استفاده از این دستور را ندارید.")
                if fullsudo and ult.sender_id not in SUDO_M.fullsudos:
                    return await eod(ult, "⛔️ این دستور فقط برای سودوهای کامل است.", time=15)

            # ── Chat-level guards ──────────────────────────────────────────
            chat = ult.chat
            if hasattr(chat, "title"):
                if (
                    "#noub" in chat.title.lower()
                    and not (chat.admin_rights or chat.creator)
                    and ult.sender_id not in DEVLIST
                ):
                    return

            if ult.is_private and (groups_only or admins_only):
                return await eod(ult, "❌ این دستور فقط در گروه یا کانال قابل استفاده است.")
            if admins_only and not (chat.admin_rights or chat.creator):
                return await eod(ult, "❌ شما ادمین این گروه نیستید.")
            if only_devs and not udB.get_key("I_DEV"):
                return await eod(ult, "⚠️ این دستور محدود شده است.", time=10)

            # ── Execute ────────────────────────────────────────────────────
            try:
                await dec(ult)

            except FloodWaitError as err:
                _log_ch = udB.get_key("LOG_CHANNEL")
                if _log_ch:
                    try:
                        await asst.send_message(
                            _log_ch,
                            f"`FloodWait: {err}\nSleeping {tf((err.seconds + 10) * 1000)}`",
                        )
                    except Exception:
                        pass
                await vexon_bot.disconnect()
                await asyncio.sleep(err.seconds + 10)
                await vexon_bot.connect()
                await asst.send_message(_log_ch, "`Bot reconnected.`")

            except ChatSendInlineForbiddenError:
                await eod(ult, "`Inline is locked in this chat.`")

            except (ChatSendMediaForbiddenError, ChatSendStickersForbiddenError):
                await eod(ult, "❌ ارسال مدیا یا استیکر در این چت مجاز نیست.")

            except (BotMethodInvalidError, UserIsBotError):
                await eod(ult, "❌ این دستور توسط ربات قابل استفاده نیست.")

            except AlreadyInConversationError:
                await eod(ult, "⏳ یک مکالمه در حال انجام است. لطفاً صبر کنید.")

            except (BotInlineDisabledError, DependencyMissingError) as err:
                await eod(ult, f"`{err}`")

            except (MessageIdInvalidError, MessageNotModifiedError, MessageDeleteForbiddenError) as err:
                LOGS.exception(err)

            except AuthKeyDuplicatedError as err:
                LOGS.exception(err)
                await asst.send_message(
                    udB.get_key("LOG_CHANNEL"),
                    "Session expired — please generate a new session string.",
                    buttons=[Button.url("Session Generator", "t.me/SessionGeneratorBot?start=")],
                )
                sys.exit(1)

            except StopPropagation:
                raise

            except KeyboardInterrupt:
                pass

            except Exception as err:
                LOGS.exception(err)
                _log_ch   = udB.get_key("LOG_CHANNEL")
                _date     = strftime("%Y-%m-%d %H:%M:%S", gmtime())
                _chat_nm  = get_display_name(chat)
                try:
                    stdout, stderr = await bash('git log --pretty=format:"%an: %s" -5')
                    _commits = stdout + (stderr or "") if "NOT_FOUND" not in (stderr or "") else "git not available"
                except Exception:
                    _commits = "git not available"

                report = (
                    f"**Vexon Client Error**\n\n"
                    f"**pyVexon:** `{pyver}` | **Vexon:** `{ult_ver}` | "
                    f"**Telethon:** `{telever}` | **Host:** `{HOSTED_ON}`\n\n"
                    f"--------CRASH LOG--------\n"
                    f"**Date:** `{_date}`\n"
                    f"**Chat:** `{ult.chat_id}` {_chat_nm}\n"
                    f"**Sender:** `{ult.sender_id}`\n"
                    f"**Reply:** `{ult.is_reply}`\n"
                    f"**Trigger:** `{ult.text}`\n\n"
                    f"**Traceback:**\n`{format_exc()}`\n\n"
                    f"**Error:** `{sys.exc_info()[1]}`\n"
                    f"--------END LOG--------\n\n"
                    f"**Last 5 commits:**\n`{_commits}`"
                )

                if len(report) > 4096:
                    buf = BytesIO(report.encode())
                    buf.name = "crash.txt"
                    error_msg = await asst.send_file(_log_ch, buf, caption="**Vexon Client Error**")
                else:
                    error_msg = await asst.send_message(_log_ch, report)

                if ult.out:
                    await ult.edit(
                        f'<b><a href="{error_msg.message_link}">[Error — click for details]</a></b>',
                        link_preview=False,
                        parse_mode="html",
                    )

        # ── Register handlers ──────────────────────────────────────────────
        cmd         = None
        _add_sudo   = _get_allow_sudo() and HNDLR != SUDO_HNDLR
        _new_kwargs = dict(forwards=False, func=func, chats=_chats, blacklist_chats=_blacklist_chats)

        # Sudo handler (incoming, sudo prefix)
        if _add_sudo:
            _sudo_cmd = compile_pattern(pattern, SUDO_HNDLR) if pattern else None
            if vexon_bot is not None:
                vexon_bot.add_event_handler(wrapp, NewMessage(pattern=_sudo_cmd, incoming=True, **_new_kwargs))

        # Owner / outgoing handler (main prefix)
        cmd = compile_pattern(pattern, HNDLR) if pattern else None
        if vexon_bot is not None:
            vexon_bot.add_event_handler(
                wrapp,
                NewMessage(outgoing=True if _add_sudo else None, pattern=cmd, **_new_kwargs),
            )

        # Edit handler
        def _edit_func(x):
            return not x.via_bot_id and not (x.is_channel and x.chat.broadcast)

        if vexon_bot is not None and _get_take_edits():
            vexon_bot.add_event_handler(
                wrapp, MessageEdited(pattern=cmd, forwards=False, func=_edit_func, chats=_chats, blacklist_chats=_blacklist_chats)
            )

        # Dual-mode handler (assistant bot, dual prefix)
        if DUAL_MODE:
            _dual_cmd = compile_pattern(pattern, DUAL_HNDLR) if pattern else None
            asst.add_event_handler(wrapp, NewMessage(pattern=_dual_cmd, incoming=True, **_new_kwargs))

        # SaaS: register on all active user clients (except the owner's client —
        # the owner already has vexon_bot which handles these commands directly,
        # so registering on their SaaS client too would cause double execution).
        if cmd is not None:
            try:
                from saas.manager import client_manager
                _owner_uid = 0
                try:
                    _owner_uid = int(udB.get_key("OWNER_ID") or 0)
                except Exception:
                    pass
                _saas_ev = NewMessage(outgoing=True, pattern=cmd, forwards=False, func=func)
                for _uclient in list(client_manager._clients.values()):
                    try:
                        _uclient_owner = getattr(_uclient, "_saas_owner_id", None)
                        if _owner_uid and _uclient_owner == _owner_uid:
                            continue  # owner already has vexon_bot — skip to avoid double execution
                        _uclient.add_event_handler(wrapp, _saas_ev)
                    except Exception:
                        pass
            except Exception:
                pass

        # Track loaded commands for .cmds
        caller = Path(inspect.stack()[1].filename).stem
        if pattern:
            LIST.setdefault(caller, []).append(pattern)

        return wrapp

    return decor