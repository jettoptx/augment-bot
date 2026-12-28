# browser-use (local, attach-only)

browser-use **1.0.9** in its own venv, driving your **already-running Comet** over local CDP. No Browser Use cloud,
no Browser Use key, model = xAI/Grok. Installs under `~/.grok/browser-use/` on **WSL2 (Ubuntu)** or Linux
(from Windows, reach it with `wsl.exe -e ~/.grok/browser-use/jev-browser ...`).

## STANDING RULE (owner, 2026-12-02)
1. Never start a new browser instance (no Chromium/Chrome/Edge/Comet, no separate profile, no headless, no cloud browser).
   Only attach to the running Comet with `Browser(cdp_url="http://127.0.0.1:9222")`. If CDP is unreachable the launcher
   exits with a message. It never relaunches Comet: turning on the debug port is the owner's step.
2. Work only inside the existing **JEV** tab group (amber 'JEV' label, dark gold band, amber outline, peach eye-icon tile, far left).
   Open as many tabs as needed, only in that group. Never use ungrouped tabs.
3. If JEV is missing or closed, recreate it with the same amber styling (title `JEV`, color yellow/amber, far left, expanded).
4. Every bot tab title starts with `I · ` (e.g. `I · Example Domain`), kept when pages change titles. The user's own tabs stay unlabeled and untouched.

**Enforced by code:** attach-only launcher (no browser-launch code path exists); `Browser._attach_open_page` is disabled so
the bot never adopts the user's lone tab; the launcher refuses to open any tab until the JEV group helper is approved; `I · `
marker (botmark.py); jev-gate before every step; `BROWSER_USE_AUTO_LOGIN=false`, API key popped from env.
**Enforced by the extension (once the owner installs it):** moving bot tabs into the JEV group, recreating it, far left, expanded.
**Instruction only:** "only open tabs inside JEV" for any tool that does not use this launcher; "no sends/posts/purchases".

## Launch
```bash
~/.grok/browser-use/jev-browser --check                      # read-only: CDP up? helper approved? keys (names only)? gate?
~/.grok/browser-use/jev-browser --test                       # one bot tab -> https://example.com, expects "I · Example Domain"
~/.grok/browser-use/jev-browser --task "open example.com and report the h1"   # xAI/Grok agent
```
`jev-browser` sets `BROWSER_USE_AUTO_LOGIN=false` and unsets `BROWSER_USE_API_KEY` (without this, an interactive run with no
key opens the Browser Use login and creates a paid cloud key). The Browser Use key is never used.
Model: `ChatOpenAI("grok-4", base_url="https://api.x.ai/v1")` (override `BU_XAI_MODEL`). Key is read at run time from the `XAI_API_KEY` environment variable only; never printed or logged. Network calls:
only xAI (tokens) and the TypeSafe score (via jev-gate).

