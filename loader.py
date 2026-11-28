"""
Loader — discovers and imports .py files from a directory or a single file.

Usage
-----
    Loader("pyVexon/_misc/start.py").load(log=False) # load a single file
    Loader(path="some/dir", key="Key").load(...)     # load a directory
"""

import contextlib
import glob
import os
from importlib import import_module
from logging import Logger

from . import LOGS
from .fns.tools import get_all_files


class Loader:
    """Discovers and imports .py files from a directory or a single file."""

    def __init__(
        self,
        path: str = "",
        key: str  = "Plugins",
        logger: Logger = LOGS,
    ) -> None:
        self.path     = path
        self.key      = key
        self._logger  = logger

    def load(
        self,
        log: bool        = True,
        func             = import_module,
        include: list    = None,
        exclude: list    = None,
        after_load       = None,
        load_all: bool   = False,
    ) -> None:
        """
        Discover and import files, then call after_load for each.

        Parameters
        ----------
        log        : Whether to log the loading summary.
        func       : Import callable (default: importlib.import_module).
        include    : Whitelist of plugin names to load.
        exclude    : Blacklist of plugin names to skip.
        after_load : Optional callable(loader, module, plugin_name).
        load_all   : If True, recurse into subdirectories.
        """
        files = self._discover(include, exclude, load_all)

        if log and not os.path.isfile(self.path):
            self._logger.info(f"• Loading {self.key} plugins ({len(files)} files) •")

        for plugin_path in sorted(files):
            module_name = plugin_path
            if func is import_module:
                module_name = (
                    plugin_path.replace(".py", "")
                               .replace("/",  ".")
                               .replace("\\", ".")
                )

            try:
                mod = func(module_name)
            except ModuleNotFoundError as err:
                self._logger.error(f"[{plugin_path}] missing dependency: {err.name!r}")
                continue
            except Exception as exc:
                self._logger.error(f"[{plugin_path}] failed to load:")
                self._logger.exception(exc)
                continue

            if os.path.isfile(self.path) and log:
                self._logger.info(f"Loaded {plugin_path}")

            if callable(after_load):
                short_name = (
                    module_name.split(".")[-1]
                    if func is import_module
                    else plugin_path
                )
                after_load(self, mod, plugin_name=short_name)

    # ── Private helpers ────────────────────────────────────────────────────────

    def _discover(
        self,
        include: list | None,
        exclude: list | None,
        load_all: bool,
    ) -> list[str]:
        """Return the list of .py file paths to be loaded."""
        if os.path.isfile(self.path):
            return [self.path]

        if include:
            if self._logger:
                self._logger.info("Including only: " + " • ".join(include))
            # Always load private (_) files first, then the explicit list
            files = glob.glob(f"{self.path}/_*.py")
            for name in include:
                candidate = f"{self.path}/{name}.py"
                if os.path.exists(candidate):
                    files.append(candidate)
            return files

        files = (
            get_all_files(self.path, ".py")
            if load_all
            else glob.glob(f"{self.path}/*.py")
        )

        if exclude:
            for name in exclude:
                if not name.startswith("_"):
                    with contextlib.suppress(ValueError):
                        files.remove(f"{self.path}/{name}.py")

        return files
