"""
Lightweight file-store backed by the database.

Maps a short hash → Telegram message ID so files can be
retrieved later without re-uploading.
"""

from .. import udB

_KEY = "FILE_STORE"


def _load() -> dict:
    """Return the full file-store dict from the database."""
    return udB.get_key(_KEY) or {}


def _save(data: dict) -> None:
    udB.set_key(_KEY, data)


def store_msg(file_hash: str, msg_id: int) -> None:
    """Persist a mapping of file_hash → msg_id."""
    try:
        store = _load()
        store[file_hash] = msg_id
        _save(store)
    except Exception:
        pass


def get_stored_msg(file_hash: str) -> int | None:
    """Return the message ID for the given hash, or None if not found."""
    return _load().get(file_hash)


def get_stored() -> dict:
    """Return the full store as a dict."""
    return _load()


def list_all_stored_msgs() -> list[str]:
    """Return all stored file hashes."""
    return list(_load().keys())


def del_stored(file_hash: str) -> None:
    """Remove a file hash from the store."""
    try:
        store = _load()
        store.pop(file_hash, None)
        _save(store)
    except Exception:
        pass
