"""
Startup coroutines — run once during bot initialisation.

Order of calls (from __main__.py):
    startup_stuff()   → create dirs, apply thumbnail, set timezone
    autobot()         → create assistant bot via BotFather if none exists
    autopilot()       → create / verify Log Channel
    customize()       → set assistant bot profile picture & description
    ready()           → send deploy notification
    check_restart()   → edit "Restarting…" message after a restart
"""

import asyncio
import os
import random
import sys
import time
from datetime import datetime, timezone as dt_timezone

from decouple import RepositoryEnv, config
from telethon.errors import (
    ChannelsTooMuchError,
    ChatAdminRequiredError,
    MessageIdInvalidError,
    MessageNotModifiedError,
    UserNotParticipantError,
)
from telethon.tl.custom import Button
from telethon.tl.functions.channels import (
    CreateChannelRequest,
    EditAdminRequest,
    EditPhotoRequest,
    InviteToChannelRequest,
    JoinChannelRequest,
)
from telethon.tl.functions.contacts import UnblockRequest
from telethon.tl.types import (
    ChatAdminRights,
    ChatPhotoEmpty,
    InputChatUploadedPhoto,
    InputMessagesFilterDocument,
)
from telethon.utils import get_peer_id

try:
    from pytz import timezone
except ImportError:
    timezone = None

from .. import LOGS, ULTConfig
from ..configs import Var
from ..fns.helper import download_file, inline_mention, updater

REDIS_KEEPALIVE_KEY               = "KEEP_ACTIVE"
REDIS_KEEPALIVE_INTERVAL_SECONDS  = 7 * 24 * 60 * 60  # 1 week


# ── Environment sync ──────────────────────────────────────────────────────────

def update_envs() -> None:
    """
    Sync environment variables and .env file into the database.

    Only keys that are already in the DB or in a whitelist are synced,
    so we don't pollute the database with unrelated env vars.
    """
    from .. import udB

    env_keys = list(os.environ)

    # Read .env file if present
    try:
        if ".env" in os.listdir("."):
            try:
                env_file = RepositoryEnv(config._find_file("."))
            except AttributeError:
                env_file = RepositoryEnv(".env")
            env_keys.extend(env_file.data)
    except Exception as err:
        LOGS.debug(f"update_envs: could not read .env: {err}")

    _whitelist = {"LOG_CHANNEL", "BOT_TOKEN", "BOTMODE", "DUAL_MODE", "language"}

    for key in env_keys:
        if key not in _whitelist and key not in udB.keys():
            continue
        value = os.environ.get(key)
        if value is None:
            try:
                cfg = getattr(config, "config", None)
                value = cfg.get(key) if cfg else None
            except Exception:
                continue
        if value is not None:
            udB.set_key(key, value)


# ── One-time startup tasks ────────────────────────────────────────────────────

async def startup_stuff() -> None:
    """Create required directories, apply thumbnail, and set timezone."""
    from .. import udB

    # Ensure resource directories exist
    for directory in ("resources/auth", "resources/downloads"):
        os.makedirs(directory, exist_ok=True)

    # Custom thumbnail
    ct = udB.get_key("CUSTOM_THUMBNAIL")
    if ct:
        path = "resources/extras/thumbnail.jpg"
        ULTConfig.thumb = path
        try:
            await download_file(ct, path)
        except Exception as err:
            LOGS.exception(err)
    elif ct is False:
        ULTConfig.thumb = None

    # One-time cleanup of stale auth token
    udB.del_key("AUTH_TOKEN")

    # Timezone
    tz_name = udB.get_key("TIMEZONE")
    if tz_name and timezone:
        try:
            timezone(tz_name)
            os.environ["TZ"] = tz_name
            time.tzset()
        except AttributeError as err:
            LOGS.debug(err)
        except Exception:
            LOGS.warning(
                "Invalid TIMEZONE value — falling back to UTC. "
                "See https://graph.org/Vexon-06-18-2 for valid values."
            )
            os.environ["TZ"] = "UTC"
            time.tzset()


