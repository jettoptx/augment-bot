"""Jev gate in front of every browser-use tool call (browser-use 1.0.9 has no before-action hook).

Patches BrowserLoop.wrap_tool_execute (browser_use.agent.loop) before the first Agent.run(). Calls
~/.grok/bin/jev-gate as a subprocess (so mode / holds / logging stay in the existing gate) and NEVER calls
api.typesafe.ai itself. The gate reads its TypeSafe key (TYPESAFE_API_KEY or JEV_API_KEY) from your environment.

Action mapping:
  python cell: irreversible words (submit/checkout/payment/purchase/delete/...) -> --action irreversible,
               everything else (navigate, click, type, screenshot, raw CDP)   -> --action browser
  custom @tools.action tool                                                   -> --action tool
Shadow mode: the gate always exits 0 (shadowWould is only logged). If the gate itself errors (missing binary, crash,
unparseable output, exit 2) we log it and CONTINUE only while the gate is in shadow mode; in live mode we fail closed.
Exit codes: 0 allow, 10 confirm, 20 block, 2 misconfig.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import subprocess
import time
from pathlib import Path
from typing import Any

HOME = Path.home()
GATE = str(HOME / ".grok/bin/jev-gate")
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
            [GATE, "--action", action, "--state", json.dumps(state, default=str)],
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
    m = os.environ.get("JEV_HANDS_MODE", "").strip().lower()
    if m:
        return m
    try:
        return str(json.loads((HOME / ".grok/jev-hands.json").read_text()).get("mode", "shadow")).lower()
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
    # gate error (no binary, crash, unparseable output, exit 2): continue only because the gate is in shadow mode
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
