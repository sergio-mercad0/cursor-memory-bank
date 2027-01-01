import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

export const routingDir = dirname(fileURLToPath(new URL(".", import.meta.url)));

export function sampleTable(overrides = {}) {
  return {
    version: 1,
    approvedAt: "2026-12-01T00:00:00.000Z",
    approvedBy: "user",
    catalogIdsAtApproval: ["claude-opus-5-6", "composer-2.5", "grok-4.7"],
    roles: {
      BUILDER: { slugs: ["grok-4.7-medium", "composer-2.5"] },
      ARCHITECT: { slugs: ["grok-4.7-high", "claude-opus-5-6-high"] },
      DEEP: { slugs: ["claude-opus-5-6-high", "grok-4.7-xhigh"] },
      SCRIBE: { slugs: ["composer-2.5", "grok-4.7-low"] },
      OPERATOR: { slugs: ["composer-2.5", "grok-4.7-low"] },
      BULK: { slugs: ["composer-2.5", "grok-4.7-low"] },
    },
    claudeCode: {
      ARCHITECT: ["Fable", "Opus"],
      DEEP: ["Opus", "Fable"],
      BUILDER: ["Opus", "Sonnet"],
      OPERATOR: ["Sonnet", "Opus"],
      SCRIBE: ["Sonnet", "Haiku"],
      BULK: ["Sonnet", "Haiku"],
    },
    superseded: [
      { prefix: "cursor-grok-4.6", replacement: "grok-4.7-medium", roleHint: "BUILDER" },
      { prefix: "cursor-grok-4.5", replacement: "grok-4.7-medium", roleHint: "BUILDER" },
      { prefix: "claude-opus-5-5", replacement: "claude-opus-5-6-high", roleHint: "DEEP" },
      { prefix: "claude-opus-5-thinking", replacement: "claude-opus-5-6-high", roleHint: "DEEP" },
      { prefix: "claude-sonnet-5", replacement: "claude-opus-5-6-high", roleHint: "DEEP" },
      { prefix: "claude-fable-", replacement: "claude-opus-5-6-high", roleHint: "DEEP" },
      { prefix: "gpt-5.6-terra", replacement: "composer-2.5", roleHint: "SCRIBE" },
      { prefix: "gpt-5.6-sol", replacement: "composer-2.5", roleHint: "OPERATOR" },
    ],
    notes: "test fixture",
    ...overrides,
  };
}

export function sampleCatalog(ids) {
  return {
    version: 1,
    accounts: {
      "test-account": {
        usedAtMs: 0,
        slots: {
          catalog: {
            value: {
              options: ids.map((id) => ({ id, label: id, group: "test" })),
            },
          },
        },
      },
    },
  };
}

export function makeHarness(opts = {}) {
  const root = mkdtempSync(join(tmpdir(), "model-routing-"));
  const stateDir = join(root, "state");
  const catalogPath = join(root, "catalog.json");
  const cursorHome = join(root, "cursor-home");
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(join(cursorHome, "hooks"), { recursive: true });
  const ids = opts.catalogIds || ["claude-opus-5-6", "composer-2.5", "grok-4.7"];
  writeFileSync(catalogPath, JSON.stringify(sampleCatalog(ids)), "utf8");
  if (opts.approved !== false) {
    writeFileSync(
      join(stateDir, "approved.json"),
      JSON.stringify(opts.approved || sampleTable(), null, 2),
      "utf8"
    );
  }
  if (opts.proposal) {
    writeFileSync(
      join(stateDir, "proposal.json"),
      JSON.stringify(opts.proposal, null, 2),
      "utf8"
    );
  }
  return {
    root,
    stateDir,
    catalogPath,
    cursorHome,
    env: {
      ...process.env,
      MODEL_ROUTING_HOME: stateDir,
      MODEL_ROUTING_CATALOG: catalogPath,
      CURSOR_HOME: cursorHome,
    },
  };
}

export function runNode(script, { env, input, args = [] } = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    input: input || "",
    env,
    encoding: "utf8",
    timeout: 15000,
  });
  return result;
}

export function runHook(file, payload, env) {
  const result = runNode(join(routingDir, file), {
    env,
    input: JSON.stringify(payload),
  });
  let json = {};
  const out = (result.stdout || "").trim();
  if (out) {
    try {
      json = JSON.parse(out.split("\n").filter(Boolean).at(-1));
    } catch {
      json = { parseError: out };
    }
  }
  return { ...result, json };
}

export function read(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}
