import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  catalogModelIds,
  slugCoveredByCatalog,
  assessStaleness,
  validateTable,
  matchSuperseded,
  replacementFor,
  diffTables,
  STALE_AFTER_MS,
  loadApproved,
  OVERRIDE_MARKER,
  commandTouchesApprove,
} from "../lib.mjs";
import { sampleTable, sampleCatalog } from "./helpers.mjs";

describe("catalogModelIds", () => {
  it("returns only option ids", () => {
    const ids = catalogModelIds(sampleCatalog(["composer-2.5", "grok-4.7"]));
    assert.deepEqual(ids, ["composer-2.5", "grok-4.7"]);
  });
  it("returns null for a malformed catalog", () => {
    assert.equal(catalogModelIds({ accounts: {} }), null);
    assert.equal(catalogModelIds(null), null);
  });
});

describe("slugCoveredByCatalog", () => {
  const ids = ["composer-2.5", "grok-4.7", "claude-opus-5-6"];
  it("matches catalog id prefixes of task slugs", () => {
    assert.equal(slugCoveredByCatalog("grok-4.7-medium", ids), true);
    assert.equal(slugCoveredByCatalog("composer-2.5", ids), true);
    assert.equal(slugCoveredByCatalog("claude-opus-5-6-high", ids), true);
  });
  it("strips a cursor- prefix", () => {
    assert.equal(slugCoveredByCatalog("cursor-grok-4.7-high", ["grok-4.7"]), true);
  });
  it("rejects unknown families", () => {
    assert.equal(slugCoveredByCatalog("cursor-grok-4.6-high", ids), false);
  });
});

describe("validateTable", () => {
  it("accepts a complete table", () => {
    assert.deepEqual(validateTable(sampleTable()), []);
  });
  it("rejects a missing role", () => {
    const bad = sampleTable();
    delete bad.roles.DEEP;
    assert.ok(validateTable(bad).some((e) => /DEEP/.test(e)));
  });
});

describe("assessStaleness", () => {
  const table = sampleTable();
  const ids = table.catalogIdsAtApproval;

  it("is fresh when catalog ids match and the table is recent", () => {
    const now = Date.parse(table.approvedAt) + 1000;
    const result = assessStaleness({ table, catalogIds: ids, now });
    assert.equal(result.stale, false);
  });

  it("is stale when the catalog changed", () => {
    const result = assessStaleness({
      table,
      catalogIds: [...ids, "grok-4.8"],
      now: Date.parse(table.approvedAt) + 1000,
    });
    assert.equal(result.stale, true);
    assert.ok(result.reasons.includes("catalog-changed"));
  });

  it("is stale when 30 days have passed", () => {
    const result = assessStaleness({
      table,
      catalogIds: ids,
      now: Date.parse(table.approvedAt) + STALE_AFTER_MS + 1,
    });
    assert.ok(result.reasons.includes("expired"));
  });

  it("is stale when an approved slug is gone", () => {
    const result = assessStaleness({
      table,
      catalogIds: ["composer-2.5"],
      now: Date.parse(table.approvedAt) + 1000,
    });
    assert.ok(result.reasons.includes("approved-model-missing"));
  });

  it("falls back to expiry when the catalog is missing", () => {
    const result = assessStaleness({
      table: sampleTable({ approvedAt: new Date().toISOString() }),
      catalogIds: null,
      catalogError: "missing",
      now: Date.now(),
    });
    assert.ok(result.reasons.includes("catalog-unavailable"));
    assert.equal(result.reasons.includes("catalog-changed"), false);
  });

  it("treats a missing table as stale", () => {
    const result = assessStaleness({ table: null, catalogIds: ids });
    assert.deepEqual(result.reasons, ["no-approved-table"]);
  });
});

describe("loadApproved", () => {
  it("reports corrupt tables", () => {
    const dir = mkdtempSync(join(tmpdir(), "approved-"));
    const path = join(dir, "approved.json");
    writeFileSync(path, JSON.stringify({ version: 1, roles: {} }), "utf8");
    const result = loadApproved(path);
    assert.equal(result.error, "corrupt");
    assert.equal(result.table, null);
  });
  it("reports a missing file", () => {
    assert.equal(loadApproved(join(tmpdir(), "nope.json")).error, "missing");
  });
});

describe("superseded matching", () => {
  const table = sampleTable();
  it("matches the longest prefix", () => {
    const hit = matchSuperseded("cursor-grok-4.6-high-fast", table);
    assert.equal(hit.prefix, "cursor-grok-4.6");
  });
  it("uses the role in the prompt when present", () => {
    const slug = replacementFor(
      "cursor-grok-4.6-high-fast",
      table,
      "dispatched as role ARCHITECT"
    );
    assert.equal(slug, "grok-4.7-high");
  });
  it("falls back to the map replacement", () => {
    assert.equal(
      replacementFor("cursor-grok-4.6-high-fast", table, "no role here"),
      "grok-4.7-medium"
    );
  });
  it("recognizes the override marker", () => {
    assert.ok(OVERRIDE_MARKER.test("please use [model-override: user asked for 4.6]"));
    assert.equal(OVERRIDE_MARKER.test("no marker"), false);
  });
});

describe("commandTouchesApprove", () => {
  it("detects invoking the script, not mentioning it", () => {
    assert.equal(commandTouchesApprove("node routing/approve.mjs"), true);
    assert.equal(
      commandTouchesApprove('node "C:\\x\\routing\\approve.mjs" --publish .'),
      true
    );
    assert.equal(
      commandTouchesApprove(
        'gh pr create --body "node routing/approve.mjs --publish ."'
      ),
      false
    );
  });
});

describe("diffTables", () => {
  it("is empty when tables match", () => {
    const t = sampleTable();
    assert.equal(diffTables(t, t).length, 0);
  });
  it("lists role changes", () => {
    const next = sampleTable();
    next.roles.BUILDER.slugs = ["composer-2.5"];
    const rows = diffTables(sampleTable(), next);
    assert.equal(rows[0].role, "BUILDER");
  });
});
