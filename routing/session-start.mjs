#!/usr/bin/env node
import {
  defaultPaths,
  failOpen,
  loadApproved,
  loadCatalogIds,
  assessStaleness,
  sessionContext,
  parseHookInput,
  readJson,
  readStdin,
  respond,
  validateTable,
} from "./lib.mjs";

try {
  const raw = await readStdin();
  const input = parseHookInput(raw);
  const paths = defaultPaths();
  const { table } = loadApproved(paths.approvedPath);
  const { ids, error } = loadCatalogIds(paths.catalogPath);
  const { stale, reasons } = assessStaleness({
    table,
    catalogIds: ids,
    catalogError: error,
  });
  let pendingProposal = null;
  try {
    const proposal = readJson(paths.proposalPath);
    if (proposal && validateTable(proposal).length === 0) pendingProposal = proposal;
  } catch {
    pendingProposal = null;
  }
  const additional_context = sessionContext({
    table,
    stale,
    reasons,
    chatModel: input.model || input.model_id || null,
    pendingProposal,
  });
  respond({ additional_context });
} catch {
  failOpen();
}
