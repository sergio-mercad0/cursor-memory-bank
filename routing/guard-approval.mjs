#!/usr/bin/env node
/**
 * Agents must not write approved.json or run approve.mjs.
 * Authorization is an interactive command the user runs outside Cursor.
 * Fail-open on parse errors that are not an approval attempt.
 */
import {
  commandTouchesApprove,
  defaultPaths,
  failOpen,
  parseHookInput,
  pathTouchesApproved,
  readStdin,
  respond,
} from "./lib.mjs";

const DENY_MSG =
  "The routing table is user-authorized only. Run `node routing/approve.mjs` in an external terminal (Windows Terminal / cmd), not from an agent shell.";

try {
  const input = parseHookInput(await readStdin());
  const event = input.hook_event_name || "";
  const paths = defaultPaths();

  if (event === "beforeShellExecution") {
    if (commandTouchesApprove(input.command)) {
      respond({
        permission: "deny",
        agent_message: DENY_MSG,
        user_message:
          "approve.mjs cannot run inside Cursor. Open an external terminal and run it there after reviewing the comparison.",
      });
      process.exit(0);
    }
    respond({ permission: "allow" });
    process.exit(0);
  }

  if (event === "preToolUse") {
    const tool = String(input.tool_name || "");
    const filePath =
      input.tool_input?.path ||
      input.tool_input?.file_path ||
      input.file_path ||
      "";
    const writes =
      /^(Write|StrReplace|Delete|EditNotebook)$/i.test(tool) ||
      event === "preToolUse";
    if (
      writes &&
      filePath &&
      pathTouchesApproved(filePath, paths.approvedPath)
    ) {
      respond({
        permission: "deny",
        agent_message: DENY_MSG,
        user_message: "Direct edits to approved.json are blocked.",
      });
      process.exit(0);
    }
    respond({ permission: "allow" });
    process.exit(0);
  }

  respond({});
} catch {
  failOpen();
}
