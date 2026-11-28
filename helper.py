"""
General-purpose helpers used by plugins and the startup sequence.

Covers: shell execution, git update check, file up/down-load,
        media type detection, progress reporting, restart/shutdown.
"""

import asyncio
import html as _html
import math
import multiprocessing
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from functools import partial, wraps

from telethon.tl import types
from telethon.utils import get_display_name

try:
    from aiohttp import ClientSession as _AiohttpSession
except ImportError:
    _AiohttpSession = None

try:
    from git import Repo
    from git.exc import GitCommandError, InvalidGitRepositoryError, NoSuchPathError
except ImportError:
    Repo = None

try:
    import heroku3
except ImportError:
    heroku3 = None

try:
    from .safety import KEEP_SAFE
except ImportError:
    class KEEP_SAFE:
        All: list = []

from .. import LOGS, Var, run_as_module
from .._misc._wrappers import eor
from ..exceptions import DependencyMissingError
from .FastTelethon import download_file as _ft_download
from .FastTelethon import upload_file as _ft_upload


# ── Thread-to-async bridge ────────────────────────────────────────────────────

_thread_pool = ThreadPoolExecutor(max_workers=multiprocessing.cpu_count() * 5)


def run_async(function):
    """Wrap a synchronous function so it runs in a shared thread pool."""
    @wraps(function)
    async def wrapper(*args, **kwargs):
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(
            _thread_pool,
            partial(function, *args, **kwargs),
        )
    return wrapper


# ── Text helpers ──────────────────────────────────────────────────────────────

def _escape_md(text: str) -> str:
    """Escape characters that break Markdown link syntax in Telegram."""
    return text.replace("\\", "\\\\").replace("[", "\\[").replace("]", "\\]")


def inline_mention(user, custom: str = None, html: bool = False) -> str:
    """
    Return a clickable Telegram mention for a user or channel.

    Parameters
    ----------
    user   : Telethon User or Channel object.
    custom : Override the display text.
    html   : If True, return HTML format instead of Markdown.
    """
    display = get_display_name(user) or "Deleted Account"
    label   = custom or display

    if isinstance(user, types.User):
        if html:
            return f'<a href="tg://user?id={user.id}">{_html.escape(label)}</a>'
        return f"[{_escape_md(label)}](tg://user?id={user.id})"

    if isinstance(user, types.Channel) and user.username:
        if html:
            return f'<a href="https://t.me/{user.username}">{_html.escape(label)}</a>'
        return f"[{_escape_md(label)}](https://t.me/{user.username})"

    return label


# ── Shell helper ──────────────────────────────────────────────────────────────

