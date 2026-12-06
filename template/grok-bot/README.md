# Grok Bot template

A public, secret-free starting point for a Grok Bot that talks to a user's Joe through the Jett Optics MCP plugin.

This template is generic. It does not include private Joe core harness files.

## Status

The `/mcp` connector accepts Bearer keys. Keep the key in the client's secret store. Never commit a real key.

## What's in this folder

- `instructions.md` — public Joe persona and rules for the bot.
- `skills/connect-joe-mcp/SKILL.md` — how to add the MCP connector and which public tools it exposes.
- `mcp.json` — example connector config. It uses the placeholder `${JETTCHAT_V2_KEY}` in the Authorization header. Never replace that placeholder with a real key in this repo.

## How to install

1. Create a Grok Bot and use `instructions.md` as the bot instructions.
2. Add the `connect-joe-mcp` skill, or follow the steps in that skill by hand.
3. Add a custom MCP connector named `jettchatv2` with this URL: `${JETTCHAT_V2_MCP_URL}`
4. Set the header `Authorization: Bearer ${JETTCHAT_V2_KEY}`, with the real key supplied from the client's secret store or environment — not from this repo. `X-JOE-Token` is also accepted.
5. Get a key at your Jett Optics dashboard. Route user questions to Joe with `message_joe`. Ask the user before sending.

You can also start from the example `mcp.json` in this folder. Copy it into your client config if the client uses that shape, and point `${JETTCHAT_V2_KEY}` at a secret store. Do not paste a real key into the file.

