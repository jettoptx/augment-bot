import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const FORBIDDEN = [
  "EFvgELE1Hb4PC5tbPTAe8v1uEDGee8nwYBMCU42bZRGk",
  "5ct4GDdvNV4GLEgQ595yegWH5Eyrp2hBGuabz2ZyCbyc",
];

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    if (name === ".git" || name === "node_modules") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

describe("repo hygiene", () => {
  it("does not contain forbidden addresses, private keys, or the live MCP gateway URL in new loop files", () => {
    const files = walk(ROOT).filter((path) => !path.endsWith("test/repo-hygiene.test.js"));
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const address of FORBIDDEN) {
        assert.equal(text.includes(address), false, `${file} contains a forbidden address`);
      }
      assert.equal(/BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY/.test(text), false, `${file} looks like a private key`);
    }

    const loopFiles = files.filter((path) =>
      /(?:LOOP\.md|config\/loop\.json|src\/|scripts\/|docs\/augment)/.test(path),
    );
    for (const file of loopFiles) {
      const text = readFileSync(file, "utf8");
      assert.equal(text.includes("mcp.jettoptics.si/mcp"), false, `${file} re-adds the live gateway URL`);
      assert.equal(text.includes("jettoptx/joe-saas"), false);
      assert.equal(text.includes("jettoptx/biofi-space"), false);
    }
  });
});
