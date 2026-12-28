# augment-bot

Public templates and a draft augment loop for Jett Optics. This repo supports AgenC Market's work on bringing traffic to the **$JTX** token. It holds:

1. **Public bot templates** for connecting an outside agent to a user's Joe through the Jett Optics MCP plugin.
2. **A draft augment loop**: augment NFT metadata, a holder-gated unlock, and a dry-run USDC to JTX quote.

Nothing in this repo is live. It does not take payments, mint NFTs, or broadcast swaps.

## Repo wireframe

This diagram maps every folder in the repository and the outside services those folders talk to. Dashed links mark the private harness pieces that stay out of this repo.

```mermaid
flowchart TB
  subgraph templates["template"]
    subgraph grokbot["template/grok-bot"]
      gbInst["instructions.md"]
      gbSkill["skills/connect-joe-mcp/SKILL.md"]
      gbMcp["mcp.json"]
    end
    muse["template/muse: placeholder for a Muse (Meta) template"]
  end

  mcpExt["external: jettchatv2 MCP connector, message_joe tool (${JETTCHAT_V2_MCP_URL})"]
  gbInst --> mcpExt
  gbSkill --> mcpExt
  gbMcp --> mcpExt

  subgraph markets["marketplace indexes"]
    grokMkt[".grok-plugin/marketplace.json"]
    cursorMkt[".cursor-plugin/marketplace.json"]
  end

  subgraph harness["plugins/joe-harness"]
    grokPlug[".grok-plugin/plugin.json"]
    cursorPlug[".cursor-plugin/plugin.json"]
    roadmap["ROADMAP.md: install steps, Grok Bot connect, WSL2 setup, private pieces"]

    subgraph gateBox["JEV hands gate"]
      jevSkill["skills/jev-hands/SKILL.md"]
      gateMjs["scripts/gate.mjs (jev-gate)"]
      gateModes["modes: shadow (default), live, enforce, off"]
      gateLogs["local log: ~/.grok/logs/jev-hands.jsonl"]
    end

    subgraph browserBox["browser-use for Comet"]
      launcher["jev-browser / run.py: attach-only over local CDP 127.0.0.1:9222"]
      botmark["botmark.py: adds the I · title prefix to bot tabs"]
      groupExt["jev-group-ext: unpacked MV3 helper, keeps bot tabs in the amber JEV tab group"]
      gateHook["jev_gate_hook.py: calls the gate before every browser-use tool call"]
    end

    subgraph rulesBox["rules"]
      agentsMd["rules/AGENTS.md (Grok Build)"]
      cursorRule["rules/jev-comet-group.mdc (Cursor)"]
    end
  end

  grokMkt --> harness
  cursorMkt --> harness
  grokPlug --> jevSkill
  cursorPlug --> jevSkill
  cursorPlug --> agentsMd

  jevSkill --> gateMjs
  gateMjs --> gateModes
  gateMjs --> gateLogs
  jevApi["external: TypeSafe Jev at api.typesafe.ai/v1/systemone"]
  gateMjs --> jevApi

  gateHook --> gateMjs
  launcher --> gateHook
  launcher --> botmark
  launcher --> groupExt
  cometExt["external: the already-running Comet browser"]
  launcher --> cometExt
  botmark --> cometExt
  groupExt --> cometExt
  agentsMd --> launcher
  cursorRule --> launcher

  noca["external, private: NOCA controller layer (NVIDIA open-source agent tool)"]
  eyeCv["external, private: eye-tracking and computer-vision components"]
  noca -.-> harness
  eyeCv -.-> harness

  subgraph loop["draft augment loop"]
    loopMd["LOOP.md"]
    nftDoc["docs/augment-nft-metadata.md"]
    loopCfg["config/loop.json"]
    envEx[".env.example"]
    subgraph srcBox["src"]
      srcMeta["metadata.js"]
      srcHash["hash.js"]
      srcLoader["loader.js"]
      srcUnlock["unlock.js"]
      srcSign["solana-sign.js"]
      srcSwap["swap.js"]
      srcB58["base58.js"]
      srcCfg["config.js"]
    end
    subgraph scriptsBox["scripts"]
      buildMeta["build-metadata.js"]
      verifyBundle["verify-bundle.js"]
      unlockCli["unlock.js"]
      swapCli["swap-usdc-jtx.js (dry-run)"]
    end
  end

  loopMd --> nftDoc
  loopMd --> srcBox
  nftDoc --> srcMeta
  loopCfg --> srcCfg
  envEx --> srcCfg
  srcHash --> srcMeta
  srcHash --> srcLoader
  srcMeta --> srcLoader
  srcLoader --> srcUnlock
  srcSign --> srcUnlock
  srcB58 --> srcSign
  srcCfg --> srcSwap
  srcMeta --> buildMeta
  srcLoader --> verifyBundle
  srcUnlock --> unlockCli
  srcSwap --> swapCli

  subgraph tests["test"]
    tLoader["loader.test.js"]
    tMeta["metadata.test.js"]
    tSwap["swap.test.js"]
    tUnlock["unlock.test.js"]
    tGate["joe-harness-gate.test.js"]
    tHygiene["repo-hygiene.test.js: scans every file in the repo"]
    tHelp["helpers.js"]
  end

  tHelp --> tLoader
  tHelp --> tMeta
  tHelp --> tUnlock
  tLoader --> srcLoader
  tMeta --> srcMeta
  tSwap --> srcSwap
  tUnlock --> srcUnlock
  tGate --> gateMjs

  subgraph ci[".github/workflows"]
    secYml["security.yml: gitleaks full-history secret scan"]
    testYml["test.yml: npm test on Node 22"]
  end

  testYml --> tests
```