async def bash(cmd: str, run_code: int = 0) -> tuple[str, str | None]:
    """
    Run a shell command asynchronously and return (stdout, stderr).

    If the command is not found, stderr is replaced with "<CMD>_NOT_FOUND".
    """
    proc = await asyncio.create_subprocess_shell(
        cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()
    err = stderr.decode().strip() or None
    out = stdout.decode().strip()

    if not run_code and err:
        if m := re.match(r"/bin/sh: (.*): ?(\w+): not found", err):
            return out, f"{m.group(2).upper()}_NOT_FOUND"

    return out, err


# ── Git update checker ────────────────────────────────────────────────────────

async def gen_chlog(repo, diff: str) -> tuple[str, str]:
    """Return (full_changelog, truncated_changelog) for a git diff range."""
    out, _ = await bash(f'git log --pretty=format:"%an: %s" {diff}')
    return out, out[:3000] if len(out) > 3000 else out


async def updater() -> bool | None:
    """
    Check whether upstream has new commits.
    Returns True if an update is available, False if up-to-date, None on error.
    """
    if Repo is None:
        return None

    try:
        repo = Repo()
    except InvalidGitRepositoryError:
        LOGS.info("Not a git repo — skipping update check.")
        return None
    except (NoSuchPathError, GitCommandError) as err:
        LOGS.info(f"Update check skipped: {err}")
        return None

    try:
        remote_url = repo.remotes[0].config_reader.get("url").replace(".git", "")
    except Exception as err:
        LOGS.info(f"Could not read remote URL: {err}")
        return None

    branch = repo.active_branch.name
    if "upstream" not in repo.remotes:
        repo.create_remote("upstream", remote_url)
    repo.remote("upstream").fetch(branch)

    changelog, _ = await gen_chlog(repo, f"HEAD..upstream/{branch}")
    return bool(changelog)


# ── Fast up/downloader (with progress) ───────────────────────────────────────

async def uploader(file: str, name: str, start: float, event, msg: str):
    """Upload a file using FastTelethon with a live progress callback."""
    with open(file, "rb") as f:
        return await _ft_upload(
            client=event.client,
            file=f,
            filename=name,
            progress_callback=lambda d, t: asyncio.get_event_loop().create_task(
                progress(d, t, event, start, msg)
            ),
        )


async def downloader(filename: str, file, event, start: float, msg: str):
    """Download a file using FastTelethon with a live progress callback."""
    with open(filename, "wb") as f:
        return await _ft_download(
            client=event.client,
            location=file,
            out=f,
            progress_callback=lambda d, t: asyncio.get_event_loop().create_task(
                progress(d, t, event, start, msg)
            ),
        )


# ── HTTP helper ───────────────────────────────────────────────────────────────

async def async_searcher(
    url: str,
    post: bool       = False,
    head: bool       = False,
    headers: dict    = None,
    evaluate         = None,
    object: bool     = False,
    re_json: bool    = False,
    re_content: bool = False,
    *args,
    **kwargs,
):
    """
    Async HTTP helper backed by aiohttp.

    Parameters
    ----------
    url        : Target URL.
    post       : Use POST instead of GET.
    head       : Use HEAD request.
    headers    : Optional HTTP headers.
    evaluate   : Async callable to process the raw response object.
    re_json    : Return parsed JSON.
    re_content : Return raw bytes.
    object     : Return the raw response object.
    """
    if not _AiohttpSession:
        raise DependencyMissingError("Install 'aiohttp' to use async_searcher.")

    async with _AiohttpSession(headers=headers) as session:
        method = session.head if head else (session.post if post else session.get)
        resp   = await method(url, *args, **kwargs)

        if evaluate:
            return await evaluate(resp)
        if re_json:
            return await resp.json()
        if re_content:
            return await resp.read()
        if head or object:
            return resp
        return await resp.text()


async def download_file(link: str, name: str, validate: bool = False) -> tuple[str, str]:
    """
    Download a file from a URL without a progress callback.

    Returns (local_path, error_string).
    """
    async def _save(content):
        if validate and "application/json" in content.headers.get("Content-Type", ""):
            return None, await content.json()
        with open(name, "wb") as f:
            f.write(await content.read())
        return name, ""

    return await async_searcher(link, evaluate=_save)


# ── Media type detector ───────────────────────────────────────────────────────

def mediainfo(media) -> str:
    """Return a short string describing the media type of a Telegram message."""
    kind = str(media).split("(", maxsplit=1)[0]

    if kind == "MessageMediaDocument":
        mime = media.document.mime_type
        if mime == "application/x-tgsticker":
            return "sticker animated"
        if "image" in mime:
            return {"image/webp": "sticker", "image/gif": "gif as doc"}.get(mime, "pic as doc")
        if "video" in mime:
            if "DocumentAttributeAnimated" in str(media):
                return "gif"
            attrs = str(media.document.attributes[0]) if media.document.attributes else ""
            return "video" if "supports_streaming=True" in attrs else "video as doc"
        if "audio" in mime:
            return "audio"
        return "document"

    return {"MessageMediaPhoto": "pic", "MessageMediaWebPage": "web"}.get(kind, "")


# ── Formatting helpers ────────────────────────────────────────────────────────

def humanbytes(size: int | float) -> str:
    """Convert a byte count into a human-readable string (KB, MB, GB …)."""
    if not size:
        return "0 B"
    units = ("B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB")
    i = int(math.floor(math.log(size, 1024)))
    p = math.pow(1024, i)
    return f"{round(size / p, 2)} {units[i]}"


def time_formatter(milliseconds: int | float) -> str:
    """Convert milliseconds into a human-readable duration string."""
    seconds, _ = divmod(int(milliseconds / 1000), 1)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes   = divmod(minutes, 60)
    days, hours      = divmod(hours, 24)
    weeks, days      = divmod(days, 7)

    parts = (
        (f"{weeks}w" if weeks else ""),
        (f"{days}d"  if days  else ""),
        (f"{hours}h" if hours else ""),
        (f"{minutes}m" if minutes else ""),
        (f"{seconds}s" if seconds else ""),
    )
    result = ":".join(p for p in parts if p)
    return result or "0s"


# ── Progress bar ──────────────────────────────────────────────────────────────

_No_Flood: dict = {}


async def progress(
    current: int,
    total: int,
    event,
    start: float,
    type_of_ps: str,
    file_name: str = None,
) -> None:
    """Edit a Telegram message to show a live upload/download progress bar."""
    now = time.time()
    chat_id, msg_id = event.chat_id, event.id

    # Throttle: update at most once per second
    _No_Flood.setdefault(chat_id, {})
    last = _No_Flood[chat_id].get(msg_id, 0)
    if now - last < 1.1 and current != total:
        return
    _No_Flood[chat_id][msg_id] = now

    diff       = now - start
    percentage = current * 100 / total
    speed      = current / diff if diff else 0
    eta        = round((total - current) / speed) * 1000 if speed else 0

    bar = "".join("●" for _ in range(math.floor(percentage / 5)))
    bar = f"`[{bar:<20}] {percentage:.2f}%`\n\n"
    info = (
        f"`{humanbytes(current)} / {humanbytes(total)}`\n"
        f"`✦ Speed: {humanbytes(speed)}/s`\n"
        f"`✦ ETA:   {time_formatter(eta)}`\n"
    )

    prefix = f"`✦ {type_of_ps}`"
    if file_name:
        prefix += f"\n`File: {file_name}`"

    await event.edit(f"{prefix}\n\n{bar}{info}")


# ── Restart / shutdown ────────────────────────────────────────────────────────

async def restart(ult=None) -> None:
    """Restart the bot process, using Heroku API if configured."""
    if run_as_module and getattr(Var, "HEROKU_APP_NAME", None) and getattr(Var, "HEROKU_API", None):
        if heroku3:
            try:
                app = heroku3.from_key(Var.HEROKU_API).apps()[Var.HEROKU_APP_NAME]
                if ult:
                    await ult.edit("`Restarting on Heroku, please wait …`")
                app.restart()
                return
            except Exception as err:
                if ult:
                    return await eor(ult, f"`Heroku restart failed: {err}`")
                LOGS.exception(err)
        elif ult:
            await eor(ult, "`heroku3 is not installed.`")
        return

    # Local / Railway restart
    args = [sys.executable, "-m", "pyVexon"] + sys.argv[1:]
    os.execl(sys.executable, *args)


async def shutdown(ult=None) -> None:
    """Gracefully shut down the bot."""
    if ult:
        await eor(ult, "`Shutting down …`")
    sys.exit(0)