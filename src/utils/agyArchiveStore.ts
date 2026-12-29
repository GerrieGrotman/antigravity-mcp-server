import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "fs";
import { homedir } from "os";
import { join } from "path";
import { isAntigravityArchived } from "./agyConversationMeta.js";
import { Logger } from "./logger.js";

/**
 * Connector-side conversation archive.
 *
 * Antigravity's ConversationService can archive conversations, but the
 * language-server address and CSRF token are only given to shell commands
 * the agent itself runs. This MCP process does not scrape those tokens and
 * does not write Antigravity annotation files. Archive state here lives
 * under ~/.agy-mcp/ and does not change Agent View.
 *
 * Conversations Antigravity itself marks archived (annotations/<id>.pbtxt)
 * are also treated as archived.
 */

const CONVERSATION_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ArchiveFile {
  conversations: Record<string, { archivedAt: string }>;
}

function storeDir(home: string): string {
  return join(home, ".agy-mcp");
}

function storePath(home: string): string {
  return join(storeDir(home), "archived-conversations.json");
}

function readStore(home: string): ArchiveFile {
  const path = storePath(home);
  if (!existsSync(path)) return { conversations: {} };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as ArchiveFile;
    if (!parsed || typeof parsed !== "object" || !parsed.conversations) {
      return { conversations: {} };
    }
    return parsed;
  } catch (err) {
    Logger.warn(`Could not read connector archive store: ${err}`);
    return { conversations: {} };
  }
}

function writeStore(home: string, data: ArchiveFile): void {
  const dir = storeDir(home);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = storePath(home);
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  renameSync(tmp, path);
}

export function assertConversationId(conversationId: string): void {
  if (!CONVERSATION_ID_RE.test(conversationId)) {
    throw new Error(
      `Invalid arguments: conversationId must be a UUID (got "${conversationId}").`,
    );
  }
}

export function isConnectorArchived(
  conversationId: string,
  home: string = homedir(),
): boolean {
  return Boolean(readStore(home).conversations[conversationId]);
}

export function isConversationArchived(
  conversationId: string,
  home: string = homedir(),
): boolean {
  return (
    isConnectorArchived(conversationId, home) ||
    isAntigravityArchived(conversationId, home)
  );
}

export function archiveConversation(
  conversationId: string,
  home: string = homedir(),
): void {
  assertConversationId(conversationId);
  const store = readStore(home);
  store.conversations[conversationId] = {
    archivedAt: new Date().toISOString(),
  };
  writeStore(home, store);
}

export function restoreConversation(
  conversationId: string,
  home: string = homedir(),
): { connectorRestored: boolean; antigravityArchived: boolean } {
  assertConversationId(conversationId);
  const store = readStore(home);
  const connectorRestored = Boolean(store.conversations[conversationId]);
  if (connectorRestored) {
    delete store.conversations[conversationId];
    writeStore(home, store);
  }
  return {
    connectorRestored,
    antigravityArchived: isAntigravityArchived(conversationId, home),
  };
}
