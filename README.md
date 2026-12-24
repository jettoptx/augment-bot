# augment-bot

Public templates and docs for connecting an outside agent to a user's Joe through the Jett Optics MCP plugin.

The Grok Bot template ships first. A Muse (Meta) template folder is reserved for later implementation.

## Layout

- `template/grok-bot/` — clean Grok Bot template (instructions, MCP connection skill, example connector config).
- `template/muse/` — placeholder for a Muse (Meta) template later.

## Loop status

The NFT and liquidity loop is a draft. See `LOOP.md` and `docs/augment-nft-metadata.md`. It stays dry-run until Josh says LIVE. This repo does not take payments.

## MCP endpoint

The connector URL is issued together with your key. This repo only uses the placeholder:

`${JETTCHAT_V2_MCP_URL}`

Send the key as `Authorization: Bearer ${JETTCHAT_V2_KEY}` (or as an `X-JOE-Token` header). Use the placeholder only in this repo — never a real key.

Create and revoke keys at your Jett Optics dashboard.

There is no separate private-core backend for this plugin.

## Status

The `/mcp` connector accepts Bearer keys. In Grok Bot, the connector is named `jettchatv2`. Keep keys in the client's secret store, never in git, chat, or app code.