### Parts at a glance

| Part | Path | What it does | Status |
| --- | --- | --- | --- |
| Grok Bot template | `template/grok-bot/` (`instructions.md`, `skills/connect-joe-mcp/SKILL.md`, `mcp.json`) | Public starting point for a Grok Bot that routes a user's questions to Joe through the `jettchatv2` MCP connector and the `message_joe` tool. Connector URL and key stay as `${JETTCHAT_V2_MCP_URL}` and `${JETTCHAT_V2_KEY}`. | public template |
| Muse template | `template/muse/` | Reserved folder for a Muse (Meta) template. Connect notes use the same MCP placeholders. | placeholder |
| Marketplace indexes | `.grok-plugin/marketplace.json`, `.cursor-plugin/marketplace.json` | List the `joe-harness` plugin for Grok Build, Cursor, and the Grok Build editor. Both point at `plugins/joe-harness`. | public |
| JEV hands gate | `plugins/joe-harness/skills/jev-hands/` (`SKILL.md`, `scripts/gate.mjs`, `jev-gate`) | Asks TypeSafe Jev at `api.typesafe.ai/v1/systemone` before browser, research, spawn, or irreversible actions. Modes are shadow (default), live, enforce, and off. Verdicts append to `~/.grok/logs/jev-hands.jsonl`. | public plugin (shadow by default) |
| browser-use for Comet | `plugins/joe-harness/browser-use/` (`jev-browser`, `run.py`, `botmark.py`, `jev-group-ext/`, `jev_gate_hook.py`) | Attach-only launcher for an already-running Comet over local CDP `127.0.0.1:9222`. `botmark.py` prefixes bot tab titles with `I · `. The unpacked MV3 helper keeps those tabs in the amber JEV tab group. `jev_gate_hook.py` calls the gate before every browser-use tool call. | public plugin (shadow by default) |
| Rules | `plugins/joe-harness/rules/AGENTS.md`, `plugins/joe-harness/rules/jev-comet-group.mdc` | Grok Build global rules and the Cursor rule: attach only, JEV group only, `I · ` bot tabs, no sends, posts, or purchases without the owner's OK. | public plugin (shadow by default) |
| Roadmap | `plugins/joe-harness/ROADMAP.md` | Install steps, how a Grok Bot connects, WSL2 setup, and the private pieces that stay out of this plugin. | public plugin (shadow by default) |
| Plugin manifests | `plugins/joe-harness/.grok-plugin/plugin.json`, `plugins/joe-harness/.cursor-plugin/plugin.json` | Plugin metadata. The Grok manifest loads skills. The Cursor manifest also points at the rules folder. | public plugin (shadow by default) |
| NOCA and eye-tracking / computer vision | not in this repo | NOCA is the NVIDIA open-source agent tool used as the harness controller layer. Eye-tracking and computer-vision components are separate and private. | private (not in repo) |
| Draft augment loop | `LOOP.md`, `docs/augment-nft-metadata.md`, `config/loop.json`, `.env.example` | Draft flow, Metaplex Core metadata spec, loop config with unset mint and prices, and local env placeholders. | draft |
| Loop source | `src/` (`metadata.js`, `hash.js`, `loader.js`, `unlock.js`, `solana-sign.js`, `swap.js`, `base58.js`, `config.js`) | Builds and validates augment metadata, hashes the off-chain bundle, verifies a holder signature, and quotes a USDC to JTX swap without sending a transaction. | draft |
| Loop scripts | `scripts/` (`build-metadata.js`, `verify-bundle.js`, `unlock.js`, `swap-usdc-jtx.js`) | CLI wrappers for metadata, bundle hash check, holder-gated unlock, and a dry-run Jupiter quote. | draft |
| Tests | `test/` (`loader.test.js`, `metadata.test.js`, `swap.test.js`, `unlock.test.js`, `joe-harness-gate.test.js`, `repo-hygiene.test.js`, `helpers.js`) | Node tests for the draft loop, the JEV hands gate, and repo hygiene. `helpers.js` supplies sample bundle bytes and test keypairs. | tests |
| CI | `.github/workflows/security.yml`, `.github/workflows/test.yml` | gitleaks full-history secret scan, and `npm test` on Node 22. | CI |

