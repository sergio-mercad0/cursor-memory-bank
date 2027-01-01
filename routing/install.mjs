#!/usr/bin/env node
/**
 * Install or uninstall user-level hooks + the reassess-models skill.
 *
 * Safe to rerun. Merges into ~/.cursor/hooks.json without dropping foreign hooks.
 *
 * Usage:
 *   node install.mjs
 *   node install.mjs --uninstall
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { HOOK_TAG } from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const cursorHome = process.env.CURSOR_HOME || join(homedir(), ".cursor");
const hooksJsonPath = join(cursorHome, "hooks.json");
const installDir = join(cursorHome, "hooks", HOOK_TAG);
const skillDest = join(cursorHome, "skills", "reassess-models");
const uninstall = process.argv.includes("--uninstall");

const HOOK_FILES = [
  "lib.mjs",
  "session-start.mjs",
  "guard-task.mjs",
  "guard-approval.mjs",
];

function ourCommand(file) {
  return `node ./hooks/${HOOK_TAG}/${file}`;
}

function isOurs(entry) {
  const command = String(entry?.command || "");
  return (
    command.includes(`/hooks/${HOOK_TAG}/`) ||
    command.includes(`\\hooks\\${HOOK_TAG}\\`) ||
    command.includes("probe-log.mjs")
  );
}

const OUR_HOOKS = {
  sessionStart: [{ command: ourCommand("session-start.mjs") }],
  preToolUse: [
    { command: ourCommand("guard-task.mjs"), matcher: "Task" },
    {
      command: ourCommand("guard-approval.mjs"),
      matcher: "Write|StrReplace|Delete|EditNotebook",
    },
  ],
  subagentStart: [{ command: ourCommand("guard-task.mjs") }],
  beforeShellExecution: [
    { command: ourCommand("guard-approval.mjs"), matcher: "approve\\.mjs" },
  ],
};

function readHooks() {
  if (!existsSync(hooksJsonPath)) return { version: 1, hooks: {} };
  try {
    const parsed = JSON.parse(readFileSync(hooksJsonPath, "utf8"));
    if (!parsed || typeof parsed !== "object") return { version: 1, hooks: {} };
    parsed.version = parsed.version || 1;
    parsed.hooks = parsed.hooks && typeof parsed.hooks === "object" ? parsed.hooks : {};
    return parsed;
  } catch {
    throw new Error(`Could not parse ${hooksJsonPath}`);
  }
}

function mergeHooks(existing) {
  const hooks = { ...existing.hooks };
  for (const [event, entries] of Object.entries(OUR_HOOKS)) {
    const current = Array.isArray(hooks[event]) ? hooks[event] : [];
    const kept = current.filter((e) => !isOurs(e));
    hooks[event] = [...kept, ...entries];
  }
  return { version: existing.version || 1, hooks };
}

function stripOurs(existing) {
  const hooks = {};
  for (const [event, entries] of Object.entries(existing.hooks || {})) {
    const kept = (entries || []).filter((e) => !isOurs(e));
    if (kept.length) hooks[event] = kept;
  }
  return { version: existing.version || 1, hooks };
}

if (uninstall) {
  const next = stripOurs(readHooks());
  writeFileSync(hooksJsonPath, JSON.stringify(next, null, 2) + "\n", "utf8");
  rmSync(installDir, { recursive: true, force: true });
  rmSync(skillDest, { recursive: true, force: true });
  console.log("Uninstalled model-routing hooks and skill.");
  console.log("Left ~/.cursor/model-routing/ (approved table) in place.");
  process.exit(0);
}

mkdirSync(installDir, { recursive: true });
for (const file of HOOK_FILES) {
  copyFileSync(join(here, file), join(installDir, file));
}

mkdirSync(skillDest, { recursive: true });
copyFileSync(
  join(here, "skill", "reassess-models", "SKILL.md"),
  join(skillDest, "SKILL.md")
);

const merged = mergeHooks(readHooks());
writeFileSync(hooksJsonPath, JSON.stringify(merged, null, 2) + "\n", "utf8");

console.log("Installed:");
console.log("  hooks:", installDir);
console.log("  hooks.json:", hooksJsonPath);
console.log("  skill:", skillDest);
console.log("State directory remains ~/.cursor/model-routing/ (created on first propose).");
