/**
 * Shared model-routing library.
 *
 * Live state lives in ~/.cursor/model-routing/ (overridable via MODEL_ROUTING_HOME).
 * This module never writes approved.json — only approve.mjs does that.
 *
 * The local model catalog may contain account identifiers. Callers must use
 * catalogModelIds() and never persist raw catalog JSON.
 */

import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export const ROLES = Object.freeze([
  "BUILDER",
  "ARCHITECT",
  "SCRIBE",
  "DEEP",
  "OPERATOR",
  "BULK",
]);

export const TABLE_VERSION = 1;
export const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
export const OVERRIDE_MARKER = /\[model-override:\s*[^\]]+\]/i;
export const HOOK_TAG = "model-routing";

const DEFAULT_CATALOG = join(
  homedir(),
  ".grok",
  "build-desktop",
  "model-catalog.json"
);

export function defaultPaths(env = process.env) {
  const home = env.MODEL_ROUTING_HOME || join(homedir(), ".cursor", "model-routing");
  return {
    stateDir: home,
    approvedPath: join(home, "approved.json"),
    proposalPath: join(home, "proposal.json"),
    historyDir: join(home, "history"),
    catalogPath: env.MODEL_ROUTING_CATALOG || DEFAULT_CATALOG,
  };
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

export function atomicWrite(filePath, contents) {
  ensureDir(dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, contents, "utf8");
  renameSync(tmp, filePath);
}

export function readJson(filePath) {
  if (!existsSync(filePath)) return null;
  const raw = readFileSync(filePath, "utf8");
  return JSON.parse(raw);
}

export function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on("data", (c) => chunks.push(c));
    process.stdin.on("end", () =>
      resolve(Buffer.concat(chunks).toString("utf8"))
    );
    process.stdin.on("error", reject);
  });
}

export function parseHookInput(raw) {
  const text = String(raw || "").trim();
  if (!text) return {};
  return JSON.parse(text);
}

