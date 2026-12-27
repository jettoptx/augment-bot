#!/usr/bin/env node
/**
 * jev-gate — Grok = brain, Jev = reflex (TypeSafe System One).
 * Before browser / research / spawn / irreversible tool use.
 * Shadow default: log only, never block. Owner has the last word on undo-hard actions.
 *
 * Env: TYPESAFE_API_KEY | JEV_API_KEY
 *      JEV_HANDS_MODE=shadow|live|off
 * Config: ~/.grok/jev-hands.json
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = os.homedir();
const CFG_PATH = process.env.JEV_HANDS_CONFIG || path.join(HOME, ".grok", "jev-hands.json");

function loadCfg() {
  const defaults = {
    mode: "shadow",
    noulAllow: 0.55,
    confirmRisk: 1.5, // score 0..3 scale → ≥1.5 confirm, ≥2.5 block
    blockRisk: 2.5,
    endpoint: "https://api.typesafe.ai/v1/systemone",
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
  return cfg;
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

  const body = {
    model: cfg.model || "jev-latest",
    state: {
      action,
      ...state,
      policy:
        "Draft-first. No LIVE Stripe, payTo, or chat 301 without the owner's LIVE. The owner has the last word on undo-hard actions.",
    },
    questions: questionsFor(action),
  };

  const urls = [
    cfg.endpoint || "https://api.typesafe.ai/v1/systemone",
    "https://api.typesafe.ai/v1/systemone",
  ];

  let lastErr = null;
  for (const url of [...new Set(urls)]) {
    try {
      const res = await fetch(url, {
        method: "POST",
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

const args = parseArgs(process.argv);
if (args.help) {
  console.log(`jev-gate — Jev hands for Grok Build seats
Usage: jev-gate --action browser|research|spawn|irreversible|tool --state '{"goal":"..."}'
Env: TYPESAFE_API_KEY|JEV_API_KEY, JEV_HANDS_MODE=shadow|live|off
Exit: 0 allow · 10 confirm · 20 block · 2 misconfig`);
  process.exit(0);
}

const cfg = loadCfg();
const action = String(args.action || "tool").toLowerCase();
const state = args.state || {};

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
  logical = {
    verdict: decided.reason === "no_key" && cfg.mode === "live" ? "misconfig" : cfg.mode === "live" ? "block" : "allow",
    reason: decided.reason || "no_decide",
  };
} else {
  logical = decideVerdict(cfg, action, answers, state);
}

const shadowWould = cfg.mode === "shadow" ? logical.verdict : undefined;
const effective = cfg.mode === "shadow" ? "allow" : logical.verdict;

const coords = clickCoords(state);
const out = {
  mode: cfg.mode,
  action,
  verdict: effective,
  reason: logical.reason,
  shadowWould,
  answers,
  upstream,
  lastErr: decided.ok ? undefined : decided.lastErr,
  ...(coords || {}),
};
logLine(cfg, out);
console.log(JSON.stringify(out));

if (effective === "misconfig") process.exit(2);
if (effective === "block") process.exit(20);
if (effective === "confirm") process.exit(10);
process.exit(0);
