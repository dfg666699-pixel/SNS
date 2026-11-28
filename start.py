"""
/start handler for the assistant bot.
Logs new users and serves stored files by hash.
"""

from pyVexon import LOGS, asst, udB
from pyVexon._misc import SUDO_M, owner_and_sudos
from pyVexon._misc._assistant import asst_cmd
from pyVexon.dB.base import KeyManager
from pyVexon.fns.helper import inline_mention
from pyVexon.fns.tools import get_stored_file


@asst_cmd(pattern="start( (.*)|$)", forwards=False, func=lambda x: not x.is_group)
async def vexon(event):
    """Handle /start — log new users and serve stored files."""
    try:
        match = event.pattern_match.group(1)
        args = match.strip() if match else ""
    except Exception:
        args = ""

    keym = KeyManager("BOT_USERS", cast=list)

    if not keym.contains(event.sender_id) and event.sender_id not in owner_and_sudos():
        keym.add(event.sender_id)
        if not udB.get_key("OFF_START_LOG"):
            log_ch = udB.get_key("LOG_CHANNEL")
            if log_ch and event.sender and asst.me:
                try:
                    msg = (
                        f"{inline_mention(event.sender)} `[{event.sender_id}]`"
                        f" started your [Assistant bot](@{asst.me.username})."
                    )
                    await event.client.send_message(log_ch, msg)
                except Exception as err:
                    LOGS.warning(f"[start] could not log new user: {err}")

    if not args:
        return

    try:
        if event.sender_id not in SUDO_M.fullsudos:
            if args != "set":
                await get_stored_file(event, args)
        else:
            await get_stored_file(event, args)
    except Exception as err:
        LOGS.warning(f"[start] get_stored_file error: {err}")