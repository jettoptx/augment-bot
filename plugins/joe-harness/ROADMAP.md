# joe-harness roadmap

Short path from this repo to a working Joe harness in Grok Build, and how a Grok Bot connects to it.

## 1. Install the plugin in Grok Build

The repository root is a marketplace. It lists one plugin, `joe-harness`, from `plugins/joe-harness`.

```bash
grok plugin install 'jettoptx/augment-bot@plugin/joe-harness#plugins/joe-harness' --trust
```

The `@plugin/joe-harness` ref picks this branch and `#plugins/joe-harness` picks the plugin folder. Once this branch is merged into `main`, the ref can be dropped: `grok plugin install 'jettoptx/augment-bot#plugins/joe-harness' --trust`.

Grok Build reads `.grok-plugin/marketplace.json`. Cursor and the Grok Build editor read `.cursor-plugin/marketplace.json`. Both indexes point at the same folder.

The plugin loads the `jev-hands` skill. Grok plugins have no rules component, so the browser rules are **not** loaded by the install: merge `rules/AGENTS.md` into `~/.grok/AGENTS.md` by hand (see [README.md](README.md), Install step 3). The browser-use launcher still needs its own Python environment; see [README.md](README.md).

## 2. Connect a Grok Bot

A Grok Bot talks to Joe through the public MCP connector described in this repo:

- Bot instructions: [`template/grok-bot/instructions.md`](../../template/grok-bot/instructions.md)
- Connector skill: [`template/grok-bot/skills/connect-joe-mcp/SKILL.md`](../../template/grok-bot/skills/connect-joe-mcp/SKILL.md)
- Example config: [`template/grok-bot/mcp.json`](../../template/grok-bot/mcp.json)

Steps:

1. Give the Grok Bot the instructions file and the `connect-joe-mcp` skill.
2. Add a custom MCP connector named `jettchatv2` using the URL placeholder `${JETTCHAT_V2_MCP_URL}`.
3. Send the key as `Authorization: Bearer ${JETTCHAT_V2_KEY}` (or `X-JOE-Token`). Keep the real values in the client's secret store.

The local harness (the gate and the browser launcher) runs on the machine where Grok Build is installed. The Grok Bot reaches Joe through the MCP connector; it does not need the private harness pieces.

Environment variables, names only:

| Name | Used by |
| --- | --- |
| `JETTCHAT_V2_MCP_URL` | Grok Bot MCP connector URL |
| `JETTCHAT_V2_KEY` | Grok Bot MCP connector key |
| `JEV_API_KEY` or `TYPESAFE_API_KEY` | jev-hands gate |
| `XAI_API_KEY` | browser-use agent runs |

Never commit the values.

## 3. WSL2 setup

1. Work inside WSL2 (Ubuntu). Keep the Python venv on the Linux filesystem, not under `/mnt/c`.
2. Install Node.js 20 or newer for `gate.mjs`.
3. Follow the install steps in [README.md](README.md) for the skill, `jev-gate`, and the browser-use venv.
4. Comet runs on Windows. WSL2 can reach its local debug port at `127.0.0.1:9222` when mirrored networking is on. Turning that on is the owner's decision.
5. The owner starts Comet with the debug port, loads `browser-use/jev-group-ext/` unpacked, then approves it as the README describes.
6. Check with `~/.grok/browser-use/jev-browser --check`, then `--test`.
7. Leave the gate in shadow mode unless the owner decides otherwise. Shadow mode never blocks: with no key, or when the gate errors, every action is allowed. For a gate that fails closed, set `JEV_GATE_MODE=enforce` (see "Gate modes" in [README.md](README.md)).

## 4. Private pieces that stay out

These are not in this public plugin:

- Eye-tracking and computer-vision code.
- The NOCA dashboard (NOCA is the NVIDIA open-source agent tool used as the harness controller).

They can plug in later as a separate private plugin or a local add-on that calls the same `jev-gate` before actions. Nothing in this plugin depends on them.

## 5. Next milestones

1. Marketplace listing: merge this branch after review, then submit the marketplace for listing.
2. Latency benchmark: time the gate and a browser step on this machine and compare with the Mac.
3. jev-hands coordinate logging: log click positions so native cursor movement can be added later.