### What is Jev

TypeSafe Jev is the scoring service the JEV hands gate asks before browser, research, spawn, or irreversible actions. It answers Choice / Score / Noul style questions, and the gate turns that into allow, confirm, or block. The gate defaults to shadow mode, which only logs what it would decide and never blocks. It only acts on verdicts in live mode, and enforce is the opt-in strict mode that fails closed. Off skips Jev. See [Gate modes](plugins/joe-harness/README.md#gate-modes).

## Layout

```text
template/grok-bot/            Grok Bot template: instructions, MCP connection skill, example mcp.json
template/muse/                Placeholder for a Muse (Meta) template
plugins/joe-harness/          joe-harness plugin: JEV hands gate, browser-use launcher, rules, roadmap
.grok-plugin/ .cursor-plugin/ Marketplace indexes that list joe-harness
LOOP.md                       Draft augment loop: flow, rules, open decisions
docs/augment-nft-metadata.md  Draft Metaplex Core metadata spec
src/ scripts/ config/         Loop tooling (metadata, bundle hash, unlock, dry-run quote)
test/                         Node tests for the loop
.github/workflows/            gitleaks secret scan and Node tests
```

## Plugins

This repository is a plugin marketplace. It lists one plugin:

- [joe-harness](plugins/joe-harness/README.md): the JEV hands gate (shadow mode), the attach-only browser-use launcher for the Comet JEV tab group, and the Comet/JEV browser rules.

The marketplace indexes are `.grok-plugin/marketplace.json` (Grok Build) and `.cursor-plugin/marketplace.json` (Cursor and the Grok Build editor). Both point at `plugins/joe-harness`.

To install from Grok Build:

```bash
grok plugin install 'jettoptx/augment-bot@plugin/joe-harness#plugins/joe-harness' --trust
```

The `@plugin/joe-harness` ref picks this branch and `#plugins/joe-harness` picks the plugin folder. Once this branch is merged into `main`, the ref can be dropped: `grok plugin install 'jettoptx/augment-bot#plugins/joe-harness' --trust`. See [plugins/joe-harness/ROADMAP.md](plugins/joe-harness/ROADMAP.md) for the install steps, how a Grok Bot connects, WSL2 setup, and what stays private.

## Quickstart: connect a bot to Joe

1. Create a Grok Bot and use `template/grok-bot/instructions.md` as its instructions.
2. Add the `template/grok-bot/skills/connect-joe-mcp/` skill.
3. Add a custom MCP connector named `jettchatv2` with the URL `${JETTCHAT_V2_MCP_URL}`. The connector URL is issued together with your key.
4. Send the key as `Authorization: Bearer ${JETTCHAT_V2_KEY}` (or `X-JOE-Token`). Keep the real key in the client's secret store, never in this repo.
5. Get or revoke a key at your Jett Optics dashboard. Route user questions to Joe with `message_joe`.

`template/grok-bot/mcp.json` is an example connector config that uses the same placeholders.

## Quickstart: try the draft loop

Requires Node.js 20 or newer. No install step is needed; the loop uses only Node built-ins.

```bash
npm test                                                   # run the loop tests
node scripts/build-metadata.js --bundle <file> --name <name> --bundle-uri <uri> --augment-id <id>
node scripts/verify-bundle.js --metadata <json> --bundle <file>   # check a bundle against its SHA-256
node scripts/unlock.js --wallet <pubkey> --nft <asset> --issue-challenge
node scripts/swap-usdc-jtx.js --amount 1000000             # dry-run Jupiter quote only
```

How the loop is designed (see [LOOP.md](LOOP.md)):

- **Metadata and bundle hash.** The signed augment bundle stays off-chain. The NFT metadata carries the bundle's SHA-256, and the loader refuses to load a bundle whose hash doesn't match.
- **Holder-gated unlock.** The holder signs a short-lived challenge; the checker verifies the signature and NFT ownership, then checks the bundle hash. The CLI's ownership check is an `--owns-nft yes` stand-in for a later on-chain lookup.
- **Dry-run USDC to JTX.** The script prints a Jupiter quote and builds no transaction. It stays dry-run until Josh says LIVE, and `--confirm` alone is not enough. The signer is read only from `JETT_SWAP_SIGNER`.

Draft and not live:

- The JTX mint is unset (`TODO_JOSH_SET_JTX_MINT` in `config/loop.json`).
- Prices are unset: the AgenC utility price, the JTX amount for the NFT, and the USDC portion to swap are TODOs.
- The NFT standard (Metaplex Core recommended) is still an open decision.

Copy `.env.example` for local settings. Never commit real values.

## CI

| Workflow | What it runs |
|--|--|
| `.github/workflows/security.yml` | gitleaks CLI full-history secret scan (pinned, checksum-verified) |
| `.github/workflows/test.yml` | `npm test` on Node 22 |
