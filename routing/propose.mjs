#!/usr/bin/env node
/**
 * Validate a proposed routing table and write ~/.cursor/model-routing/proposal.json.
 * Does not touch approved.json.
 *
 * Usage:
 *   node propose.mjs <proposal.json>
 *   node propose.mjs --stdin
 */
import {
  atomicWrite,
  defaultPaths,
  diffTables,
  ensureDir,
  formatDiff,
  formatTableMarkdown,
  loadApproved,
  loadCatalogIds,
  readJson,
  TABLE_VERSION,
  validateTable,
} from "./lib.mjs";
import { readFileSync } from "node:fs";

function usage() {
  console.error("Usage: node propose.mjs <proposal.json> | --stdin");
  process.exit(2);
}

const args = process.argv.slice(2);
if (!args.length) usage();

let raw;
if (args[0] === "--stdin") {
  raw = readFileSync(0, "utf8");
} else {
  raw = readFileSync(args[0], "utf8");
}

let table;
try {
  table = JSON.parse(raw);
} catch (err) {
  console.error("Invalid JSON:", err.message);
  process.exit(1);
}

table.version = table.version ?? TABLE_VERSION;
const errors = validateTable(table);
if (errors.length) {
  console.error("Proposal failed validation:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}

const paths = defaultPaths();
ensureDir(paths.stateDir);
const { table: current } = loadApproved(paths.approvedPath);
const { ids, error } = loadCatalogIds(paths.catalogPath);
if (ids) table.catalogIdsAtApproval = ids;
else if (!Array.isArray(table.catalogIdsAtApproval)) table.catalogIdsAtApproval = [];
if (error) {
  console.error(`Note: catalog ${error}; catalogIdsAtApproval left as ${table.catalogIdsAtApproval.length} ids.`);
}

atomicWrite(paths.proposalPath, JSON.stringify(table, null, 2) + "\n");

const rows = diffTables(current, table);
console.log("Wrote proposal to", paths.proposalPath);
console.log("");
console.log("Proposed table:");
console.log(formatTableMarkdown(table));
console.log("");
console.log("Changes vs current approved table:");
console.log(formatDiff(rows));
console.log("");
console.log(
  "Nothing is live. Authorize in an external terminal:\n  node routing/approve.mjs"
);
