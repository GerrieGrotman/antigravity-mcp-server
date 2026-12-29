import { executeCommandDetailed } from "./commandExecutor.js";
import { CLI } from "../constants.js";
import {
  ConversationSummaryRow,
  listConversationSummaries,
} from "./agyConversationMeta.js";
import { isConversationArchived } from "./agyArchiveStore.js";
import { resolveProjectSelection } from "./agyProjectSelection.js";
import { Logger } from "./logger.js";

/**
 * Saved Antigravity conversations.
 *
 * `agy conversations list --limit 0` is the documented listing command. It
 * prints a fixed-width table (ID SIZE MODIFIED STATUS TITLE) and does not
 * include project or archive state. Project membership comes from
 * conversation_summaries.db. Print-mode conversations have non_top_level=1
 * and are kept.
 */

const CONVERSATION_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RUNNING_STATUSES = new Set([
  "active",
  "CASCADE_RUN_STATUS_RUNNING",
  "CASCADE_RUN_STATUS_BUSY",
  "CASCADE_RUN_STATUS_CANCELING",
  "CASCADE_RUN_STATUS_CANCELLING",
]);

export interface ListedConversation {
  conversationId: string;
  title: string;
  summary?: string;
  lastActivity?: string;
  status: string;
  running: boolean;
  projectId?: string;
  size?: string;
  archived: boolean;
  source: "cli" | "summaries" | "cli+summaries";
}

export function parseConversationsList(output: string): ListedConversation[] {
  const rows: ListedConversation[] = [];
  for (const raw of output.split("\n")) {
    const line = raw.trimEnd();
    const id = line.trim().slice(0, 36);
    if (!CONVERSATION_ID_RE.test(id)) continue;
    const rest = line.trim().slice(36).trim();
    const match = rest.match(
      /^(\S+(?:\s+\S+)?)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+(\S+)\s+(.*)$/,
    );
    if (!match) {
      rows.push({
        conversationId: id,
        title: rest || "(untitled)",
        status: "unknown",
        running: false,
        archived: false,
        source: "cli",
      });
      continue;
    }
    const status = match[3];
    rows.push({
      conversationId: id,
      size: match[1],
      lastActivity: match[2],
      status,
      title: match[4] || "(untitled)",
      running: RUNNING_STATUSES.has(status),
      archived: false,
      source: "cli",
    });
  }
  return rows;
}

function runningFromSummary(row: ConversationSummaryRow): boolean {
  if (row.notFullyIdle) return true;
  return Boolean(row.status && RUNNING_STATUSES.has(row.status));
}

function fromSummary(row: ConversationSummaryRow): ListedConversation {
  const title = row.title || row.preview || "(untitled)";
  return {
    conversationId: row.conversationId,
    title,
    summary: row.preview,
    lastActivity: row.lastModified,
    status: row.status || (row.notFullyIdle ? "running" : "idle"),
    running: runningFromSummary(row),
    projectId: row.projectId || undefined,
    archived: isConversationArchived(row.conversationId),
    source: "summaries",
  };
}

export async function listSavedConversations(opts: {
  project?: string;
  cwd?: string;
  includeArchived?: boolean;
}): Promise<{
  projectId?: string;
  conversations: ListedConversation[];
}> {
  const selected = resolveProjectSelection(opts.project);
  const cli = await executeCommandDetailed(
    CLI.COMMANDS.AGY,
    ["conversations", "list", "--limit", "0"],
    { timeoutMs: 15000, cwd: opts.cwd },
  );
  const cliRows = parseConversationsList(`${cli.stdout}\n${cli.stderr}`);
  if (
    !cli.ok &&
    cliRows.length === 0 &&
    !/No saved conversations found/i.test(`${cli.stdout}${cli.stderr}`)
  ) {
    Logger.warn(
      `agy conversations list failed (exit ${cli.code}): ${cli.stderr || cli.stdout}`,
    );
  }

  let summaries: ConversationSummaryRow[] = [];
  try {
    summaries = listConversationSummaries();
  } catch (err) {
    if (selected) throw err;
    Logger.warn(`Conversation summaries unavailable: ${err}`);
  }

  const byId = new Map<string, ListedConversation>();
  for (const row of summaries) {
    byId.set(row.conversationId, fromSummary(row));
  }
  for (const row of cliRows) {
    const existing = byId.get(row.conversationId);
    if (!existing) {
      byId.set(row.conversationId, {
        ...row,
        archived: isConversationArchived(row.conversationId),
      });
      continue;
    }
    byId.set(row.conversationId, {
      ...existing,
      title:
        row.title && row.title !== "(untitled)" ? row.title : existing.title,
      lastActivity: row.lastActivity || existing.lastActivity,
      status: row.running ? row.status : existing.status,
      running: row.running || existing.running,
      size: row.size,
      source: "cli+summaries",
    });
  }

  let conversations = Array.from(byId.values());
  if (selected) {
    conversations = conversations.filter((c) => c.projectId === selected.id);
  }
  if (!opts.includeArchived) {
    conversations = conversations.filter((c) => !c.archived);
  }
  conversations.sort((a, b) =>
    String(b.lastActivity || "").localeCompare(String(a.lastActivity || "")),
  );
  return { projectId: selected?.id, conversations };
}
