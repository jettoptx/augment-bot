# augment-bot

Public templates and a draft augment loop for Jett Optics. This repo supports AgenC Market's work on bringing traffic to the **$JTX** token. It holds:

1. **Public bot templates** for connecting an outside agent to a user's Joe through the Jett Optics MCP plugin.
2. **A draft augment loop**: augment NFT metadata, a holder-gated unlock, and a dry-run USDC to JTX quote.

Nothing in this repo is live. It does not take payments, mint NFTs, or broadcast swaps.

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
