"""Exceptions raised by pyVexon."""


class DependencyMissingError(ImportError):
    """Raised when a required optional dependency is not installed."""


class RunningAsFunctionLibError(Exception):
    """Raised when pyVexon's dB is imported directly instead of as a run module."""
