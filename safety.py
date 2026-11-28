# pyVexon/fns/safety.py — malicious-code pattern detection for plugin installation & eval
#
# This module provides KEEP_SAFE class that holds a list of dangerous
# regex patterns to block malicious code from being installed/executed.


class KEEP_SAFE:
    """Holds patterns that detect potentially malicious code in plugins/eval."""

    All = [
        # ── System-level dangers ──────────────────────────────────────────
        r"os\.system\s*\(",
        r"subprocess\.(Popen|run|call|check_output|check_call)\s*\(",
        r"__import__\s*\(\s*['\"]os['\"]\s*\)",
        r"__import__\s*\(\s*['\"]subprocess['\"]\s*\)",
        r"import\s+shlex",
        r"pty\.spawn",
        r"commands\.(getoutput|getstatusoutput)",
        # ── File-system dangers ───────────────────────────────────────────
        r"open\s*\(\s*['\"]\/etc\/",
        r"open\s*\(\s*['\"]\/proc\/",
        r"open\s*\(\s*['\"]\/root\/",
        r"shutil\.rmtree\s*\(\s*['\"]\/",
        r"os\.remove\s*\(\s*['\"]\/",
        # ── Network dangers ───────────────────────────────────────────────
        r"socket\.socket\s*\(",
        r"reverse\s+shell",
        r"nc\s+-l",
        r"bash\s+-i",
        r"/dev/tcp/",
        r"/dev/udp/",
        # ── Data exfiltration ─────────────────────────────────────────────
        r"requests\.(post|get)\s*\(\s*['\"]http",
        r"aiohttp.*post.*session",
        r"urllib\.request\.urlopen\s*\(\s*['\"]http",
        # ── Telegram-specific dangers ─────────────────────────────────────
        r"send_file\s*\(\s*['\"]\/etc\/",
        r"StringSession\s*\(\s*['\"]",
        r"export_session",
        r"\.session\b.*open",
        # ── Eval/exec dangers ─────────────────────────────────────────────
        r"eval\s*\(\s*input",
        r"exec\s*\(\s*input",
        r"compile\s*\(\s*input",
        # ── Token/credential theft ────────────────────────────────────────
        r"api_id\s*=\s*\d{5,}",
        r"api_hash\s*=\s*['\"][a-f0-9]{30,}['\"]",
        r"bot_token\s*=\s*['\"]\d{5,}['\"]",
        r"REDIS_URL\s*=\s*['\"]redis",
        r"MONGO_URI\s*=\s*['\"]mongodb",
        # ── Self-modification ─────────────────────────────────────────────
        r"__import__\s*\(\s*['\"]sys['\"]\s*\)\.exit",
        r"os\._exit",
        r"sys\.exit\s*\(\s*0\s*\)",
    ]