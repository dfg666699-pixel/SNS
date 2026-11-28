"""
Low-level environment helpers applied before the logger is set up.
"""


def _fix_logging(handler_class) -> None:
    """
    Patch a logging FileHandler so it works correctly on Python < 3.10.
    Some environments override the built-in `open`, which breaks the handler.
    """
    _real_open = open

    def _patched_open(self):
        return _real_open(self.baseFilename, self.mode)

    handler_class._builtin_open = _real_open
    setattr(handler_class, "_open", _patched_open)


def _ask_input() -> None:
    """
    Disable the built-in `input()` so the bot never blocks waiting for
    terminal input on headless platforms (Railway, VPS, Docker, etc.).
    """
    def _no_input(*args, **kwargs):
        raise EOFError(f"input() called with args={args}, kwargs={kwargs}")

    if isinstance(__builtins__, dict):
        __builtins__["input"] = _no_input
    else:
        import builtins
        builtins.input = _no_input