## Modes
- **Attach (the only mode):** Comet must be running with `--remote-debugging-port=9222` (127.0.0.1 only; WSL2 reaches it through mirrored networking). If Comet is ever restarted without it, the owner relaunches it with
  `comet.exe --remote-debugging-port=9222 --remote-allow-origins=*` (that is the owner's step; this setup never does it).
- There is no separate-profile mode. (A one-off Edge profile test ran before this rule; that instance was closed through its
  own CDP port and its profile dir deleted. Comet was never touched.)

## Install the JEV group helper
Source (unpacked MV3, chrome.tabs + chrome.tabGroups only, no host permissions, no network):
`browser-use/jev-group-ext/` in the plugin, or `~/.grok/browser-use/jev-group-ext/` for the legacy copy (on Windows, a copy under `%USERPROFILE%\.grok\browser-use\jev-group-ext\`).
1. In Comet open `comet://extensions` (or `chrome://extensions`), turn on **Developer mode**.
2. **Load unpacked** -> pick `%USERPROFILE%\.grok\browser-use\jev-group-ext`.
3. Tell the bot it is installed: create `.jev-group-ext-approved` in the launcher's `browser-use/` folder (legacy: `touch ~/.grok/browser-use/.jev-group-ext-approved`), or set `BU_JEV_GROUP_EXT=1`.
   This check is **advisory**: it only looks for that flag file or env var. It does not verify that the extension is really loaded in Comet.
What it does: finds the group titled `JEV` (never recolors it) or creates it (`yellow`), keeps it leftmost (after pinned tabs)
and expanded, and moves any tab whose title starts with `I · ` into it (plus anything the
launcher names via `jevSweep()` over CDP). Tabs the user opens from a JEV tab, for example with ctrl+click, are not
grouped: only bot tabs are. Caveat: CDP cannot create a tab inside a group, so a new bot tab exists
ungrouped for a fraction of a second until the extension moves it.

## Bot-tab marker
`botmark.py`: on the bot's own CDP session, `Page.addScriptToEvaluateOnNewDocument` + `Runtime.evaluate` install a
`document.title` setter guard and a `MutationObserver` that re-prefix the title. Applied only to the daemon's dedicated bot
tab (run.py) and to tabs the REPL worker itself creates (`sitecustomize.py` in the venv, active only when `BU_REPL_PORT` is
set). Never to the user's own tabs. **Status: verified live** by `--test` (see Status).

## jev-gate hook (shadow)
browser-use 1.0.9 has no before-action hook, so `jev_gate_hook.py` patches `BrowserLoop.wrap_tool_execute` before the first
`Agent.run()`. It runs `jev-gate --action X --state '{...}'` as a subprocess. The gate is found next to the plugin (`../skills/jev-hands/scripts/gate.mjs`, or under `GROK_PLUGIN_ROOT`), then at the legacy `~/.grok/bin/jev-gate`. The state is redacted before it is passed on (typed values, keys and tokens, URL query strings). The gate reads TYPESAFE_API_KEY or JEV_API_KEY
from your environment. Mapping: python cell with submit/checkout/payment/purchase/delete/
upload/stripe/payTo -> `irreversible`; any other cell (navigate, click, type, screenshot, CDP) -> `browser`; custom tools ->
`tool`. Exit 0 allow, 10 confirm (refuse + report), 20 block (refuse), 2 misconfig. **Shadow mode: the gate always exits 0; if the
gate itself errors we log it and continue only because the configured mode is shadow** (non-shadow fails closed). With `JEV_GATE_MODE=enforce` (strict), a missing key, a gate error, confirm or block all stop the step.
Log (no secrets): `~/.grok/browser-use/logs/gate.jsonl`; the gate's own log is `~/.grok/logs/jev-hands.jsonl`.

## Call chain and remote access
Grok Build harness -> `jev-hands` skill (`~/.grok/skills/jev-hands/SKILL.md`, section appended) -> `jev-browser` -> browser-use
steps -> in-process jev-gate (shadow) -> Comet over CDP 127.0.0.1:9222 (JEV group only).
`--task` is **local only**. The launcher has no remote authentication or access boundary of its own: anyone or any
agent that can run commands on this machine as this user can start it and drive the attached Comet. Do not expose it
over SSH, a network service or a remote-agent bridge without adding your own authentication and authorization.
CDP stays on loopback (`BU_CDP_URL` must be `127.0.0.1`, `localhost` or `::1` unless `BU_CDP_ALLOW_REMOTE=1`).

## Files
`run.py` launcher, `jev-browser` wrapper, `botmark.py`, `jev_gate_hook.py`, `jev-group-ext/`, `logs/gate.jsonl`, `.venv/`
(browser-use 1.0.9 only), `test-shot.png`, `.jev-group-ext-approved`.

## Status (reference install, 2026-12-02)
Installed. Published browser-use pin is **1.0.9** (PyPI and the project README). GitHub tags 1.0.10 and 1.0.11 are not on PyPI, so this venv stays on 1.0.9. Windows `browser-use` CLI is 1.0.9 (browser-harness 0.1.13), upgraded from 1.0.7.
`--check` passes: CDP `127.0.0.1:9222` reachable, helper service worker visible, approval flag set, XAI key PRESENT, Browser Use key unset, auto-login false, jev-gate shadow/allow.
`--test` passed on the open Comet: bot tab title `I · Example Domain`, title change stayed prefixed, screenshot `test-shot.png`, then that bot tab was closed. Pre-existing tabs kept the same ids, titles, and urls. The live JEV group was already Chrome red; the helper joined it and did not recolor it.
