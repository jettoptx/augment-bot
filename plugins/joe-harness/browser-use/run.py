#!/usr/bin/env python
"""Local browser-use 1.0.9 (WSL2 / Linux). No Browser Use cloud, no Browser Use key, model = xAI/Grok.

  run.py --check                     # read-only status: CDP up? group helper approved? keys (names only)? gate mode?
  run.py --test                      # no-LLM self test: one bot tab -> example.com, checks 'I · ' title, screenshot
  run.py --task "open example.com and tell me the h1"     # agent run (xAI/Grok), jev-gate before every tool call

RULE (owner, 2026-12-02): ATTACH ONLY to the running Comet via Browser(cdp_url=...). Never start a browser instance.
Bot tabs live ONLY in the amber 'JEV' tab group; this launcher refuses to open any tab until the JEV group helper
extension is approved (see README). Never relaunches Comet; the debug port is the owner's step.
See README.md.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

# --- cloud lockout: must be set before browser_use is imported -------------------------------------------------------
os.environ["BROWSER_USE_AUTO_LOGIN"] = "false"   # never open the Browser Use login / mint a paid cloud key
os.environ.pop("BROWSER_USE_API_KEY", None)       # stays unset (stored only, never used)
os.environ["ANONYMIZED_TELEMETRY"] = "false"
os.environ["BH_TELEMETRY"] = "0"

CDP_URL = os.environ.get("BU_CDP_URL", "http://127.0.0.1:9222")          # Comet's debug port (loopback only)
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def require_loopback_cdp(url: str) -> str:
    """CDP gives full control of the browser, so BU_CDP_URL must point at loopback unless the owner opts in."""
    from urllib.parse import urlparse
    host = (urlparse(url).hostname or "").lower()
    if host in LOOPBACK_HOSTS or os.environ.get("BU_CDP_ALLOW_REMOTE", "").strip() == "1":
        return url
    raise SystemExit(
        f"Refusing BU_CDP_URL={url!r}: CDP must be loopback (127.0.0.1, localhost or ::1). "
        "Set BU_CDP_ALLOW_REMOTE=1 only if you deliberately want a remote CDP endpoint.")


require_loopback_cdp(CDP_URL)
GROUP_FLAG = HERE / ".jev-group-ext-approved"   # the owner creates it after loading jev-group-ext into Comet
XAI_BASE_URL = "https://api.x.ai/v1"
DEFAULT_MODEL = os.environ.get("BU_XAI_MODEL", "grok-4")


# --- helpers ---------------------------------------------------------------------------------------------------------
def load_xai_key() -> str:
    """XAI_API_KEY from your environment only. Never printed or logged."""
    k = os.environ.get("XAI_API_KEY", "").strip()
    if k:
        return k
    raise SystemExit("XAI_API_KEY not found (set XAI_API_KEY in your environment)")


def http_json(url: str, timeout: float = 3.0):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return json.loads(r.read().decode())


def cdp_up(base: str) -> bool:
    try:
        http_json(base.rstrip("/") + "/json/version", 2)
        return True
    except Exception:
        return False


def list_pages(base: str) -> list[dict]:
    return [
        {"id": t["id"], "title": t.get("title", ""), "url": t.get("url", "")}
        for t in http_json(base.rstrip("/") + "/json/list") if t.get("type") == "page"
    ]


def group_helper_approved() -> bool:
    return GROUP_FLAG.exists() or os.environ.get("BU_JEV_GROUP_EXT") == "1"


def require_attach_and_group() -> str:
    """Exit with a clear message instead of ever opening an ungrouped tab or starting a browser."""
    if not cdp_up(CDP_URL):
        raise SystemExit(
            f"Comet's CDP is not reachable at {CDP_URL}. Not starting any browser. Turning on the debug port is the owner's step: "
            "relaunch Comet with --remote-debugging-port=9222 (see README). Exiting.")
    if not group_helper_approved():
        raise SystemExit(
            "Refusing to open a tab: bot tabs may only live in the amber JEV tab group, and the JEV group helper "
            "extension (jev-group-ext) is not marked as installed in Comet. The owner installs it (README, 'Install the JEV "
            f"group helper'), then `touch {GROUP_FLAG}`. No tab was opened.")
    return CDP_URL


def claim_group(base: str) -> None:
    """Best effort: ask the helper's service worker to group every 'I · ' tab now (it also reacts to title changes)."""
    try:
        import websockets.sync.client as wsc
        for t in http_json(base.rstrip("/") + "/json/list"):
            if t.get("type") == "service_worker" and "jev-group-sw" in t.get("url", ""):
                with wsc.connect(t["webSocketDebuggerUrl"], open_timeout=5) as ws:
                    ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate",
                                        "params": {"expression": "globalThis.jevSweep()", "awaitPromise": True}}))
                    ws.recv(timeout=5)
                return
    except Exception as e:
        print(f"[warn] could not ping JEV group helper: {type(e).__name__}", file=sys.stderr)


