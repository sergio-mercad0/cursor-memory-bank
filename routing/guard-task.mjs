#!/usr/bin/env node
/**
 * Blocks Task/subagent dispatches that use a superseded model unless the
 * prompt contains [model-override: reason]. Fail-open on any internal error.
 */
import {
  defaultPaths,
  failOpen,
  loadApproved,
  matchSuperseded,
  replacementFor,
  OVERRIDE_MARKER,
  parseHookInput,
  readStdin,
  respond,
  isBlankOrInherit,
} from "./lib.mjs";

function allow() {
  respond({ permission: "allow" });
}

function deny(agentMessage, userMessage) {
  respond({
    permission: "deny",
    agent_message: agentMessage,
    user_message: userMessage,
  });
}

try {
  const input = parseHookInput(await readStdin());
  const event = input.hook_event_name || "";
  const paths = defaultPaths();
  const { table } = loadApproved(paths.approvedPath);
  if (!table) {
    allow();
    process.exit(0);
  }

  const toolName = input.tool_name || "";
  const isTask =
    event === "preToolUse" && String(toolName).toLowerCase() === "task";
  const isSubagent = event === "subagentStart";
  if (!isTask && !isSubagent) {
    allow();
    process.exit(0);
  }

  const slug = isTask
    ? input.tool_input?.model
    : input.subagent_model || input.model;
  const prompt = isTask
    ? `${input.tool_input?.prompt || ""}\n${input.tool_input?.description || ""}`
    : `${input.task || ""}\n${input.description || ""}`;

  if (isBlankOrInherit(slug)) {
    allow();
    process.exit(0);
  }

  const hit = matchSuperseded(slug, table);
  if (!hit) {
    allow();
    process.exit(0);
  }

  if (OVERRIDE_MARKER.test(prompt)) {
    allow();
    process.exit(0);
  }

  const replacement = replacementFor(slug, table, prompt) || hit.replacement;
  const message =
    `Model \`${slug}\` is superseded. Dispatch \`${replacement}\` instead ` +
    `(shared routing table, approved ${table.approvedAt || "unknown"}). ` +
    `If the user explicitly asked for ${slug}, retry with ` +
    `\`[model-override: <their reason>]\` in the Task prompt.`;

  deny(message, `Blocked superseded model ${slug}; use ${replacement}.`);
} catch {
  failOpen();
}
