import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";
import { Logger } from "./logger.js";

/**
 * Defensive lookup of conversation summaries.
 *
 * `agy conversations list` prints ID, SIZE, MODIFIED, STATUS and TITLE, with
 * no project or archive fields. Membership lives in
 * `~/.gemini/antigravity-cli/conversation_summaries.db`. Print-mode rows have
 * `non_top_level=1`, so callers must not drop those rows.
 *
 * SQLite access stays read-only. Node 18 has no `node:sqlite`, so this tries
 * that module when present and otherwise the `sqlite3` CLI.
 */

const CONVERSATION_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUMMARY_COLUMNS =
  "conversation_id, project_id, title, preview, last_modified_time, status, not_fully_idle, killed, non_top_level, parent_conversation_id";

export interface ConversationSummaryRow {
  conversationId: string;
  projectId: string;
  title?: string;
  preview?: string;
  lastModified?: string;
  status?: string;
  notFullyIdle: boolean;
  killed: boolean;
  nonTopLevel: boolean;
  parentConversationId?: string;
}

function cliDir(home: string): string {
  return join(home, ".gemini", "antigravity-cli");
}

export function conversationSummariesDb(home: string = homedir()): string {
  return join(cliDir(home), "conversation_summaries.db");
}

function isConversationId(id: string): boolean {
  return CONVERSATION_ID_RE.test(id);
}

function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

function rowFromDb(row: Record<string, unknown>): ConversationSummaryRow {
  return {
    conversationId: String(row.conversation_id ?? ""),
    projectId: String(row.project_id ?? ""),
    title: row.title ? String(row.title) : undefined,
    preview: row.preview ? String(row.preview) : undefined,
    lastModified: row.last_modified_time
      ? String(row.last_modified_time)
      : undefined,
    status: row.status ? String(row.status) : undefined,
    notFullyIdle: asBool(row.not_fully_idle),
    killed: asBool(row.killed),
    nonTopLevel: asBool(row.non_top_level),
    parentConversationId: row.parent_conversation_id
      ? String(row.parent_conversation_id)
      : undefined,
  };
}

function queryWithNodeSqlite(
  db: string,
  sql: string,
  params: unknown[],
): Record<string, unknown>[] | null {
  try {
    const require = createRequire(import.meta.url);
    const sqlite = require("node:sqlite") as {
      DatabaseSync: new (
        path: string,
        opts?: { readOnly?: boolean },
      ) => {
        prepare: (sql: string) => {
          all: (...params: unknown[]) => Record<string, unknown>[];
        };
        close: () => void;
      };
    };
    const conn = new sqlite.DatabaseSync(db, { readOnly: true });
    try {
      return conn.prepare(sql).all(...params);
    } finally {
      conn.close();
    }
  } catch (err) {
    Logger.debug(`node:sqlite unavailable or failed: ${err}`);
    return null;
  }
}

function queryWithSqliteCli(
  db: string,
  sql: string,
): Record<string, unknown>[] | null {
  const result = spawnSync("sqlite3", ["-readonly", "-json", db, sql], {
    encoding: "utf8",
    timeout: 5000,
  });
  if (result.error || result.status !== 0) {
    Logger.debug(
      `sqlite3 CLI could not read conversation summaries: ${result.stderr || result.error}`,
    );
    return null;
  }
  const text = result.stdout.trim();
  if (!text) return [];
  try {
    return JSON.parse(text) as Record<string, unknown>[];
  } catch (err) {
    Logger.warn(`Could not parse sqlite3 JSON output: ${err}`);
    return null;
  }
}

function quoteSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export class ConversationStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConversationStoreError";
  }
}

function querySummariesDb(
  home: string,
  conversationId?: string,
): ConversationSummaryRow[] {
  const db = conversationSummariesDb(home);
  if (!existsSync(db)) return [];

  const sql = conversationId
    ? `SELECT ${SUMMARY_COLUMNS} FROM conversation_summaries WHERE conversation_id = ?`
    : `SELECT ${SUMMARY_COLUMNS} FROM conversation_summaries`;
  const nodeRows = queryWithNodeSqlite(
    db,
    sql,
    conversationId ? [conversationId] : [],
  );
  if (nodeRows) return nodeRows.map(rowFromDb).filter((r) => r.conversationId);

  const cliSql = conversationId
    ? `SELECT ${SUMMARY_COLUMNS} FROM conversation_summaries WHERE conversation_id = ${quoteSqlString(conversationId)}`
    : `SELECT ${SUMMARY_COLUMNS} FROM conversation_summaries`;
  const cliRows = queryWithSqliteCli(db, cliSql);
  if (cliRows) return cliRows.map(rowFromDb).filter((r) => r.conversationId);

  throw new ConversationStoreError(
    `Cannot read Antigravity conversation summaries at ${db}. Need Node's node:sqlite or the sqlite3 CLI.`,
  );
}

export function listConversationSummaries(
  home: string = homedir(),
): ConversationSummaryRow[] {
  return querySummariesDb(home);
}

export function lookupConversationSummary(
  conversationId: string,
  home: string = homedir(),
): ConversationSummaryRow | undefined {
  if (!isConversationId(conversationId)) return undefined;
  return querySummariesDb(home, conversationId).find(
    (r) => r.conversationId === conversationId,
  );
}

export function lookupConversationProject(
  conversationId: string,
  home: string = homedir(),
): string | undefined {
  return (
    lookupConversationSummary(conversationId, home)?.projectId || undefined
  );
}

/** True when Antigravity itself marked the conversation archived. */
export function isAntigravityArchived(
  conversationId: string,
  home: string = homedir(),
): boolean {
  if (!isConversationId(conversationId)) return false;
  const file = join(cliDir(home), "annotations", `${conversationId}.pbtxt`);
  if (!existsSync(file)) return false;
  try {
    const text = readFileSync(file, "utf8");
    return /^\s*archived:\s*true\b/m.test(text);
  } catch (err) {
    Logger.warn(
      `Could not read conversation annotations ${conversationId}: ${err}`,
    );
    return false;
  }
}
