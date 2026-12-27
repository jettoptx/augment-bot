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
# From any seat with ~/.grok on PATH
jev-gate --action browser|research|spawn|irreversible|tool \\
  --state '{"goal":"...","tool":"...","args":"..."}'
```

Or from the skill scripts dir:

```bash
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

Config file (optional overrides):

```json
{
  "mode": "shadow",
  "noulAllow": 0.55,
  "confirmRisk": 0.55,
  "blockRisk": 0.8,
  "endpoint": "https://api.typesafe.ai",
  "logPath": "~/.grok/logs/jev-hands.jsonl"
}
```

## Key (never chat)

- Env only: `TYPESAFE_API_KEY` or `JEV_API_KEY` (either works).
- Keep keys in your environment or secret store. Do not paste keys into chat, commits, or agent markdown.
- Missing key + shadow → allow + `shadowWould:"no_key"`. Missing key + live → exit 2.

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

Call chain: Grok Build harness -> this skill -> `~/.grok/browser-use/jev-browser` (browser-use 1.0.9).
The launcher runs `jev-gate --action browser|irreversible|tool` in-process before every step (shadow mode), attaches to
the running Comet over local CDP only, and keeps bot tabs in the JEV group with an `I · ` title prefix.

```bash
~/.grok/browser-use/jev-browser --check                     # read-only status
~/.grok/browser-use/jev-browser --task "open example.com and report the h1"
```

Never start another browser, never use ungrouped tabs, `BROWSER_USE_AUTO_LOGIN=false`, no Browser Use key/cloud.
See `~/.grok/browser-use/README.md`.