export function respond(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

export function failOpen() {
  respond({});
}

/**
 * Extract model IDs only. Never return account keys or other catalog fields.
 */
export function catalogModelIds(catalog) {
  if (!catalog || typeof catalog !== "object") return null;
  const accounts = catalog.accounts;
  if (!accounts || typeof accounts !== "object") return null;
  const ids = new Set();
  for (const acc of Object.values(accounts)) {
    const options = acc?.slots?.catalog?.value?.options;
    if (!Array.isArray(options)) continue;
    for (const option of options) {
      if (option && typeof option.id === "string" && option.id) ids.add(option.id);
    }
  }
  if (ids.size === 0) return null;
  return [...ids].sort();
}

export function loadCatalogIds(catalogPath) {
  try {
    if (!existsSync(catalogPath)) return { ids: null, error: "missing" };
    const ids = catalogModelIds(JSON.parse(readFileSync(catalogPath, "utf8")));
    if (!ids) return { ids: null, error: "unreadable" };
    return { ids, error: null };
  } catch {
    return { ids: null, error: "unreadable" };
  }
}

export function validateTable(table) {
  const errors = [];
  if (!table || typeof table !== "object") {
    return ["table is not an object"];
  }
  if (table.version !== TABLE_VERSION) {
    errors.push(`version must be ${TABLE_VERSION}`);
  }
  if (!table.roles || typeof table.roles !== "object") {
    errors.push("roles missing");
  } else {
    for (const role of ROLES) {
      const entry = table.roles[role];
      if (!entry || !Array.isArray(entry.slugs) || entry.slugs.length === 0) {
        errors.push(`roles.${role}.slugs must be a non-empty array`);
        continue;
      }
      if (!entry.slugs.every((s) => typeof s === "string" && s.trim())) {
        errors.push(`roles.${role}.slugs must be non-empty strings`);
      }
    }
  }
  if (!table.claudeCode || typeof table.claudeCode !== "object") {
    errors.push("claudeCode missing");
  } else {
    for (const role of ROLES) {
      const families = table.claudeCode[role];
      if (!Array.isArray(families) || families.length === 0) {
        errors.push(`claudeCode.${role} must be a non-empty array`);
      }
    }
  }
  if (!Array.isArray(table.superseded)) {
    errors.push("superseded must be an array");
  } else {
    table.superseded.forEach((item, i) => {
      if (!item || typeof item.prefix !== "string" || !item.prefix) {
        errors.push(`superseded[${i}].prefix required`);
      }
      if (typeof item.replacement !== "string" || !item.replacement) {
        errors.push(`superseded[${i}].replacement required`);
      }
    });
  }
  if (!Array.isArray(table.catalogIdsAtApproval)) {
    errors.push("catalogIdsAtApproval must be an array");
  }
  if (typeof table.approvedAt !== "string" && table.approvedAt != null) {
    errors.push("approvedAt must be an ISO string when present");
  }
  return errors;
}

export function loadApproved(approvedPath) {
  const table = readJson(approvedPath);
  if (!table) return { table: null, error: "missing" };
  const errors = validateTable(table);
  if (errors.length) return { table: null, error: "corrupt", details: errors };
  return { table, error: null };
}

function sameIdSet(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((id, i) => id === right[i]);
}

/**
 * A slug is still in the catalog when any catalog id equals the slug or is a
 * prefix of it (catalog id `grok-4.7` covers slug `grok-4.7-medium`).
 * Also try the slug with a leading `cursor-` stripped.
 */
export function slugCoveredByCatalog(slug, catalogIds) {
  if (!slug || !Array.isArray(catalogIds)) return false;
  const candidates = [slug];
  if (slug.startsWith("cursor-")) candidates.push(slug.slice("cursor-".length));
  for (const id of catalogIds) {
    for (const candidate of candidates) {
      if (candidate === id) return true;
      if (candidate.startsWith(id + "-")) return true;
    }
  }
  return false;
}

export function assessStaleness({ table, catalogIds, catalogError, now = Date.now() }) {
  const reasons = [];
  if (!table) {
    return { stale: true, reasons: ["no-approved-table"] };
  }
  if (table.approvedAt) {
    const approvedMs = Date.parse(table.approvedAt);
    if (Number.isFinite(approvedMs) && now - approvedMs >= STALE_AFTER_MS) {
      reasons.push("expired");
    }
  } else {
    reasons.push("expired");
  }
  if (catalogError === "missing" || catalogError === "unreadable") {
    reasons.push("catalog-unavailable");
  } else if (catalogIds) {
    const previous = table.catalogIdsAtApproval || [];
    if (previous.length > 0 && !sameIdSet(previous, catalogIds)) {
      reasons.push("catalog-changed");
    }
    const missing = [];
    for (const role of ROLES) {
      for (const slug of table.roles[role].slugs) {
        if (!slugCoveredByCatalog(slug, catalogIds)) missing.push(slug);
      }
    }
    if (missing.length) reasons.push("approved-model-missing");
  }
  return { stale: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function matchSuperseded(slug, table) {
  if (!slug || !table) return null;
  const items = table.superseded || [];
  let best = null;
  for (const item of items) {
    const prefix = item.prefix;
    if (!prefix) continue;
    const hit =
      slug === prefix ||
      slug.startsWith(prefix + "-") ||
      slug.startsWith(prefix);
    if (!hit) continue;
    if (!best || prefix.length > best.prefix.length) best = item;
  }
  return best;
}

export function firstAvailableSlug(role, table, liveSlugs) {
  const slugs = table?.roles?.[role]?.slugs;
  if (!Array.isArray(slugs)) return null;
  if (!liveSlugs) return slugs[0];
  const live = new Set(liveSlugs);
  return slugs.find((s) => live.has(s)) || null;
}

export function detectRole(text) {
  if (!text) return null;
  const match = String(text).match(
    /\b(?:role|model_role)\s*[:=]?\s*(BUILDER|ARCHITECT|SCRIBE|DEEP|OPERATOR|BULK)\b/i
  );
  if (match) return match[1].toUpperCase();
  return null;
}

export function replacementFor(slug, table, prompt) {
  const role = detectRole(prompt);
  if (role && table?.roles?.[role]?.slugs?.[0]) return table.roles[role].slugs[0];
  const hit = matchSuperseded(slug, table);
  return hit?.replacement || null;
}

export function formatTableMarkdown(table) {
  if (!table) return "_No approved routing table._";
  const lines = [
    "| Role | First choice | Fallbacks | Claude Code |",
    "| --- | --- | --- | --- |",
  ];
  for (const role of ROLES) {
    const slugs = table.roles[role].slugs;
    const claude = (table.claudeCode[role] || []).join(" → ");
    lines.push(
      `| ${role} | \`${slugs[0]}\` | ${slugs
        .slice(1)
        .map((s) => `\`${s}\``)
        .join(", ") || "—"} | ${claude} |`
    );
  }
  return lines.join("\n");
}

export function diffTables(current, next) {
  const rows = [];
  for (const role of ROLES) {
    const before = current?.roles?.[role]?.slugs?.join(" → ") || "(none)";
    const after = next?.roles?.[role]?.slugs?.join(" → ") || "(none)";
    if (before !== after) {
      rows.push({ role, before, after });
    }
  }
  const beforeClaude = JSON.stringify(current?.claudeCode || {});
  const afterClaude = JSON.stringify(next?.claudeCode || {});
  if (beforeClaude !== afterClaude) {
    rows.push({
      role: "claudeCode",
      before: beforeClaude,
      after: afterClaude,
    });
  }
  const beforeSup = JSON.stringify(current?.superseded || []);
  const afterSup = JSON.stringify(next?.superseded || []);
  if (beforeSup !== afterSup) {
    rows.push({
      role: "superseded",
      before: `${(current?.superseded || []).length} entries`,
      after: `${(next?.superseded || []).length} entries`,
    });
  }
  return rows;
}

export function formatDiff(rows) {
  if (!rows.length) return "No role, Claude Code, or superseded-map changes.";
  return [
    "| What | Current | Proposed |",
    "| --- | --- | --- |",
    ...rows.map((r) => `| ${r.role} | ${r.before} | ${r.after} |`),
  ].join("\n");
}

export function sessionContext({ table, stale, reasons, chatModel, pendingProposal }) {
  const lines = [
    "## Shared model routing",
    "",
    "This table is machine-wide. It overrides any per-repo family ladder or prefix table.",
    "Plans name a **role**. Dispatch the first approved slug for that role. If it is not in the live Task-tool list, use the next approved slug. If none remain, stop and ask — never `inherit`, never invent a slug.",
    "Do not write model versions into plans. Log `[WS id] ROLE → slug — outcome` in `.cursor/active_sprint/TASK_LOG.md`.",
    "A `[model-override: reason]` marker in a Task prompt is the only way to dispatch a superseded slug, and only when the user explicitly asked for that model.",
    "",
  ];
  if (!table) {
    lines.push(
      "No approved routing table is installed yet. Do not invent slugs. Ask the user to authorize the pending proposal (skill `reassess-models`) by running `approve.mjs` in an external terminal.",
      ""
    );
    if (pendingProposal) {
      lines.push("Pending proposal:", "", formatTableMarkdown(pendingProposal), "");
    }
  } else {
    const approvedAt = table.approvedAt || "unknown";
    lines.push(`Approved: ${approvedAt}${stale ? " — **STALE**" : ""}`, "");
    lines.push(formatTableMarkdown(table), "");
    if (stale) {
      lines.push(
        `Stale because: ${reasons.join(", ")}. Keep using the approved table; do not adopt new models. Prompt the user to reassess (skill \`reassess-models\`). Nothing goes live until they authorize it.`,
        ""
      );
    }
  }
  if (chatModel) {
    const hit = table ? matchSuperseded(chatModel, table) : null;
    if (hit) {
      lines.push(
        `This chat's model \`${chatModel}\` is superseded. A hook cannot change the picker — switch manually to \`${hit.replacement}\` (or the approved slug for this session's role).`,
        ""
      );
    }
  }
  return lines.join("\n");
}

export function pathTouchesApproved(filePath, approvedPath) {
  if (!filePath || !approvedPath) return false;
  const normalize = (p) => String(p).replace(/[\\/]+/g, sep).toLowerCase();
  return normalize(filePath) === normalize(approvedPath);
}

export function commandTouchesApprove(command) {
  if (!command) return false;
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(command).replace(/\r/g, "")))) {
    tokens.push(m[1] || m[2] || m[3]);
  }
  if (!tokens.length) return false;
  let i = 0;
  while (
    i < tokens.length &&
    (/^[A-Za-z_][\w]*=/.test(tokens[i]) || tokens[i] === "&")
  ) {
    i += 1;
  }
  const cmd = tokens[i] || "";
  const isNode = /(^|[\\/])node(\.exe)?$/i.test(cmd);
  if (!isNode) return false;
  return tokens
    .slice(i + 1)
    .some((t) => /(?:^|[\\/])approve\.mjs$/i.test(String(t).replace(/\\/g, "/")));
}

export function isBlankOrInherit(slug) {
  if (!slug) return true;
  const s = String(slug).trim().toLowerCase();
  return s === "" || s === "inherit" || s === "default" || s === "auto" || s === "auto-smart";
}
