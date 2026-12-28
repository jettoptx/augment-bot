# joe-harness

The Joe harness packaged as a Grok Build / Cursor plugin.

## What it is

Three pieces that work together:

1. **JEV hands gate** (`skills/jev-hands/`): a skill plus `scripts/gate.mjs` (`jev-gate`). Before browser,
   research, spawn or irreversible actions it asks TypeSafe Jev (Choice / Score / Noul) and returns allow, confirm
   or block. It defaults to **shadow mode**: it logs what it would decide and never blocks. Keep it in shadow mode
   unless the owner decides otherwise. An opt-in strict mode (`JEV_GATE_MODE=enforce`) fails closed; see
   "Gate modes" below.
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

Or install it as a Grok Build plugin:

```bash
grok plugin install 'jettoptx/augment-bot@plugin/joe-harness#plugins/joe-harness' --trust
```

Once this branch is merged into `main`, the ref can be dropped:
`grok plugin install 'jettoptx/augment-bot#plugins/joe-harness' --trust`.

A plugin install checks out the repository under `$GROK_HOME/installed-plugins/joe-harness-<hash>/` (usually
`~/.grok/installed-plugins/`), and the plugin files are in its `plugins/joe-harness/` subfolder, so the plugin root is
`~/.grok/installed-plugins/joe-harness-<hash>/plugins/joe-harness/`. The skill loads from the manifest. The browser-use launcher and the gate hook find
the gate and `run.py` relative to their own location, so they work from the plugin folder as well as from the
legacy `~/.grok/` paths. Step 2 (the browser-use venv) is still needed: create `.venv` inside the plugin's
`browser-use/` folder, or keep a legacy `~/.grok/browser-use/.venv`, which the launcher falls back to.

Grok plugins have no rules component, so the install does **not** load `rules/`. Merge them by hand (step 3):

```bash
PLUGIN_DIR="$(ls -d ~/.grok/installed-plugins/joe-harness-*/plugins/joe-harness | head -n 1)"   # or plugins/joe-harness in a clone
mkdir -p ~/.grok ~/.cursor/rules
cat "$PLUGIN_DIR/rules/AGENTS.md" >> ~/.grok/AGENTS.md
cp "$PLUGIN_DIR/rules/jev-comet-group.mdc" ~/.cursor/rules/    # Cursor only
```

## Gate flow

Browser-use tool calls go through `jev_gate_hook.py`; other gated actions (browser, research, spawn, irreversible) call `gate.mjs` directly. The gate asks TypeSafe Jev and turns the answer into allow, confirm, or block. An allowed browser-use step then runs in the attach-only launcher, in the amber JEV tab group in Comet.

```mermaid
flowchart LR
  buCall["browser-use tool call"]
  hook["jev_gate_hook.py"]
  action["other gated action: browser, research, spawn, irreversible"]
  gate["gate.mjs (jev-gate)"]
  jev["TypeSafe Jev: api.typesafe.ai/v1/systemone"]
  verdict{"verdict"}
  allow["allow: run the step"]
  confirm["confirm: ask the owner"]
  block["block: stop the step"]
  launcher["browser-use launcher (attach-only)"]
  comet["Comet: amber JEV tab group"]

  buCall --> hook --> gate
  action --> gate
  gate --> jev --> verdict
  verdict --> allow
  verdict --> confirm
  verdict --> block
  allow --> launcher --> comet
```

In shadow mode the verdict is only logged.

## Gate modes

| Mode | How to set it | Behavior |
| --- | --- | --- |
| `shadow` (default) | nothing, or `JEV_HANDS_MODE=shadow` | Asks Jev when a key is present and logs `shadowWould`. **Never blocks.** |
| `live` | `JEV_HANDS_MODE=live` | Acts on the verdict: confirm exits 10, block exits 20, a missing key exits 2, other gate errors block. |
| `enforce` (strict, opt-in) | `JEV_GATE_MODE=enforce`, or `"gateMode": "enforce"` in `~/.grok/jev-hands.json` | Fails closed. A missing key, a bad or insecure endpoint, a gate or network error, confirm, or block all stop the action. Overrides `JEV_HANDS_MODE`. |
| `off` | `JEV_HANDS_MODE=off` | Skips Jev and allows. Emergency bypass; it is logged. |

**Read this before relying on the gate:** in the default shadow mode, **if no key is set, or if the gate errors
(no network, bad response, missing `node`, crash), every action is allowed.** Shadow mode only records what it
would have decided. With no key or a gate error, an `irreversible` action is logged as a would-be `confirm`.
The browser-use hook follows the same rule: it continues after a gate error only in shadow mode. Use
`JEV_GATE_MODE=enforce` if an unavailable gate must stop actions.

## Privacy and data flow

- **What is sent.** When a key is set and the mode is not `off`, `gate.mjs` sends the action name (`browser`,
  `research`, `spawn`, `irreversible`, `tool`), the action's state, a fixed policy sentence, and three scoring
  questions. For browser-use the state is the goal text (`JEV_BROWSER_GOAL`, the start of the task), the tool
  name, the Python cell code (up to 2000 characters) and click coordinates.
- **What is removed first.** Before anything leaves the machine, the hook and the gate redact: typed values and
  form inputs (fields such as `text`, `value`, `input`, `password`, and the quoted arguments of `type`, `fill`,
  `insert_text`, `send_keys` and similar calls), strings that look like keys or tokens (common prefixes such as
  `sk-`, `xai-`, `ghp_`, `github_pat_`, `AKIA`, JWTs, `Bearer` values, private-key blocks, and long mixed
  letter-and-digit strings), and URL query strings, fragments and userinfo. The action type, tool name and URL
  host and path stay, so the gate can still score the action. Redaction is best effort: do not put secrets in
  task text.
- **Where it goes.** `https://api.typesafe.ai/v1/systemone` (TypeSafe), authenticated with your
  `TYPESAFE_API_KEY` or `JEV_API_KEY`. If `endpoint` is set in `~/.grok/jev-hands.json`, the key and state go
  only to that endpoint, with no fallback to api.typesafe.ai. A custom endpoint must use `https`, except
  `http` is allowed for `localhost` or `127.0.0.1`. Redirects are not followed.
- **Local logs.** The gate appends its verdict to `~/.grok/logs/jev-hands.jsonl`, and the hook appends to
  `~/.grok/browser-use/logs/gate.jsonl`. These stay on your machine.
- **How to turn it off.** Unset `TYPESAFE_API_KEY` and `JEV_API_KEY`: nothing is sent. Note that in shadow mode
  this also means every action is allowed. `JEV_HANDS_MODE=off` also stops all calls, and allows everything.
  With `JEV_GATE_MODE=enforce`, a missing key blocks instead.

## WSL2 notes

- Run everything inside WSL2 (Ubuntu). Comet runs on Windows, so WSL2 must reach `127.0.0.1:9222` on the Windows
  side; mirrored networking (`networkingMode=mirrored` in `.wslconfig`) makes loopback shared. Changing
  `.wslconfig` is the owner's decision.
- From Windows, call the launcher with `wsl.exe -e ~/.grok/browser-use/jev-browser --check`.
- Keep the venv on the Linux filesystem, not under `/mnt/c`, for speed.
- Node 20+ is needed for `gate.mjs`.
- `BU_CDP_URL` must point at loopback (`127.0.0.1`, `localhost` or `::1`). The launcher refuses any other host
  unless `BU_CDP_ALLOW_REMOTE=1` is set.
