---
name: jev-hands
description: >-
  Gate browser, research, spawn, and irreversible tool use through TypeSafe Jev
  (Choice/Score/Noul) before Grok runs them. Use before any of those actions, or
  when wiring a JOE harness router. Shadow mode first; the owner keeps the last word on
  undo-hard actions.
---
# Jev hands (Grok brain · Jev reflex)

Pattern from razeden0 / TypeSafe: **Grok thinks, Jev decides**. Before browser,
research, spawn, or irreversible tools, ask Jev over an allow-list. Grok only
runs green paths. The owner keeps the last word on anything hard to undo.

## Seat call (every JOE)

```bash
# Legacy install, with ~/.grok/bin on PATH:
jev-gate --action browser|research|spawn|irreversible|tool \\
  --state '{"goal":"...","tool":"...","args":"..."}'
```

Or run the gate script directly. It sits next to this SKILL.md, in `scripts/gate.mjs`:

```bash
# Plugin install: <plugin root>/skills/jev-hands/scripts/gate.mjs
#   (plugin root is $GROK_PLUGIN_ROOT, or $GROK_HOME/installed-plugins/joe-harness-<hash>/plugins/joe-harness/)
node "<plugin root>/skills/jev-hands/scripts/gate.mjs" --action browser --state '{...}'
# Legacy copy:
node ~/.grok/skills/jev-hands/scripts/gate.mjs --action browser --state '{...}'
```

Exit codes: `0` allow · `10` confirm (ask the owner) · `20` block · `2` misconfig.

Stdout is JSON: `{ mode, action, verdict, answers, shadowWould }`.\n
## Shadow vs live

| Switch | Where | Effect |
|--------|-------|--------|
| `JEV_HANDS_MODE=shadow` (default) | env or `~/.grok/jev-hands.json` | Call Jev when key present; **never block**. Log `shadowWould`. |
| `JEV_HANDS_MODE=live` | same | Enforce allow/confirm/block. Confirm on irreversible. |
| `JEV_HANDS_MODE=off` | same | Skip Jev; allow (emergency bypass — log it). |
| `JEV_GATE_MODE=enforce` | env, or `"gateMode": "enforce"` in the config | Strict, opt-in, overrides the others. **Fails closed**: missing key, gate error, confirm or block all stop the action. |

In shadow mode, if no key is set or the gate errors, every action is allowed. With no key or a gate error,
an `irreversible` action is logged as a would-be `confirm`. The state is redacted (typed values, keys and
tokens, URL query strings) before it is sent. See the plugin README, "Privacy and data flow".

Config file (optional overrides):

```json
{
  "mode": "shadow",
  "noulAllow": 0.55,
  "confirmRisk": 1.5,
  "blockRisk": 2.5,
  "endpoint": "https://api.typesafe.ai/v1/systemone",
  "logPath": "~/.grok/logs/jev-hands.jsonl"
}
```

## Key (never chat)

- Env only: `TYPESAFE_API_KEY` or `JEV_API_KEY` (either works).
- Keep keys in your environment or secret store. Do not paste keys into chat, commits, or agent markdown.
- Missing key + shadow → allow + `shadowWould:"no_key"` (`"confirm"` for `irreversible`). Missing key + live → exit 2. Missing key + enforce → block (exit 20).
- A custom `endpoint` gets the key only if it is `https` (or `http` on `localhost` / `127.0.0.1`), and there is no fallback to api.typesafe.ai.

## When to gate

Always before: browser / Puppeteer, web research, spawning agents, payments,
deletes, force-push, Stripe LIVE, payTo, chat 301, secret export.

Holds (do not LIVE even if Jev greens): Stripe LIVE, payTo, chat 301 — the owner's LIVE stamp is still required.

## Install on a seat

1. Copy this skill tree to `~/.grok/skills/jev-hands/`.
2. Symlink: `ln -sf ~/.grok/skills/jev-hands/scripts/gate.mjs ~/.grok/bin/jev-gate && chmod +x ~/.grok/bin/jev-gate`
3. Set key in secure env; leave `JEV_HANDS_MODE=shadow` until smoke is green.
4. Point your seat's agent rules file at this skill.

<!-- JEV-COMET-RULE 2026-12-02 -->
## Browser steps: call the browser-use launcher (owner, 2026-12-02)

Call chain: Grok Build harness -> this skill -> `jev-browser` (browser-use 1.0.9), at `<plugin root>/browser-use/jev-browser`
for a plugin install, or `~/.grok/browser-use/jev-browser` for the legacy copy.
The launcher runs `jev-gate --action browser|irreversible|tool` in-process before every step (shadow mode), attaches to
the running Comet over local CDP only, and keeps bot tabs in the JEV group with an `I · ` title prefix.

```bash
"<plugin root>/browser-use/jev-browser" --check                     # read-only status
"<plugin root>/browser-use/jev-browser" --task "open example.com and report the h1"
```

Never start another browser, never use ungrouped tabs, `BROWSER_USE_AUTO_LOGIN=false`, no Browser Use key/cloud.
See `browser-use/README.md` in the plugin (legacy copy: `~/.grok/browser-use/README.md`).
