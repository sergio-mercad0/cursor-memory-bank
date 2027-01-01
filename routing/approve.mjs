#!/usr/bin/env node
/**
 * The only supported writer of approved.json.
 *
 * Must be run from an interactive terminal (Windows Terminal / cmd / PowerShell
 * outside Cursor). Agents are denied this command by guard-approval.mjs.
 *
 * Usage:
 *   node approve.mjs
 *   node approve.mjs --publish <repo-root>
 */
import {
  atomicWrite,
  defaultPaths,
  diffTables,
  ensureDir,
  formatDiff,
  loadApproved,
  readJson,
  validateTable,
} from "./lib.mjs";
import { existsSync, copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as stdinStream, stdout as stdoutStream } from "node:process";

function die(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

const args = process.argv.slice(2);
const publishIdx = args.indexOf("--publish");
const publishRoot = publishIdx >= 0 ? args[publishIdx + 1] : null;

if (!process.stdin.isTTY) {
  die(
    "approve.mjs must run in an interactive terminal so a human can authorize the table.\n" +
      "Open Windows Terminal / cmd outside Cursor, then:\n" +
      "  node routing/approve.mjs\n" +
      "Agents cannot authorize this."
  );
}

const paths = defaultPaths();
const proposal = readJson(paths.proposalPath);
if (!proposal) die(`No proposal at ${paths.proposalPath}. Run propose.mjs first.`);
const errors = validateTable(proposal);
if (errors.length) die("Proposal is invalid:\n - " + errors.join("\n - "));

const { table: current } = loadApproved(paths.approvedPath);
const rows = diffTables(current, proposal);
console.log("Authorize this routing table?");
console.log("");
console.log(formatDiff(rows));
console.log("");
console.log("Type APPROVE to write approved.json. Anything else aborts.");

const rl = createInterface({ input: stdinStream, output: stdoutStream });
const answer = (await rl.question("> ")).trim();
rl.close();
if (answer !== "APPROVE") {
  console.log("Aborted. approved.json unchanged.");
  process.exit(0);
}

proposal.approvedAt = new Date().toISOString();
proposal.approvedBy = "user";

ensureDir(paths.historyDir);
if (current) {
  const stamp = (current.approvedAt || "previous").replace(/[:.]/g, "-");
  atomicWrite(
    join(paths.historyDir, `${stamp}.json`),
    JSON.stringify(current, null, 2) + "\n"
  );
}

atomicWrite(paths.approvedPath, JSON.stringify(proposal, null, 2) + "\n");
console.log("Wrote", paths.approvedPath);

if (publishRoot) {
  const destDir = join(publishRoot, "routing", "published");
  mkdirSync(destDir, { recursive: true });
  const dest = join(destDir, "approved.json");
  copyFileSync(paths.approvedPath, dest);
  console.log("Published copy:", dest);
}

if (existsSync(paths.proposalPath)) {
  // Keep proposal as the last authorized snapshot for sessionStart fallback.
  atomicWrite(paths.proposalPath, JSON.stringify(proposal, null, 2) + "\n");
}
