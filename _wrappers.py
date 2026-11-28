"""
Utility wrappers that extend Telethon's Message object.

eor  — Edit Or Reply: edits an outgoing message, or sends a reply.
eod  — Edit Or Delete: like eor but auto-deletes after a short delay.
"""

from asyncio import sleep

from telethon.errors import MessageDeleteForbiddenError, MessageNotModifiedError
from telethon.tl.custom import Message
from telethon.tl.types import MessageService


async def eor(event, text=None, time=None, link_preview=False, edit_time=None, **kwargs):
    """
    Edit the message if it's outgoing, otherwise reply.

    Parameters
    ----------
    event       : The Telethon event / message object.
    text        : Text to send or edit.
    time        : Seconds to wait before auto-deleting the result.
    link_preview: Whether to show a link preview.
    edit_time   : Seconds to wait before editing (useful for status messages).
    **kwargs    : Extra arguments forwarded to edit() or send_message().
    """
    reply_to = event.reply_to_msg_id or event

    if event.out and not isinstance(event, MessageService):
        if edit_time:
            await sleep(edit_time)

        # If a file is attached but the current message has no media, delete & resend
        if kwargs.get("file") and not event.media:
            await event.delete()
            result = await event.client.send_message(
                event.chat_id,
                text,
                link_preview=link_preview,
                reply_to=reply_to,
                **kwargs,
            )
        else:
            try:
                result = await event.edit(text, link_preview=link_preview, **kwargs)
            except MessageNotModifiedError:
                result = event
    else:
        result = await event.client.send_message(
            event.chat_id,
            text,
            link_preview=link_preview,
            reply_to=reply_to,
            **kwargs,
        )

    if time:
        await sleep(time)
        try:
            await result.delete()
        except MessageDeleteForbiddenError:
            pass
        return None

    return result


async def eod(event, text=None, **kwargs):
    """Edit or reply, then auto-delete after `time` seconds (default 8)."""
    kwargs.setdefault("time", 8)
    return await eor(event, text, **kwargs)


# Attach to Message so plugins can call `event.eor(...)` directly
setattr(Message, "eor", eor)
setattr(Message, "eod", eod)
