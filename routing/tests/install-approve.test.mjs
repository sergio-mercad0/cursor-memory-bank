import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  makeHarness,
  runNode,
  routingDir,
  sampleTable,
  read,
} from "./helpers.mjs";

describe("install.mjs", () => {
  it("merges into an existing hooks.json and can uninstall", () => {
    const h = makeHarness({ approved: false });
    mkdirSync(join(h.cursorHome, "hooks"), { recursive: true });
    writeFileSync(
      join(h.cursorHome, "hooks.json"),
      JSON.stringify({
        version: 1,
        hooks: {
          sessionStart: [{ command: "node ./hooks/probe-log.mjs" }],
          afterFileEdit: [{ command: "node ./hooks/format.mjs" }],
        },
      }),
      "utf8"
    );

    const installed = runNode(join(routingDir, "install.mjs"), { env: h.env });
    assert.equal(installed.status, 0, installed.stderr);
    const afterInstall = JSON.parse(
      readFileSync(join(h.cursorHome, "hooks.json"), "utf8")
    );
    const session = afterInstall.hooks.sessionStart.map((e) => e.command);
    assert.ok(session.some((c) => c.includes("model-routing/session-start.mjs")));
    assert.equal(
      session.some((c) => c.includes("probe-log.mjs")),
      false,
      "probe hook should be removed"
    );
    assert.equal(afterInstall.hooks.afterFileEdit.length, 1);
    assert.ok(
      existsSync(join(h.cursorHome, "hooks", "model-routing", "lib.mjs"))
    );
    assert.ok(
      existsSync(join(h.cursorHome, "skills", "reassess-models", "SKILL.md"))
    );

    const uninstalled = runNode(join(routingDir, "install.mjs"), {
      env: h.env,
      args: ["--uninstall"],
    });
    assert.equal(uninstalled.status, 0, uninstalled.stderr);
    const afterUn = JSON.parse(
      readFileSync(join(h.cursorHome, "hooks.json"), "utf8")
    );
    assert.equal(afterUn.hooks.sessionStart, undefined);
    assert.equal(afterUn.hooks.afterFileEdit.length, 1);
    assert.equal(existsSync(join(h.cursorHome, "hooks", "model-routing")), false);
  });
});

describe("propose.mjs and approve.mjs", () => {
  it("writes a proposal without touching approved.json", () => {
    const current = sampleTable({ approvedAt: "2026-12-01T00:00:00.000Z" });
    const h = makeHarness({ approved: current });
    const next = sampleTable({
      approvedAt: undefined,
      notes: "proposed",
      roles: {
        ...current.roles,
        BUILDER: { slugs: ["grok-4.7-high", "composer-2.5"] },
      },
    });
    delete next.approvedAt;
    const proposalFile = join(h.root, "proposal-in.json");
    writeFileSync(proposalFile, JSON.stringify(next), "utf8");
    const before = read(join(h.stateDir, "approved.json"));
    const result = runNode(join(routingDir, "propose.mjs"), {
      env: h.env,
      args: [proposalFile],
    });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /BUILDER/);
    assert.equal(read(join(h.stateDir, "approved.json")), before);
    assert.ok(existsSync(join(h.stateDir, "proposal.json")));
  });

  it("refuses to approve without a TTY", () => {
    const h = makeHarness({
      proposal: sampleTable({ approvedAt: undefined }),
    });
    const before = read(join(h.stateDir, "approved.json"));
    const result = runNode(join(routingDir, "approve.mjs"), { env: h.env });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /interactive terminal/);
    assert.equal(read(join(h.stateDir, "approved.json")), before);
  });
});
