"""
In-memory registries shared across all plugins.

PLUGINS : list  — loaded official plugin names
HELP    : dict  — {category: {plugin_name: docstring}}
LIST    : dict  — {plugin_name: [pattern_strings]}
"""

PLUGINS: list = []
HELP:    dict = {}
LIST:    dict = {}
