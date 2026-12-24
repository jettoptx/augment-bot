#!/usr/bin/env node
import { runSwap } from "../src/swap.js";

function arg(name, fallback = "") {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] ?? fallback;
}

const amount = arg("amount", "1000000");
const confirm = process.argv.includes("--confirm");

try {
  const result = await runSwap({ amount, confirm, env: process.env });
  if (result.error) {
    console.error(result.error);
    process.exit(confirm ? 1 : 0);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
