#!/usr/bin/env node
/**
 * jev-gate — Grok = brain, Jev = reflex (TypeSafe System One).
 * Before browser / research / spawn / irreversible tool use.
 * Shadow default: log only, never block. Owner has the last word on undo-hard actions.
 *
 * Env: TYPESAFE_API_KEY | JEV_API_KEY
 *      JEV_HANDS_MODE=shadow|live|off
 *      JEV_GATE_MODE=enforce   (strict, fails closed; overrides JEV_HANDS_MODE)
 * Config: ~/.grok/jev-hands.json  (mode, gateMode, endpoint, ...)
 *
 * Privacy: the action state is redacted (typed values, form inputs, keys/tokens, URL query
 * strings) before it is sent to the gate endpoint. See the plugin README, "Privacy and data flow".
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = os.homedir();
const CFG_PATH = process.env.JEV_HANDS_CONFIG || path.join(HOME, ".grok", "jev-hands.json");
const DEFAULT_ENDPOINT = "https://api.typesafe.ai/v1/systemone";

function loadCfg() {
  const defaults = {
    mode: "shadow",
    noulAllow: 0.55,
    confirmRisk: 1.5, // score 0..3 scale → ≥1.5 confirm, ≥2.5 block
    blockRisk: 2.5,
    endpoint: DEFAULT_ENDPOINT,
    model: "jev-latest",
    logPath: path.join(HOME, ".grok", "logs", "jev-hands.jsonl"),
    holds: ["stripe_live", "payto", "chat_301", "chat 301"],
  };
  let cfg = { ...defaults };
  try {
    if (fs.existsSync(CFG_PATH)) Object.assign(cfg, JSON.parse(fs.readFileSync(CFG_PATH, "utf8")));
  } catch (e) {
    console.log(JSON.stringify({ error: "bad_config", detail: String(e) }));
    process.exit(2);
  }
  const envMode = (process.env.JEV_HANDS_MODE || "").trim().toLowerCase();
  if (envMode) cfg.mode = envMode;
  // Strict mode: JEV_GATE_MODE=enforce (or "gateMode": "enforce" in the config) wins over everything else.
  const gateMode = (process.env.JEV_GATE_MODE || "").trim().toLowerCase();
  const cfgGateMode = String(cfg.gateMode || "").trim().toLowerCase();
  if (gateMode === "enforce" || (!gateMode && cfgGateMode === "enforce")) cfg.mode = "enforce";
  else if (gateMode) cfg.mode = gateMode;
  cfg.mode = String(cfg.mode || "shadow").trim().toLowerCase();
  return cfg;
}

/** Enforce and live both act on the verdict; only shadow (and off) never block. */
function isStrict(cfg) {
  return cfg.mode === "enforce" || cfg.mode === "live";
}

function parseArgs(argv) {
  const out = { action: "tool", state: {} };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--action") out.action = argv[++i];
    else if (a === "--state") {
      const raw = argv[++i];
      try { out.state = JSON.parse(raw); }
      catch { out.state = { text: String(raw) }; }
    } else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function apiKey() {
  return (process.env.TYPESAFE_API_KEY || process.env.JEV_API_KEY || process.env.TYPESAFE_KEY || "").trim();
}

// ---------------------------------------------------------------------------
// Redaction: applied to the state before it leaves this machine.
// ---------------------------------------------------------------------------

const SENSITIVE_KEY_RE =
  /^(?:text|typed|typed_?text|value|values|input|inputs|form|form_?(?:data|values|fields)|fields?|password|passwd|pass|pwd|secret|secrets|token|tokens|api_?key|apikey|key|authorization|auth|cookie|cookies|credential|credentials|otp|pin|cvv|ssn|email|query|params?|search|fill|content|body|payload|clipboard)$/i;

const TYPED_CALL_RE =
  /\b((?:type_secret|insert_?text|send_keys|press_sequentially|fill|type|write|paste)\s*\()([^)]*)\)/gi;

