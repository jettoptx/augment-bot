# joe-harness

The Joe harness packaged as a Grok Build / Cursor plugin.

## What it is

Three pieces that work together:

1. **JEV hands gate** (`skills/jev-hands/`): a skill plus `scripts/gate.mjs` (`jev-gate`). Before browser,
   research, spawn or irreversible actions it asks TypeSafe Jev (Choice / Score / Noul) and returns allow, confirm
   or block. It defaults to **shadow mode**: it logs what it would decide and never blocks. Keep it in shadow mode
   unless the owner decides otherwise.
2. **browser-use for Comet** (`browser-use/`): a local browser-use 1.0.9 launcher (`jev-browser` / `run.py`) that
   only attaches to an already-running Comet over local CDP (`127.0.0.1:9222`) and never starts a browser. Bot tabs
   get an `I · ` title prefix (`botmark.py`) and are kept in the amber **JEV** tab group by the unpacked MV3 helper
   `jev-group-ext/`. `jev_gate_hook.py` runs `jev-gate` before every browser-use tool call.
3. **Rules** (`rules/`): `AGENTS.md` (Grok Build global rules) and `jev-comet-group.mdc` (Cursor rule): attach only,
   JEV group only, `I · ` bot tabs, no sends/posts/purchases without the owner's OK.

The harness as a whole also uses **NOCA**, the NVIDIA open-source agent tool, as its controller layer. The NOCA
install, and the eye-tracking / computer-vision components, are **separate and private**. They are not included in
this plugin and are not needed to use the gate, the launcher or the rules.

## Install

1. Copy the skill:
   ```bash
   mkdir -p ~/.grok/skills ~/.grok/bin
   cp -r plugins/joe-harness/skills/jev-hands ~/.grok/skills/
   ln -sf ~/.grok/skills/jev-hands/scripts/gate.mjs ~/.grok/bin/jev-gate
   chmod +x ~/.grok/skills/jev-hands/scripts/gate.mjs
   ```
2. Copy browser-use and create its venv:
   ```bash
   cp -r plugins/joe-harness/browser-use ~/.grok/browser-use
   cd ~/.grok/browser-use
   python3 -m venv .venv && .venv/bin/pip install "browser-use==1.0.9"
   chmod +x jev-browser run.py
   ```
3. Rules (optional): merge `rules/AGENTS.md` into `~/.grok/AGENTS.md`, and copy `rules/jev-comet-group.mdc`
   into `~/.cursor/rules/`.
4. Keys come from your environment only: `TYPESAFE_API_KEY` or `JEV_API_KEY` for the gate, and `XAI_API_KEY`
   for agent runs (`--task`). No key files are read. Never commit keys.
5. The owner starts Comet with `--remote-debugging-port=9222`, loads `jev-group-ext/` unpacked in Comet, then runs
   `touch ~/.grok/browser-use/.jev-group-ext-approved`.
6. Check: `~/.grok/browser-use/jev-browser --check`, then `--test`.

Or install the folder as a plugin from this repository through your Grok Build / Cursor plugin manager; the skill
and rules load from the manifest, and step 2 is still needed for the browser-use venv.

## WSL2 notes

- Run everything inside WSL2 (Ubuntu). Comet runs on Windows, so WSL2 must reach `127.0.0.1:9222` on the Windows
  side; mirrored networking (`networkingMode=mirrored` in `.wslconfig`) makes loopback shared. Changing
  `.wslconfig` is the owner's decision.
- From Windows, call the launcher with `wsl.exe -e ~/.grok/browser-use/jev-browser --check`.
- Keep the venv on the Linux filesystem, not under `/mnt/c`, for speed.
- Node 20+ is needed for `gate.mjs`.
