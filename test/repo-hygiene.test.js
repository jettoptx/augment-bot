import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;

// SHA-256 of the retired addresses that must not appear anywhere in the repo.
// Only the hashes are stored, so the addresses themselves are not published here.
const FORBIDDEN_SHA256 = new Set([
  "8f1218a2f9f89d62343e558dcaf7772a50089bddbeb13aec064890ca6da66f6e",
  "1f1243198d0f54f10127e69fc0dec764d89e3f484519ca89fd86f6aa96a36b9c",
]);
const ADDRESS_LENGTH = 44;

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function containsForbiddenAddress(text) {
  for (let i = 0; i + ADDRESS_LENGTH <= text.length; i++) {
    if (FORBIDDEN_SHA256.has(sha256(text.slice(i, i + ADDRESS_LENGTH)))) return true;
  }
  return false;
}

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
    const files = walk(ROOT);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      assert.equal(containsForbiddenAddress(text), false, `${file} contains a forbidden address`);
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