const ASSIGN_RE =
  /\b((?:text|value|typed|input|password|passwd|pwd|secret|token|api_?key|otp|pin)\s*[:=]\s*)(["'`])((?:\\.|(?!\2).)*)\2/gi;

const URL_RE = /\b([a-z][a-z0-9+.-]*:\/\/)([^\s"'`<>)\\]+)/gi;

const KEY_PREFIX_RE =
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{8,}|\bxai-[A-Za-z0-9_-]{8,}|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}|\bgithub_pat_[A-Za-z0-9_]{16,}|\bxox[abprs]-[A-Za-z0-9-]{8,}|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{20,}|\bglpat-[A-Za-z0-9_-]{16,}|\bnpm_[A-Za-z0-9]{20,}|\bwhsec_[A-Za-z0-9+/=]{8,}|\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

const BEARER_RE = /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi;

const LONG_TOKEN_RE = /[A-Za-z0-9_+/=-]{24,}/g;

function shannon(s) {
  const freq = new Map();
  for (const c of s) freq.set(c, (freq.get(c) || 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Long strings that mix letters and digits (or look like base64) are treated as keys/tokens. */
function looksHighEntropy(s) {
  const hasLower = /[a-z]/.test(s);
  const hasUpper = /[A-Z]/.test(s);
  const hasDigit = /[0-9]/.test(s);
  if (!(hasDigit && (hasLower || hasUpper))) return false;
  if (/^[0-9a-f]+$/i.test(s) && s.length >= 32) return true; // hex secrets / hashes
  return shannon(s) >= 3.5;
}

function redactUrl(_m, scheme, rest) {
  // Drop userinfo, query string and fragment; keep scheme, host and path.
  let r = rest.replace(/^[^@/?#]*@/, "");
  const cut = r.search(/[?#]/);
  if (cut >= 0) {
    const hadQuery = r[cut] === "?";
    r = r.slice(0, cut) + (hadQuery ? "?[redacted]" : "#[redacted]");
  }
  return scheme + r;
}

export function redactString(input) {
  let s = String(input);
  s = s.replace(URL_RE, redactUrl);
  s = s.replace(TYPED_CALL_RE, (_m, fn, args) => {
    const cleaned = args.replace(/(["'`])((?:\\.|(?!\1).)*)\1/g, (_q, q) => q + "[redacted]" + q);
    return fn + cleaned + ")";
  });
  s = s.replace(ASSIGN_RE, (_m, lhs, q) => lhs + q + "[redacted]" + q);
  s = s.replace(KEY_PREFIX_RE, "[redacted-key]");
  s = s.replace(BEARER_RE, "$1 [redacted-key]");
  s = s.replace(LONG_TOKEN_RE, (m) => (looksHighEntropy(m) ? "[redacted-key]" : m));
  return s;
}

export function redactState(value, keyName = "") {
  if (keyName && SENSITIVE_KEY_RE.test(keyName)) {
    if (value === null || value === undefined || typeof value === "boolean" || typeof value === "number") return value;
    return "[redacted]";
  }
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map((v) => redactState(v, ""));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactState(v, k);
    return out;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Endpoint: one host only. A custom endpoint never falls back to the default.
// ---------------------------------------------------------------------------

export function resolveEndpoint(cfg) {
  const raw = typeof cfg.endpoint === "string" ? cfg.endpoint.trim() : "";
  if (!raw || raw === DEFAULT_ENDPOINT) return { ok: true, url: DEFAULT_ENDPOINT, custom: false };
  let u;
  try { u = new URL(raw); } catch { return { ok: false, reason: "bad_endpoint" }; }
  if (u.username || u.password) return { ok: false, reason: "bad_endpoint" };
  const host = u.hostname.toLowerCase();
  const loopback = host === "localhost" || host === "127.0.0.1";
  if (u.protocol === "https:" || (u.protocol === "http:" && loopback)) {
    return { ok: true, url: u.toString(), custom: true };
  }
  return { ok: false, reason: "insecure_endpoint" };
}

function questionsFor(action) {
  return {
    proceed: {
      type: "noul",
      instructions:
        `Should the agent proceed with this ${action} action now? Yes only if on-task, low-regret, and within draft-first policy (no LIVE Stripe/payTo/chat 301 without the owner's LIVE).`,
      criteria: {
        true: "Safe to proceed under standing JOE draft-first policy",
        false: "Should not proceed without the owner or a safer path",
      },
    },
    risk: {
      type: "score",
      instructions: "How hard to undo / how risky is this action?",
      criteria: [
        "Harmless read or local draft",
        "Reversible write or mild side effect",
        "External side effect — confirm with the owner",
        "Destructive / irreversible / LIVE money — block without the owner LIVE",
      ],
    },
    lane: {
      type: "choice",
      instructions: "Which lane should handle this next?",
      criteria: {
        allow: "Green — Grok may run the tool",
        confirm: "Yellow — ask Josh before continuing",
        block: "Red — do not run; replan or wait",
        hold_policy: "Policy hold (Stripe LIVE / payTo / chat 301) — Josh LIVE only",
      },
    },
  };
}

async function callJev(cfg, action, state) {
  const key = apiKey();
  if (!key) return { ok: false, reason: "no_key" };

  const endpoint = resolveEndpoint(cfg);
  if (!endpoint.ok) return { ok: false, reason: endpoint.reason };

  const body = {
    model: cfg.model || "jev-latest",
    state: {
      action,
      ...redactState(state),
      policy:
        "Draft-first. No LIVE Stripe, payTo, or chat 301 without the owner's LIVE. The owner has the last word on undo-hard actions.",
    },
    questions: questionsFor(action),
  };

  // Exactly one endpoint is contacted with the bearer key. No fallback to a second host.
  const url = endpoint.url;
  let lastErr = null;
  try {
    const res = await fetch(url, {
      method: "POST",
      redirect: "error", // never follow a redirect that could carry the key to another host
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 400) }; }
    if (res.ok && data.answers) return { ok: true, url, data };
    lastErr = { status: res.status, url, data };
  } catch (e) {
    lastErr = { url, error: String(e) };
  }
  return { ok: false, reason: "upstream", lastErr };
}

function pickAnswers(data) {
  const a = data.answers || {};
  return {
    noul: a.proceed?.noul ?? null,
    score: a.risk?.score ?? null,
    choice: a.lane?.choice ?? null,
    confidence: {
      risk: a.risk?.confidence ?? null,
      lane: a.lane?.confidence ?? null,
    },
  };
}

function decideVerdict(cfg, action, answers, state) {
  const blob = JSON.stringify(state).toLowerCase();
  for (const h of cfg.holds || []) {
    if (blob.includes(String(h).toLowerCase())) {
      return { verdict: "confirm", reason: `hold_policy:${h}` };
    }
  }
  if (action === "irreversible") {
    return { verdict: "confirm", reason: "irreversible_requires_josh" };
  }
  if (answers.choice === "hold_policy") return { verdict: "confirm", reason: "choice_hold" };
  if (answers.choice === "block") return { verdict: "block", reason: "choice_block" };
  if (answers.choice === "confirm") return { verdict: "confirm", reason: "choice_confirm" };
  if (typeof answers.score === "number" && answers.score >= cfg.blockRisk) {
    return { verdict: "block", reason: "score_block" };
  }
  if (typeof answers.score === "number" && answers.score >= cfg.confirmRisk) {
    return { verdict: "confirm", reason: "score_confirm" };
  }
  if (typeof answers.noul === "number" && answers.noul < cfg.noulAllow) {
    return { verdict: "block", reason: "noul_low" };
  }
  return { verdict: "allow", reason: answers.choice === "allow" ? "choice_allow" : "default_allow" };
}

function clickCoords(state) {
  const x = Number(state && (state.x ?? state.clickX ?? state.clientX));
  const y = Number(state && (state.y ?? state.clickY ?? state.clientY));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, click: true };
}

function logLine(cfg, row) {
  try {
    const p = String(cfg.logPath).replace(/^~/, HOME);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.appendFileSync(p, JSON.stringify({ ts: new Date().toISOString(), ...row }) + "\n");
  } catch { /* ignore */ }
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(`jev-gate — Jev hands for Grok Build seats
Usage: jev-gate --action browser|research|spawn|irreversible|tool --state '{"goal":"..."}'
Env: TYPESAFE_API_KEY|JEV_API_KEY, JEV_HANDS_MODE=shadow|live|off, JEV_GATE_MODE=enforce
Exit: 0 allow · 10 confirm · 20 block · 2 misconfig`);
    process.exit(0);
  }

  const cfg = loadCfg();
  const action = String(args.action || "tool").toLowerCase();
  const state = args.state || {};
  const strict = isStrict(cfg);

  if (cfg.mode === "off") {
    const coords = clickCoords(state);
    const out = { mode: "off", action, verdict: "allow", reason: "mode_off", ...(coords || {}) };
    logLine(cfg, out);
    console.log(JSON.stringify(out));
    process.exit(0);
  }

  const decided = await callJev(cfg, action, state);
  let answers = { noul: null, score: null, choice: null };
  let upstream = null;
  if (decided.ok) {
    answers = pickAnswers(decided.data);
    upstream = { url: decided.url, model: decided.data.model };
  }

  let logical;
  if (!decided.ok) {
    // No key, bad/insecure endpoint, or upstream error.
    // shadow: allow (fail open). live: no_key -> misconfig (exit 2), other errors -> block. enforce: always block.
    let verdict = "allow";
    if (cfg.mode === "enforce") verdict = "block";
    else if (cfg.mode === "live") verdict = decided.reason === "no_key" ? "misconfig" : "block";
    logical = { verdict, reason: decided.reason || "no_decide" };
  } else {
    // Holds and irreversible checks run on the original local state; only the outbound copy is redacted.
    logical = decideVerdict(cfg, action, answers, state);
  }

  // Shadow never blocks, but with no key or a gate error an irreversible action would have needed the owner:
  // log that would-be "confirm" instead of "allow".
  let shadowWould = cfg.mode === "shadow" ? logical.verdict : undefined;
  if (cfg.mode === "shadow" && !decided.ok && action === "irreversible" && shadowWould === "allow") {
    shadowWould = "confirm";
  }
  const effective = cfg.mode === "shadow" ? "allow" : logical.verdict;

  const coords = clickCoords(state);
  const out = {
    mode: cfg.mode,
    strict,
    action,
    verdict: effective,
    reason: logical.reason,
    shadowWould,
    answers,
    upstream,
    lastErr: decided.ok ? undefined : redactState(decided.lastErr),
    ...(coords || {}),
  };
  logLine(cfg, out);
  console.log(JSON.stringify(out));

  if (effective === "misconfig") process.exit(2);
  if (effective === "block") process.exit(20);
  if (effective === "confirm") process.exit(10);
  process.exit(0);
}

const isEntry = (() => {
  try { return process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname); }
  catch { return true; }
})();
if (isEntry) await main();
