"""Jev gate in front of every browser-use tool call (browser-use 1.0.9 has no before-action hook).

Patches BrowserLoop.wrap_tool_execute (browser_use.agent.loop) before the first Agent.run(). Calls
jev-gate as a subprocess (so mode / holds / logging stay in the existing gate) and NEVER calls
api.typesafe.ai itself. The gate is found next to this plugin (../skills/jev-hands/scripts/gate.mjs, or under
GROK_PLUGIN_ROOT), then at the legacy ~/.grok/bin/jev-gate / ~/.grok/skills/jev-hands/scripts/gate.mjs. The gate reads its TypeSafe key (TYPESAFE_API_KEY or JEV_API_KEY) from your environment.

Action mapping:
  python cell: irreversible words (submit/checkout/payment/purchase/delete/...) -> --action irreversible,
               everything else (navigate, click, type, screenshot, raw CDP)   -> --action browser
  custom @tools.action tool                                                   -> --action tool
Privacy: the state passed to the gate (goal, python cell code) is redacted here first: typed values and form
inputs, strings that look like keys or tokens, and URL query strings. The gate redacts again before it sends
anything to its endpoint.

Shadow mode (default): the gate always exits 0 (shadowWould is only logged). If the gate itself errors (missing binary, crash,
unparseable output, exit 2) we log it and CONTINUE only while the gate is in shadow mode; in live mode we fail closed.
Strict mode (JEV_GATE_MODE=enforce, or "gateMode": "enforce" in ~/.grok/jev-hands.json): fails closed. A missing key,
a gate error, confirm or block all stop the action.
Exit codes: 0 allow, 10 confirm, 20 block, 2 misconfig.
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import re
import subprocess
import time
from pathlib import Path
from typing import Any

HOME = Path.home()
HERE = Path(__file__).resolve().parent


def resolve_gate() -> list[str]:
    """Command prefix that runs jev-gate. Plugin-relative first, then the legacy install paths."""
    candidates: list[Path] = []
    root = os.environ.get("GROK_PLUGIN_ROOT", "").strip()
    if root:
        candidates.append(Path(root) / "skills/jev-hands/scripts/gate.mjs")
        # A git install checks out the whole repo; the plugin then sits in its plugins/joe-harness subfolder.
        candidates.append(Path(root) / "plugins/joe-harness/skills/jev-hands/scripts/gate.mjs")
    candidates.append(HERE.parent / "skills/jev-hands/scripts/gate.mjs")
    candidates.append(HOME / ".grok/bin/jev-gate")
    candidates.append(HOME / ".grok/skills/jev-hands/scripts/gate.mjs")
    for c in candidates:
        if c.is_file():
            if c.suffix == ".mjs" or not os.access(c, os.X_OK):
                return [os.environ.get("JEV_GATE_NODE", "node"), str(c)]
            return [str(c)]
    return [str(HOME / ".grok/bin/jev-gate")]  # missing: the subprocess error is handled by _allowed()


GATE = resolve_gate()
LOG = HOME / ".grok/browser-use/logs/gate.jsonl"
ALLOW, CONFIRM, BLOCK, MISCONFIG = 0, 10, 20, 2

IRREVERSIBLE_RE = re.compile(
    r"\b(checkout|payment|purchase|stripe|payto|pay_to|place_order|confirm_order|delete|transfer|unsubscribe|"
    r"upload_file|submit)\b|type_secret\s*\(|\.submit\s*\(",
    re.I,
)
HOLD_RE = re.compile(r"stripe_live|payto|pay_to|chat[_\s-]?301", re.I)


CLICK_RE = re.compile(
    r"(?:click(?:_at_xy)?|mouse\.click|Input\.dispatchMouseEvent)\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)",
    re.I,
)


# --- redaction (before anything is handed to the gate) ---------------------------------------------------------------

SENSITIVE_KEYS = {
    "text", "typed", "typed_text", "typedtext", "value", "values", "input", "inputs", "form", "form_data",
    "form_values", "form_fields", "field", "fields", "password", "passwd", "pass", "pwd", "secret", "secrets",
    "token", "tokens", "api_key", "apikey", "key", "authorization", "auth", "cookie", "cookies", "credential",
    "credentials", "otp", "pin", "cvv", "ssn", "email", "query", "param", "params", "search", "fill", "content",
    "body", "payload", "clipboard",
}
TYPED_CALL_RE = re.compile(
    r"\b((?:type_secret|insert_?text|send_keys|press_sequentially|fill|type|write|paste)\s*\()([^)]*)\)", re.I)
QUOTED_RE = re.compile(r"(['\"`])((?:\\.|(?!\1).)*)\1")
ASSIGN_RE = re.compile(
    r"\b((?:text|value|typed|input|password|passwd|pwd|secret|token|api_?key|otp|pin)\s*[:=]\s*)"
    r"(['\"`])((?:\\.|(?!\2).)*)\2", re.I)
URL_RE = re.compile(r"\b([a-z][a-z0-9+.-]*://)([^\s'\"`<>)\\\\]+)", re.I)
KEY_PREFIX_RE = re.compile(
    r"\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{8,}|\bxai-[A-Za-z0-9_-]{8,}|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}|"
    r"\bgithub_pat_[A-Za-z0-9_]{16,}|\bxox[abprs]-[A-Za-z0-9-]{8,}|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|"
    r"\bAIza[0-9A-Za-z_-]{20,}|\bglpat-[A-Za-z0-9_-]{16,}|\bnpm_[A-Za-z0-9]{20,}|\bwhsec_[A-Za-z0-9+/=]{8,}|"
    r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}|"
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)")
BEARER_RE = re.compile(r"\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}", re.I)
LONG_TOKEN_RE = re.compile(r"[A-Za-z0-9_+/=-]{24,}")


def _shannon(s: str) -> float:
    return -sum((s.count(c) / len(s)) * math.log2(s.count(c) / len(s)) for c in set(s))


def _looks_high_entropy(s: str) -> bool:
    has_alpha = bool(re.search(r"[A-Za-z]", s))
    if not (has_alpha and re.search(r"[0-9]", s)):
        return False
    if re.fullmatch(r"[0-9a-fA-F]+", s) and len(s) >= 32:
        return True
    return _shannon(s) >= 3.5


def _redact_url(m: re.Match[str]) -> str:
    scheme, rest = m.group(1), m.group(2)
    rest = re.sub(r"^[^@/?#]*@", "", rest)  # drop userinfo
    cut = min([i for i in (rest.find("?"), rest.find("#")) if i >= 0], default=-1)
    if cut >= 0:
        rest = rest[:cut] + ("?[redacted]" if rest[cut] == "?" else "#[redacted]")
    return scheme + rest


def redact_string(s: str) -> str:
    s = URL_RE.sub(_redact_url, s)
    s = TYPED_CALL_RE.sub(lambda m: m.group(1) + QUOTED_RE.sub(lambda q: q.group(1) + "[redacted]" + q.group(1), m.group(2)) + ")", s)
    s = ASSIGN_RE.sub(lambda m: m.group(1) + m.group(2) + "[redacted]" + m.group(2), s)
    s = KEY_PREFIX_RE.sub("[redacted-key]", s)
    s = BEARER_RE.sub(lambda m: m.group(1) + " [redacted-key]", s)
    s = LONG_TOKEN_RE.sub(lambda m: "[redacted-key]" if _looks_high_entropy(m.group(0)) else m.group(0), s)
    return s


def redact_state(value: Any, key: str = "") -> Any:
    if key and key.lower() in SENSITIVE_KEYS:
        if value is None or isinstance(value, (bool, int, float)):
            return value
        return "[redacted]"
    if isinstance(value, str):
        return redact_string(value)
    if isinstance(value, (list, tuple)):
        return [redact_state(v) for v in value]
    if isinstance(value, dict):
        return {k: redact_state(v, str(k)) for k, v in value.items()}
    return value


def click_coords(tool: str, args: dict[str, Any]) -> dict[str, float] | None:
    """Pull click x/y from tool args or a python cell. Returns None when absent."""
    candidates: list[Any] = [args.get("x"), args.get("clickX"), args.get("clientX")]
    y_candidates: list[Any] = [args.get("y"), args.get("clickY"), args.get("clientY")]
    coord = args.get("coordinate") or args.get("coordinates") or args.get("position")
    if isinstance(coord, (list, tuple)) and len(coord) >= 2:
        candidates.append(coord[0])
        y_candidates.append(coord[1])
    elif isinstance(coord, dict):
        candidates.append(coord.get("x"))
        y_candidates.append(coord.get("y"))
    for x_raw, y_raw in zip(candidates, y_candidates):
        try:
            x = float(x_raw)
            y = float(y_raw)
        except (TypeError, ValueError):
            continue
        if x == x and y == y:
            return {"x": x, "y": y}
    blob = str(args.get("code") or "") if tool == "python" else json.dumps(args, default=str)
    match = CLICK_RE.search(blob)
    if not match:
        return None
    return {"x": float(match.group(1)), "y": float(match.group(2))}


def classify(tool: str, args: dict[str, Any]) -> str:
    if tool == "python":
        code = str(args.get("code") or "")
        return "irreversible" if (IRREVERSIBLE_RE.search(code) or HOLD_RE.search(code)) else "browser"
    blob = json.dumps({"tool": tool, "args": args}, default=str)
    return "irreversible" if (IRREVERSIBLE_RE.search(blob) or HOLD_RE.search(blob)) else "tool"


def _gate_env() -> dict[str, str]:
    # The gate reads TYPESAFE_API_KEY / JEV_API_KEY from the inherited environment; nothing is read from a key file.
    return dict(os.environ)


def _log(row: dict[str, Any]) -> None:
    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a") as f:
            f.write(json.dumps({"ts": time.strftime("%Y-%m-%dT%H:%M:%S%z"), **row}) + "\n")
    except OSError:
        pass


def gate_sync(action: str, state: dict[str, Any], label: str = "") -> dict[str, Any]:
    """Run jev-gate once. Returns {'exit', 'verdict', 'reason', 'mode', 'shadowWould', 'error'}; never raises."""
    res: dict[str, Any] = {"action": action, "label": label}
    try:
        p = subprocess.run(
            [*GATE, "--action", action, "--state", json.dumps(redact_state(state), default=str)],
            capture_output=True, text=True, timeout=30, env=_gate_env(),
        )
        res["exit"] = p.returncode
        try:
            out = json.loads(p.stdout.strip().splitlines()[-1]) if p.stdout.strip() else {}
        except (json.JSONDecodeError, IndexError):
            out = {}
            res["error"] = "unparseable_gate_output"
        for k in ("mode", "verdict", "reason", "shadowWould"):
            res[k] = out.get(k)
        if out.get("lastErr"):
            res["lastErr"] = str(out["lastErr"])[:200]
    except Exception as e:  # missing node, timeout, ...
        res.update(exit=None, error=f"{type(e).__name__}: {str(e)[:200]}")
    _log(res)
    return res


def _configured_mode() -> str:
    gate_mode = os.environ.get("JEV_GATE_MODE", "").strip().lower()
    if gate_mode:
        return gate_mode
    m = os.environ.get("JEV_HANDS_MODE", "").strip().lower()
    if m:
        return m
    try:
        cfg = json.loads((HOME / ".grok/jev-hands.json").read_text())
        if str(cfg.get("gateMode", "")).strip().lower() == "enforce":
            return "enforce"
        return str(cfg.get("mode", "shadow")).lower()
    except Exception:
        return "shadow"


def _allowed(res: dict[str, Any]) -> tuple[bool, str]:
    code = res.get("exit")
    if code == ALLOW and not res.get("error"):
        return True, ""
    if code == CONFIRM:
        return False, res.get("reason") or "needs owner confirmation"
    if code == BLOCK:
        return False, res.get("reason") or "blocked by Jev"
    # gate error (no binary, crash, unparseable output, exit 2): continue only because the gate is in shadow mode.
    # enforce (strict), live and any other non-shadow mode fail closed.
    if _configured_mode() == "shadow":
        return True, ""
    return False, "Jev gate error in non-shadow mode"


def install_jev_wrap() -> None:
    """Patch BrowserLoop.wrap_tool_execute. Call once, before Agent.run()."""
    from browser_use.agent.loop import BrowserLoop

    original = BrowserLoop.wrap_tool_execute

    async def gated(self, ctx, *, call, tool_def, args, handler):
        if getattr(getattr(ctx, "deps", None), "finalizing", False) and getattr(tool_def, "kind", None) == "function":
            return await original(self, ctx, call=call, tool_def=tool_def, args=args, handler=handler)
        tool = getattr(call, "tool_name", "tool")
        a = args if isinstance(args, dict) else {"value": args}
        action = classify(tool, a)
        state = {"goal": os.environ.get("JEV_BROWSER_GOAL", ""), "tool": tool}
        if tool == "python":
            state["code"] = str(a.get("code") or "")[:2000]
        coords = click_coords(tool, a)
        if coords:
            state["x"] = coords["x"]
            state["y"] = coords["y"]
        res = await asyncio.to_thread(gate_sync, action, state, tool)
        ok, why = _allowed(res)
        if not ok:
            msg = f"Not run: {why}. Do not try to get around it."
            if tool == "python":
                return [msg]
            try:
                from browser_use import ActionResult
                return ActionResult(error=msg)
            except Exception:
                return msg
        return await original(self, ctx, call=call, tool_def=tool_def, args=args, handler=handler)

    BrowserLoop.wrap_tool_execute = gated  # type: ignore[method-assign]
