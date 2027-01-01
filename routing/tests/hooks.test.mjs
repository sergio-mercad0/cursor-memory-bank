import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  makeHarness,
  runHook,
  runNode,
  routingDir,
  sampleTable,
} from "./helpers.mjs";

describe("session-start.mjs", () => {
  it("injects the approved table when fresh", () => {
    const h = makeHarness({
      approved: sampleTable({ approvedAt: new Date().toISOString() }),
    });
    const { json } = runHook(
      "session-start.mjs",
      { hook_event_name: "sessionStart", model: "grok-4.7-high" },
      h.env
    );
    assert.match(json.additional_context, /Shared model routing/);
    assert.match(json.additional_context, /grok-4.7-medium/);
    assert.doesNotMatch(json.additional_context, /\*\*STALE\*\*/);
  });

  it("marks stale and prompts reassessment when the catalog changed", () => {
    const h = makeHarness({
      catalogIds: ["claude-opus-5-6", "composer-2.5", "grok-4.7", "grok-4.8"],
      approved: sampleTable({ approvedAt: new Date().toISOString() }),
    });
    const { json } = runHook(
      "session-start.mjs",
      { hook_event_name: "sessionStart", model: "cursor-grok-4.6-high-fast" },
      h.env
    );
    assert.match(json.additional_context, /STALE/);
    assert.match(json.additional_context, /reassess-models/);
    assert.match(json.additional_context, /superseded/);
  });

  it("fail-opens on garbage stdin", () => {
    const h = makeHarness();
    const result = runNode(join(routingDir, "session-start.mjs"), {
      env: h.env,
      input: "{not json",
    });
    assert.equal(result.status, 0);
    assert.equal((result.stdout || "").trim(), "{}");
  });
});

describe("guard-task.mjs", () => {
  it("denies a superseded Task model and names the replacement", () => {
    const h = makeHarness({
      approved: sampleTable({ approvedAt: new Date().toISOString() }),
    });
    const { json } = runHook(
      "guard-task.mjs",
      {
        hook_event_name: "preToolUse",
        tool_name: "Task",
        tool_input: {
          model: "cursor-grok-4.6-high-fast",
          prompt: "implement the widget",
        },
      },
      h.env
    );
    assert.equal(json.permission, "deny");
    assert.match(json.agent_message, /grok-4.7-medium/);
  });

  it("allows a superseded model when the override marker is present", () => {
    const h = makeHarness();
    const { json } = runHook(
      "guard-task.mjs",
      {
        hook_event_name: "preToolUse",
        tool_name: "Task",
        tool_input: {
          model: "cursor-grok-4.6-high-fast",
          prompt: "User insisted. [model-override: keep 4.6 for this repro]",
        },
      },
      h.env
    );
    assert.equal(json.permission, "allow");
  });

  it("denies subagentStart the same way", () => {
    const h = makeHarness();
    const { json } = runHook(
      "guard-task.mjs",
      {
        hook_event_name: "subagentStart",
        subagent_type: "generalPurpose",
        subagent_model: "cursor-grok-4.6-high-fast",
        task: "role: BUILDER do the thing",
      },
      h.env
    );
    assert.equal(json.permission, "deny");
    assert.match(json.agent_message, /grok-4.7-medium/);
  });

  it("allows when no table is installed", () => {
    const h = makeHarness({ approved: false });
    const { json } = runHook(
      "guard-task.mjs",
      {
        hook_event_name: "preToolUse",
        tool_name: "Task",
        tool_input: { model: "cursor-grok-4.6-high-fast", prompt: "x" },
      },
      h.env
    );
    assert.equal(json.permission, "allow");
  });

  it("allows inherit / omitted models", () => {
    const h = makeHarness();
    const { json } = runHook(
      "guard-task.mjs",
      {
        hook_event_name: "preToolUse",
        tool_name: "Task",
        tool_input: { model: "inherit", prompt: "x" },
      },
      h.env
    );
    assert.equal(json.permission, "allow");
  });
});

describe("guard-approval.mjs", () => {
  it("denies approve.mjs to agent shells", () => {
    const h = makeHarness();
    const { json } = runHook(
      "guard-approval.mjs",
      {
        hook_event_name: "beforeShellExecution",
        command: "node routing/approve.mjs --publish .",
      },
      h.env
    );
    assert.equal(json.permission, "deny");
  });

  it("allows commands that only mention approve.mjs in a message", () => {
    const h = makeHarness();
    const { json } = runHook(
      "guard-approval.mjs",
      {
        hook_event_name: "beforeShellExecution",
        command:
          'gh pr create --body "Authorize with node routing/approve.mjs --publish ."',
      },
      h.env
    );
    assert.equal(json.permission, "allow");
  });

  it("denies Write to approved.json", () => {
    const h = makeHarness();
    const { json } = runHook(
      "guard-approval.mjs",
      {
        hook_event_name: "preToolUse",
        tool_name: "Write",
        tool_input: { path: h.env.MODEL_ROUTING_HOME + "\\approved.json" },
      },
      h.env
    );
    assert.equal(json.permission, "deny");
  });

  it("allows unrelated shell commands", () => {
    const h = makeHarness();
    const { json } = runHook(
      "guard-approval.mjs",
      { hook_event_name: "beforeShellExecution", command: "git status" },
      h.env
    );
    assert.equal(json.permission, "allow");
  });
});