def check() -> int:
    up = cdp_up(CDP_URL)
    print(f"CDP {CDP_URL}: {'REACHABLE' if up else 'NOT reachable (owner: relaunch Comet with --remote-debugging-port=9222)'}")
    if up:
        pages = list_pages(CDP_URL)
        helper = any(t.get("type") == "service_worker" and "jev-group-sw" in t.get("url", "")
                     for t in http_json(CDP_URL.rstrip("/") + "/json/list"))
        print(f"page tabs: {len(pages)}; JEV helper service worker visible now: {helper} (it may be idle)")
    print(f"JEV group helper approved flag: {group_helper_approved()} ({GROUP_FLAG})")
    for n in ("XAI_API_KEY", "BROWSER_USE_API_KEY"):
        try:
            present = bool(load_xai_key()) if n == "XAI_API_KEY" else bool(os.environ.get(n))
        except SystemExit:
            present = False
        print(f"{n}: {'PRESENT' if present else 'MISSING'}")
    print(f"BROWSER_USE_AUTO_LOGIN={os.environ.get('BROWSER_USE_AUTO_LOGIN')}")
    from jev_gate_hook import gate_sync, _configured_mode
    g = gate_sync("browser", {"tool": "check"}, "check")
    print(f"jev-gate: configured_mode={_configured_mode()} exit={g.get('exit')} mode={g.get('mode')} verdict={g.get('verdict')} "
          f"shadowWould={g.get('shadowWould')} error={g.get('error')}")
    return 0


def patch_browser_use():
    """Safety patches: (1) never adopt the user's only open page as the agent tab; (2) mark the daemon's tab 'I · '."""
    from browser_use.browser.browser import Browser, _daemon_cdp, _daemon_request
    import botmark

    Browser._attach_open_page = lambda self: None  # browser-use may attach a lone existing page: forbid that.

    orig = Browser._start_locked
    marked: set[str] = set()

    async def start_and_mark(self, *a, **kw):
        env = await orig(self, *a, **kw)
        try:
            name = self.name
            if name:
                tid = _daemon_request(name, {"meta": "current_tab"}, timeout=10)["targetId"]
                if (name, tid) not in marked:
                    sid = _daemon_cdp(name, "Target.attachToTarget", targetId=tid, flatten=True)["sessionId"]
                    botmark.mark_session(lambda m, s, **p: _daemon_cdp(name, m, s, **p), sid)
                    marked.add((name, tid))
        except Exception as e:
            print(f"[warn] bot-tab marker failed on daemon tab: {type(e).__name__}", file=sys.stderr)
        return env

    Browser._start_locked = start_and_mark


def make_browser(base: str):
    from browser_use import Browser
    return Browser(cdp_url=base, keep_alive=False)