# ── Redis keepalive ───────────────────────────────────────────────────────────

async def keep_redis_alive() -> None:
    """
    Periodically write a timestamp to Redis so the connection is not
    dropped by idle-timeout policies (default interval: 1 week).
    """
    from .. import udB

    if udB.name != "Redis":
        return

    raw = udB.get_key("REDIS_KEEPALIVE_INTERVAL")
    try:
        interval = max(int(raw), 60) if raw else REDIS_KEEPALIVE_INTERVAL_SECONDS
    except (TypeError, ValueError):
        interval = REDIS_KEEPALIVE_INTERVAL_SECONDS

    try:
        while True:
            try:
                now = datetime.now(dt_timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
                udB.set_key(REDIS_KEEPALIVE_KEY, f"Updated at {now}")
                LOGS.debug("Redis keepalive: next ping in %s s.", interval)
            except asyncio.CancelledError:
                raise
            except Exception as err:
                LOGS.warning("Redis keepalive failed: %s", err)
            await asyncio.sleep(interval)
    except (asyncio.CancelledError, GeneratorExit):
        LOGS.debug("keep_redis_alive: stopped.")


# ── BotFather automation ──────────────────────────────────────────────────────

async def autobot() -> None:
    """
    Auto-create an assistant bot via BotFather if BOT_TOKEN is not set.
    Saves the new token to the database automatically.
    """
    from .. import vexon_bot, udB

    if udB.get_key("BOT_TOKEN"):
        return

    LOGS.info("BOT_TOKEN not set — creating a bot via @BotFather …")
    me       = vexon_bot.me
    name     = f"{me.first_name}'s Bot"
    username = (
        f"{me.username}_bot"
        if me.username
        else f"vexon_{str(me.id)[5:]}_bot"
    )

    bf = "@BotFather"
    await vexon_bot(UnblockRequest(bf))

    async def _bf(text: str) -> str:
        """Send a message to BotFather and return its response."""
        await vexon_bot.send_message(bf, text)
        await asyncio.sleep(1)
        return (await vexon_bot.get_messages(bf, limit=1))[0].text

    _fatal = (
        "Please create a bot at @BotFather and set BOT_TOKEN "
        "as an environment variable, then restart."
    )

    await _bf("/cancel")
    reply = await _bf("/newbot")
    if reply.startswith("That I cannot do.") or "20 bots" in reply:
        LOGS.critical(_fatal)
        sys.exit(1)

    reply = await _bf(name)
    if not reply.startswith("Good."):
        reply = await _bf("My Assistant Bot")
        if not reply.startswith("Good."):
            LOGS.critical(_fatal)
            sys.exit(1)

    reply = await _bf(username)
    await vexon_bot.send_read_acknowledge(bf)
    if reply.startswith("Sorry,"):
        username = f"vexon_{str(me.id)[6:]}{random.randint(1, 100)}_bot"
        reply = await _bf(username)

    if not reply.startswith("Done!"):
        LOGS.critical(_fatal)
        sys.exit(1)

    parts = reply.split("`")
    if len(parts) < 2:
        LOGS.critical(_fatal)
        sys.exit(1)
    token = parts[1]
    udB.set_key("BOT_TOKEN", token)
    await enable_inline(vexon_bot, username)
    LOGS.info(f"✅ Created @{username} as your assistant bot.")


# ── Log channel setup ─────────────────────────────────────────────────────────

async def autopilot() -> None:
    """
    Ensure the LOG_CHANNEL exists and that the assistant bot is an admin there.
    Creates the channel automatically if not configured.
    """
    from .. import asst, vexon_bot, udB

    channel = udB.get_key("LOG_CHANNEL")

    # Validate existing channel
    if channel:
        try:
            chat = await vexon_bot.get_entity(channel)
        except Exception as err:
            LOGS.exception(err)
            udB.del_key("LOG_CHANNEL")
            channel = None

    # Create channel if missing
    if not channel:
        if vexon_bot._bot:
            LOGS.error("LOG_CHANNEL not set — required in BOTMODE.")
            udB._cache["LOG_CHANNEL"] = vexon_bot.me.id
            await asst.send_message(vexon_bot.me.id, "LOG_CHANNEL not found.")
            return

        LOGS.info("Creating a Log Channel …")
        try:
            result = await vexon_bot(
                CreateChannelRequest(
                    title="My Vexon Logs",
                    about="Vexon Log Group",
                    megagroup=True,
                )
            )
        except ChannelsTooMuchError as err:
            LOGS.critical("Too many channels/groups — leave some and restart.")
            await asst.send_message(vexon_bot.me.id, str(err))
            return
        except Exception as err:
            LOGS.exception(err)
            await asst.send_message(vexon_bot.me.id, str(err))
            return

        chat    = result.chats[0]
        channel = get_peer_id(chat)
        udB.set_key("LOG_CHANNEL", channel)

    # Invite assistant bot if not a member
    assistant_ok = True
    try:
        await vexon_bot.get_permissions(int(channel), asst.me.username)
    except UserNotParticipantError:
        try:
            await vexon_bot(InviteToChannelRequest(int(channel), [asst.me.username]))
        except Exception as err:
            LOGS.exception(err)
            assistant_ok = False
    except Exception as err:
        LOGS.exception(err)
        assistant_ok = False

    # Promote assistant and set channel photo if just created
    if assistant_ok and isinstance(chat.photo, ChatPhotoEmpty):
        rights = ChatAdminRights(
            add_admins=True,
            invite_users=True,
            change_info=True,
            ban_users=True,
            delete_messages=True,
            pin_messages=True,
            anonymous=False,
            manage_call=True,
        )
        try:
            await vexon_bot(
                EditAdminRequest(int(channel), asst.me.username, rights, "Assistant")
            )
        except (ChatAdminRequiredError, Exception) as err:
            LOGS.warning(f"Could not promote assistant: {err}")

        # Set channel photo
        try:
            photo, _ = await download_file(
                "https://graph.org/file/27c6812becf6f376cbb10.jpg", "channelphoto.jpg"
            )
            uploaded = await vexon_bot.upload_file(photo)
            await vexon_bot(EditPhotoRequest(int(channel), InputChatUploadedPhoto(uploaded)))
        except Exception as err:
            LOGS.warning(f"Could not set channel photo: {err}")
        finally:
            if os.path.exists("channelphoto.jpg"):
                os.remove("channelphoto.jpg")


# ── Assistant bot customisation ───────────────────────────────────────────────

async def customize() -> None:
    """Set profile picture, about text, and description for the assistant bot."""
    from .. import asst, vexon_bot, udB

    if asst.me.photo:
        return  # already customised

    chat_id = udB.get_key("LOG_CHANNEL")
    LOGS.info("Customising assistant bot via @BotFather …")

    bot_mention = f"@{asst.me.username}"
    owner_mention = (
        f"@{vexon_bot.me.username}" if vexon_bot.me.username else vexon_bot.me.first_name
    )

    _photos = [
        "https://graph.org/file/92cd6dbd34b0d1d73a0da.jpg",
        "https://graph.org/file/a97973ee0425b523cdc28.jpg",
        "resources/extras/vexon_assistant.jpg",
    ]
    photo_src = random.choice(_photos)
    downloaded = False

    if not os.path.exists(photo_src):
        photo_src, _ = await download_file(photo_src, "profile.jpg")
        downloaded = True

    try:
        msg = await asst.send_message(chat_id, "**Auto Customisation** started …")

        async def _bf(text: str) -> str:
            await vexon_bot.send_message("botfather", text)
            await asyncio.sleep(1)
            return (await vexon_bot.get_messages("botfather", limit=1))[0].text

        await _bf("/cancel")
        reply = await _bf("/setuserpic")
        if reply.startswith("Invalid bot"):
            LOGS.warning("Could not customise assistant — skipping.")
            return
        await _bf(bot_mention)
        await vexon_bot.send_file("botfather", photo_src)
        await asyncio.sleep(2)

        await _bf("/setabouttext")
        await _bf(bot_mention)
        await _bf(f"✨ I'm the assistant bot of {owner_mention}")
        await asyncio.sleep(2)

        await _bf("/setdescription")
        await _bf(bot_mention)
        await _bf(f"✨ Vexon Assistant Bot ✨\nMaster ~ {owner_mention}")
        await asyncio.sleep(2)

        await msg.edit("✅ Auto Customisation complete.")
        LOGS.info("Assistant bot customised.")
    except Exception as err:
        LOGS.exception(err)
    finally:
        if downloaded and os.path.exists(photo_src):
            os.remove(photo_src)


# ── Deploy notification ───────────────────────────────────────────────────────

async def ready() -> None:
    """Send a deploy / restart notification to the LOG_CHANNEL."""
    from .. import asst, vexon_bot, udB

    chat_id = udB.get_key("LOG_CHANNEL")
    buttons = None

    text = (
        "**Vexon deployed!**\n"
        "➖➖➖➖➖➖➖➖➖➖\n"
        f"**Userbot**: {inline_mention(vexon_bot.me)}\n"
        f"**Assistant**: @{asst.me.username}\n"
        "➖➖➖➖➖➖➖➖➖➖"
    )
    prev = udB.get_key("LAST_UPDATE_LOG_SPAM")
    if prev:
        try:
            await vexon_bot.delete_messages(chat_id, int(prev))
        except Exception as err:
            LOGS.debug(f"Could not delete previous deploy message: {err}")

    if await updater():
        buttons = Button.inline("Update Available 🔄", "updtavail")

    sent = None
    try:
        sent = await asst.send_message(chat_id, text, buttons=buttons)
    except ValueError as err:
        try:
            await (await vexon_bot.send_message(chat_id, str(err))).delete()
            sent = await asst.send_message(chat_id, text, buttons=buttons)
        except Exception as err2:
            LOGS.warning(err2)
    except Exception as err:
        LOGS.warning(err)
        try:
            sent = await vexon_bot.send_message(chat_id, text)
        except Exception as err2:
            LOGS.exception(err2)

    if sent and not sent.media:
        udB.set_key("LAST_UPDATE_LOG_SPAM", sent.id)


# ── Post-restart check ────────────────────────────────────────────────────────

async def check_restart(udb) -> None:
    """Edit the 'Restarting …' message after a successful restart."""
    key = udb.get_key("_RESTART")
    if not key:
        return

    from .. import asst, vexon_bot

    try:
        parts = key.split("_")
        if len(parts) < 3:
            raise ValueError(f"Malformed _RESTART key: {key!r}")
        client = asst if parts[0] == "bot" else vexon_bot
        await client.edit_message(int(parts[1]), int(parts[2]), "✅ Restarted successfully.")
    except Exception as err:
        LOGS.exception(err)
    finally:
        udb.del_key("_RESTART")


# ── DB migration helper ───────────────────────────────────────────────────────

def _version_changes(udb) -> None:
    """
    Migrate old string-format DB keys to list format.
    E.g. "123 456" → [123, 456]
    """
    for key in ("BOT_USERS", "SUDOS", "PLUGIN_CHANNEL"):
        value = udb.get_key(key)
        if not value or str(value).startswith("["):
            continue
        raw = udb.get(key)
        udb.set_key(key, [
            int(z) if z.lstrip("-").isdigit() else z
            for z in raw.split()
        ])


# ── Inline mode enabler ───────────────────────────────────────────────────────

async def enable_inline(vexon_bot, username: str) -> None:
    """Enable inline mode for the assistant bot via BotFather."""
    bf = "BotFather"
    await vexon_bot.send_message(bf, "/setinline")
    await asyncio.sleep(1)
    await vexon_bot.send_message(bf, f"@{username}")
    await asyncio.sleep(1)
    await vexon_bot.send_message(bf, "Search")
    await vexon_bot.send_read_acknowledge(bf)