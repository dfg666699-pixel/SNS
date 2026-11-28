"""
KeyManager — a thin wrapper around udB for managing list/dict keys.
"""

from .. import udB


class KeyManager:
    """Manage a single Redis/DB key that holds a list or dict."""

    def __init__(self, key: str, cast=None) -> None:
        self._key = key
        self._cast = cast

    def get(self):
        """Return the current value, coercing to self._cast if needed."""
        data = udB.get_key(self._key)
        if self._cast and not isinstance(data, self._cast):
            return [data] if self._cast is list else self._cast(data)
        return data if data is not None else (self._cast() if callable(self._cast) else self._cast)

    def get_child(self, key):
        """Return a specific key from a dict value, or None if missing."""
        data = self.get()
        if not isinstance(data, dict):
            return None
        return data.get(key)

    def count(self) -> int:
        """Return the number of items in the stored collection."""
        data = self.get()
        return len(data) if data is not None else 0

    def add(self, item) -> None:
        """Add an item to the stored list or update a dict key."""
        content = self.get()
        if content is None and callable(type(item)):
            content = type(item)()
        if isinstance(content, dict) and isinstance(item, dict):
            content.update(item)
        elif isinstance(content, list) and item not in content:
            content.append(item)
        else:
            return
        udB.set_key(self._key, content)

    def remove(self, item) -> None:
        """Remove an item from the stored list or dict."""
        content = self.get()
        if isinstance(content, list) and item in content:
            content.remove(item)
        elif isinstance(content, dict) and item in content:
            del content[item]
        else:
            return
        udB.set_key(self._key, content)

    def contains(self, item) -> bool:
        """Return True if item exists in the stored collection."""
        return item in (self.get() or [])
