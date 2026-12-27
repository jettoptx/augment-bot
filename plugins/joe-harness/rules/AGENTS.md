# Global rules (Grok Build)

<!-- JEV-COMET-RULE 2026-12-02 -->
## Browser rule: Comet + JEV tab group only (owner, 2026-12-02, standing)

1. NEVER start a new browser instance: no Chromium, Chrome, Edge or Comet launch, no separate/temp profile, no headless
   browser, no Browser Use cloud/remote browser. Only ATTACH to the Comet that is already running, over local CDP
   (`Browser(cdp_url="http://127.0.0.1:9222")`, loopback only). Never relaunch, restart or kill Comet. If CDP is not
   reachable, stop and say so: turning on the debug port is the owner's step.
2. ALWAYS work inside the existing JEV Comet tab group (amber 'JEV' label, dark gold band, amber outline, peach eye-icon
   tile, far left of the tab strip). Open as many tabs as needed, but only in that group. Never use ungrouped tabs.
3. If JEV is missing or closed, recreate it with the same amber JEV styling (title 'JEV', yellow/amber), far left, expanded.
4. Every tab a bot controls has a visible capital I at the start of its title ("I · <title>"), kept when the page
   changes its title. The user's own tabs stay unlabeled and untouched. Never close, navigate or inject into them.
5. Call chain: Grok Build -> jev-hands skill -> `jev-browser` (browser-use 1.0.9, local, xAI/Grok model), at
   `<plugin root>/browser-use/jev-browser` for a plugin install (`<plugin root>` is
   `$GROK_HOME/installed-plugins/joe-harness-<hash>/plugins/joe-harness/`), or `~/.grok/browser-use/jev-browser` for the legacy copy. `jev-gate --action browser` runs before every step (shadow mode; leave it shadow). `BROWSER_USE_AUTO_LOGIN=false`,
   no `BROWSER_USE_API_KEY`, no Browser Use cloud/gateway. From Windows: `wsl.exe -e <path to jev-browser> ...`.
6. No sends, posts, form submissions or purchases from the browser without the owner's explicit OK.
Enforcement: the launcher is attach-only and refuses to open a tab until the owner installs the JEV group helper extension
(`browser-use/jev-group-ext/` in the plugin, or `~/.grok/browser-use/jev-group-ext`). Everything else in this rule is an instruction.
