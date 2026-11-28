"""
Miscellaneous helpers used across plugins and the startup sequence.

Provides: optional dependency imports (aiohttp, PIL, BeautifulSoup),
shared headers list, and re-exports from helper/tools.
"""

import os

from telethon.tl import types

try:
    import aiohttp
    from aiohttp import ContentTypeError
except ImportError:
    aiohttp = None
    ContentTypeError = Exception  # safe fallback so `except ContentTypeError` never crashes

try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup = None

try:
    from PIL import Image
except ImportError:
    Image = None

from pyVexon.exceptions import DependencyMissingError

from .. import run_as_module
from .._misc._wrappers import eor
from . import some_random_headers
from .helper import async_searcher
from .tools import check_filename, json_parser

if run_as_module:
    from ..dB import DEVLIST
    from ..dB._core import LIST