# --- self test (no LLM) ----------------------------------------------------------------------------------------------
async def self_test(base: str, shot: Path) -> int:
    from browser_use.browser.browser import _daemon_cdp, _daemon_request
    from jev_gate_hook import gate_sync

    claim_group(base)
    before = list_pages(base)
    print(f"[test] pre-existing tabs BEFORE: {len(before)}")
    for t in before:
        print(f"   - {t['id'][:8]}  {t['title'][:70]!r}")
    g = gate_sync("browser", {"tool": "self_test", "step": "attach"}, "self_test.attach")
    print(f"[test] jev-gate(attach): exit={g.get('exit')} mode={g.get('mode')} verdict={g.get('verdict')} "
          f"reason={g.get('reason')} shadowWould={g.get('shadowWould')} error={g.get('error')}")
    patch_browser_use()
    br = make_browser(base)
    await br.start()
    claim_group(base)
    name = br.name
    bot_tab = _daemon_request(name, {"meta": "current_tab"})["targetId"]
    ok = True
    try:
        g = gate_sync("browser", {"tool": "self_test", "step": "navigate", "url": "https://example.com"}, "self_test.navigate")
        print(f"[test] jev-gate(navigate): exit={g.get('exit')} verdict={g.get('verdict')} shadowWould={g.get('shadowWould')} error={g.get('error')}")
        _daemon_cdp(name, "Page.navigate", url="https://example.com")
        for _ in range(40):
            time.sleep(0.25)
            t = next((p for p in list_pages(base) if p["id"] == bot_tab), None)
            if t and t["url"].startswith("https://example.com") and "Example" in t["title"]:
                break
        title = t["title"] if t else None
        print(f"[test] bot tab title via CDP (/json/list): {title!r}")
        js = _daemon_cdp(name, "Runtime.evaluate", expression="document.title", returnByValue=True)["result"]["value"]
        print(f"[test] bot tab document.title: {js!r}")
        ok &= title == "I \u00b7 Example Domain"
        # title-change survival
        gate_sync("browser", {"tool": "self_test", "step": "retitle"}, "self_test.retitle")
        _daemon_cdp(name, "Runtime.evaluate", expression="document.title='Changed by page'")
        time.sleep(0.5)
        t2 = next((p for p in list_pages(base) if p["id"] == bot_tab), {}).get("title")
        print(f"[test] after page set title: {t2!r}")
        ok &= t2 == "I \u00b7 Changed by page"
        gate_sync("browser", {"tool": "self_test", "step": "screenshot"}, "self_test.screenshot")
        import base64
        data = _daemon_cdp(name, "Page.captureScreenshot", format="png")["data"]
        shot.write_bytes(base64.b64decode(data))
        print(f"[test] screenshot: {shot} ({shot.stat().st_size} bytes)")
    finally:
        await br.stop()
        try:
            urllib.request.urlopen(base.rstrip("/") + f"/json/close/{bot_tab}", timeout=5).read()  # only the bot tab
        except Exception as e:
            print(f"[warn] closing bot tab: {e}")
        time.sleep(1)
    after = list_pages(base)
    print(f"[test] pre-existing tabs AFTER: {len(after)}")
    for t in after:
        print(f"   - {t['id'][:8]}  {t['title'][:70]!r}")
    b = {t["id"]: t for t in before}
    a = {t["id"]: t for t in after}
    # The user's tabs: unchanged ids, titles and urls ("before" tabs are those that existed before the bot started)
    same = all(i in a and a[i]["title"] == b[i]["title"] and a[i]["url"] == b[i]["url"] for i in b)
    extra = [t for i, t in a.items() if i not in b]
    print(f"[test] pre-existing tabs unchanged (same ids/titles/urls): {same}; new tabs left over: {len(extra)}")
    print(f"[test] RESULT: {'PASS' if ok and same else 'CHECK'}")
    return 0 if ok and same else 1


# --- agent run -------------------------------------------------------------------------------------------------------
async def agent_run(base: str, task: str, model: str) -> int:
    from browser_use import Agent, ChatOpenAI
    from jev_gate_hook import install_jev_wrap
    patch_browser_use()
    install_jev_wrap()
    os.environ.setdefault("JEV_BROWSER_GOAL", task[:300])
    llm = ChatOpenAI(model, api_key=load_xai_key(), base_url=XAI_BASE_URL)
    br = make_browser(base)
    agent = Agent(task, llm=llm, browser=br)
    res = await agent.run()
    print(res.final_result() if hasattr(res, "final_result") else res)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--test", action="store_true")
    ap.add_argument("--task")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--shot", default=str(HERE / "test-shot.png"))
    a = ap.parse_args()
    if a.check:
        return check()
    base = require_attach_and_group()
    print(f"[run] attach to Comet over CDP {base} (JEV group only)")
    if a.test:
        return asyncio.run(self_test(base, Path(a.shot)))
    if a.task:
        return asyncio.run(agent_run(base, a.task, a.model))
    ap.error("give --check, --test or --task")
    return 2


if __name__ == "__main__":
    sys.exit(main())
