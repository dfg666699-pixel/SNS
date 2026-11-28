"""
Miscellaneous tool functions used across plugins.

Covers: JSON parsing, file-name deduplication, file store retrieval,
        Telegraph client creation, and text translation.
"""

import html
import json
import os
import re
from json.decoder import JSONDecodeError
from urllib.parse import quote

import requests
from telethon.tl.types import DocumentAttributeAudio, DocumentAttributeVideo

try:
    import numpy as np
except ImportError:
    np = None

try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup = None

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    Image = ImageDraw = ImageFont = None

try:
    from telegraph import Telegraph
except ImportError:
    Telegraph = None

from .. import LOGS, asst, vexon_bot, run_as_module, udB
from ..exceptions import DependencyMissingError
from . import some_random_headers
from .helper import async_searcher

if run_as_module:
    from ..dB.filestore_db import get_stored_msg, store_msg


# ── JSON helper ───────────────────────────────────────────────────────────────

def json_parser(data, indent: int = None, ascii: bool = False):
    """
    Parse JSON from a string or pass through a dict.

    Parameters
    ----------
    data   : str or dict to parse.
    indent : Optional indentation for pretty-printing.
    ascii  : If True, non-ASCII characters are escaped.
    """
    parsed = {}
    try:
        if isinstance(data, str):
            parsed = json.loads(data)
            if indent:
                parsed = json.dumps(parsed, indent=indent, ensure_ascii=ascii)
        elif isinstance(data, dict):
            parsed = data
            if indent:
                parsed = json.dumps(data, indent=indent, ensure_ascii=ascii)
    except JSONDecodeError:
        try:
            import ast
            parsed = ast.literal_eval(data)  # safe alternative to eval()
        except Exception:
            parsed = {}
    return parsed


# ── File-system helpers ───────────────────────────────────────────────────────

def get_all_files(path: str, extension: str = None) -> list[str]:
    """Recursively collect all files under path, optionally filtered by extension."""
    files = []
    for root, _, filenames in os.walk(path):
        for name in filenames:
            if extension is None or name.endswith(extension):
                files.append(os.path.join(root, name))
    return sorted(files)


def check_filename(filepath: str) -> str:
    """
    Return filepath unchanged if it does not exist, otherwise append _1, _2 …
    until a free name is found.
    """
    if not os.path.exists(filepath):
        return filepath
    base, ext = os.path.splitext(filepath)
    counter = 1
    while True:
        candidate = f"{base}_{counter}{ext}"
        if not os.path.exists(candidate):
            return candidate
        counter += 1


# ── Telegraph client ──────────────────────────────────────────────────────────

_telegraph_cache: list = []


def telegraph_client():
    """
    Return a cached Telegraph client, creating and registering one if needed.
    The access token is persisted in the database so it survives restarts.
    """
    if not Telegraph:
        LOGS.warning("'telegraph' package is not installed.")
        return None

    if _telegraph_cache:
        return _telegraph_cache[0]

    from .. import vexon_bot, udB

    token  = udB.get_key("_TELEGRAPH_TOKEN")
    domain = udB.get_key("GRAPH_DOMAIN") or "graph.org"
    client = Telegraph(token, domain=domain)

    if not token:
        name      = vexon_bot.full_name
        short     = name[:30]
        url       = (
            f"https://t.me/{vexon_bot.me.username}"
            if vexon_bot.me.username
            else "https://telegram.org"
        )
        try:
            client.create_account(short_name=short, author_name=name, author_url=url)
        except Exception as err:
            if "SHORT_NAME_TOO_LONG" in str(err):
                client.create_account(short_name="vexonuser", author_name=name, author_url=url)
            else:
                LOGS.exception(err)
                return None
        udB.set_key("_TELEGRAPH_TOKEN", client.get_access_token())

    _telegraph_cache.append(client)
    return client


# ── File-store retrieval ──────────────────────────────────────────────────────

async def get_stored_file(event, file_hash: str) -> None:
    """
    Look up file_hash in the file store and forward the stored message to the caller.
    """
    from .. import asst, udB

    msg_id = get_stored_msg(file_hash)
    if not msg_id:
        return

    log_ch = udB.get_key("LOG_CHANNEL")
    try:
        msg = await asst.get_messages(log_ch, ids=msg_id)
    except Exception as err:
        LOGS.warning(f"FileStore retrieve error: {err}")
        return

    if not msg:
        await asst.send_message(
            event.chat_id,
            "__Message was deleted by owner!__",
            reply_to=event.id,
        )
        return

    await asst.send_message(
        event.chat_id,
        msg.text,
        file=msg.media,
        reply_to=event.id,
    )


# ── Text translation ──────────────────────────────────────────────────────────

def translate(
    text: str,
    lang_tgt: str = "en",
    lang_src: str = "auto",
    timeout: int  = 60,
    detect: bool  = False,
) -> str | tuple[str, None]:
    """
    Translate text using Google Translate's mobile endpoint (no API key needed).

    Parameters
    ----------
    text     : Source text.
    lang_tgt : Target language code (e.g. "fa", "en").
    lang_src : Source language code; "auto" for auto-detection.
    timeout  : Request timeout in seconds.
    detect   : If True, return (translated_text, None) instead of just the text.
    """
    pattern = r'(?s)class="(?:t0|result-container)">(.*?)<'
    url     = (
        f"https://translate.google.com/m"
        f"?tl={lang_tgt}&sl={lang_src}&q={quote(text.encode('utf8'))}"
    )
    try:
        raw = requests.get(url, timeout=timeout).content.decode("utf8")
    except Exception:
        return ("", None) if detect else ""
    result = re.findall(pattern, raw)
    if not result:
        return ("", None) if detect else ""
    translated = html.unescape(result[0])
    return (translated, None) if detect else translated
