import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const GATE = fileURLToPath(new URL("../plugins/joe-harness/skills/jev-hands/scripts/gate.mjs", import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), "jev-gate-test-"));

let server;
let received = [];
let reply = { answers: { proceed: { noul: 0.9 }, risk: { score: 0.2 }, lane: { choice: "allow" } } };
let status = 200;

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      received.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body || "{}") });
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
});
after(() => server.close());

function cfgFile(cfg) {
  const p = join(TMP, `cfg-${Math.random().toString(16).slice(2)}.json`);
  writeFileSync(p, JSON.stringify({ logPath: join(TMP, "log.jsonl"), ...cfg }));
  return p;
}

function runGate(args, env = {}) {
  return new Promise((resolve) => {
    const base = { ...process.env };
    for (const k of ["TYPESAFE_API_KEY", "JEV_API_KEY", "TYPESAFE_KEY", "JEV_HANDS_MODE", "JEV_GATE_MODE"]) delete base[k];
    const child = spawn(process.execPath, [GATE, ...args], { env: { ...base, ...env } });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.on("close", (code) => resolve({ code, out: JSON.parse(out.trim().split("\n").pop()) }));
  });
}

const local = () => `http://127.0.0.1:${server.address().port}/v1/systemone`;
const FAKE_KEY = "test-key-not-a-secret";

describe("joe-harness gate", () => {
  it("redacts typed values, keys/tokens and URL query strings before sending", async () => {
    received = [];
    const state = {
      goal: "log in at https://example.com/login?session=abc123&next=/home",
      tool: "python",
      code: 'await page.fill("#password", "hunter2secret")\nawait page.goto("https://x.test/cb?code=zzz")\nkey = "sk-live-abcdefghijklmnop"',
      text: "typed form value",
      nested: { password: "p4ss" },
      x: 10, y: 20,
    };
    const r = await runGate(["--action", "browser", "--state", JSON.stringify(state)], {
      JEV_API_KEY: FAKE_KEY, JEV_HANDS_CONFIG: cfgFile({ endpoint: local() }),
    });
    assert.equal(r.code, 0);
    assert.equal(received.length, 1);
    const sent = JSON.stringify(received[0].body.state);
    for (const leak of ["hunter2secret", "typed form value", "p4ss", "session=abc123", "code=zzz", "sk-live-abcdefghijklmnop"]) {
      assert.equal(sent.includes(leak), false, `leaked ${leak}`);
    }
    assert.equal(received[0].body.state.action, "browser");
    assert.equal(received[0].body.state.tool, "python");
    assert.ok(sent.includes("https://example.com/login?[redacted]"));
    assert.ok(sent.includes("fill("));
  });

  it("sends the key only to a custom endpoint, with no fallback", async () => {
    received = [];
    status = 500;
    const r = await runGate(["--action", "browser", "--state", "{}"], {
      JEV_API_KEY: FAKE_KEY, JEV_HANDS_CONFIG: cfgFile({ endpoint: local() }),
    });
    status = 200;
    assert.equal(received.length, 1);
    assert.equal(r.out.reason, "upstream");
    assert.equal(r.out.shadowWould, "allow");
  });

  it("refuses a plain-http custom endpoint that is not loopback", async () => {
    const r = await runGate(["--action", "browser", "--state", "{}"], {
      JEV_API_KEY: FAKE_KEY, JEV_GATE_MODE: "enforce", JEV_HANDS_CONFIG: cfgFile({ endpoint: "http://gate.example.com/v1" }),
    });
    assert.equal(r.out.reason, "insecure_endpoint");
    assert.equal(r.code, 20);
  });

  it("shadow mode with no key allows, and logs irreversible as would-be confirm", async () => {
    const a = await runGate(["--action", "browser", "--state", "{}"], { JEV_HANDS_CONFIG: cfgFile({}) });
    assert.equal(a.code, 0);
    assert.equal(a.out.mode, "shadow");
    assert.equal(a.out.shadowWould, "allow");
    const b = await runGate(["--action", "irreversible", "--state", "{}"], { JEV_HANDS_CONFIG: cfgFile({}) });
    assert.equal(b.code, 0);
    assert.equal(b.out.verdict, "allow");
    assert.equal(b.out.shadowWould, "confirm");
  });

  it("enforce mode fails closed on a missing key", async () => {
    const r = await runGate(["--action", "browser", "--state", "{}"], { JEV_GATE_MODE: "enforce", JEV_HANDS_CONFIG: cfgFile({}) });
    assert.equal(r.code, 20);
    assert.equal(r.out.verdict, "block");
    assert.equal(r.out.reason, "no_key");
    const c = await runGate(["--action", "browser", "--state", "{}"], { JEV_HANDS_CONFIG: cfgFile({ gateMode: "enforce" }) });
    assert.equal(c.code, 20);
  });

  it("enforce mode fails closed on an upstream error and on a deny", async () => {
    status = 500;
    const e = await runGate(["--action", "browser", "--state", "{}"], {
      JEV_API_KEY: FAKE_KEY, JEV_GATE_MODE: "enforce", JEV_HANDS_CONFIG: cfgFile({ endpoint: local() }),
    });
    status = 200;
    assert.equal(e.code, 20);
    reply = { answers: { proceed: { noul: 0.1 }, risk: { score: 2.9 }, lane: { choice: "block" } } };
    const d = await runGate(["--action", "browser", "--state", "{}"], {
      JEV_API_KEY: FAKE_KEY, JEV_GATE_MODE: "enforce", JEV_HANDS_CONFIG: cfgFile({ endpoint: local() }),
    });
    const s = await runGate(["--action", "browser", "--state", "{}"], {
      JEV_API_KEY: FAKE_KEY, JEV_HANDS_CONFIG: cfgFile({ endpoint: local() }),
    });
    reply = { answers: { proceed: { noul: 0.9 }, risk: { score: 0.2 }, lane: { choice: "allow" } } };
    assert.equal(d.code, 20);
    assert.equal(s.code, 0);
    assert.equal(s.out.shadowWould, "block");
  });
});
