import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-list-conv-home-")));
const bin = realpathSync(mkdtempSync(join(tmpdir(), "agy-list-conv-bin-")));
process.env.HOME = home;
after(() => {
  rmSync(home, { recursive: true, force: true });
  rmSync(bin, { recursive: true, force: true });
});

const CONV_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CONV_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

mkdirSync(join(home, ".gemini", "config", "projects"), { recursive: true });
writeFileSync(
  join(home, ".gemini", "config", "projects", "proj-a.json"),
  JSON.stringify({ id: "proj-a", name: "Alpha", projectResources: {} }),
);
mkdirSync(join(home, ".gemini", "antigravity-cli"), { recursive: true });
execFileSync("sqlite3", [
  join(home, ".gemini", "antigravity-cli", "conversation_summaries.db"),
  `CREATE TABLE conversation_summaries (
     conversation_id TEXT PRIMARY KEY,
     title TEXT, preview TEXT, last_modified_time TEXT, status TEXT,
     project_id TEXT, not_fully_idle INTEGER, killed INTEGER,
     non_top_level INTEGER, parent_conversation_id TEXT
   );
   INSERT INTO conversation_summaries VALUES
     ('${CONV_A}', 'Alpha chat', 'preview a', '2026-12-02 09:00', 'CASCADE_RUN_STATUS_IDLE', 'proj-a', 0, 0, 1, ''),
     ('${CONV_B}', 'Other chat', 'preview b', '2026-12-02 10:00', 'CASCADE_RUN_STATUS_RUNNING', 'default-cli-project', 1, 0, 1, '');`,
]);

writeFileSync(
  join(bin, "agy"),
  `#!/bin/sh
if [ "$1" = "conversations" ]; then
  cat <<'EOF'
Saved conversations: 2 (total 2.0 MB)

ID                                    SIZE     MODIFIED          STATUS  TITLE
${CONV_A}  1.0 MB   2026-12-02 09:00  idle    Alpha chat
${CONV_B}  1.0 MB   2026-12-02 10:00  active  Other chat
EOF
  exit 0
fi
exit 0
`,
);
chmodSync(join(bin, "agy"), 0o755);
process.env.PATH = `${bin}:${process.env.PATH ?? ""}`;

const { listConversationsTool } = await import("./list-conversations.tool.js");

test("list-conversations filters to the requested project and keeps print-mode rows", async () => {
  const result = await listConversationsTool.execute({ project: "Alpha" });
  assert.equal(typeof result, "object");
  if (
    !result ||
    typeof result !== "object" ||
    !("structuredContent" in result)
  ) {
    assert.fail("expected structured list-conversations result");
  }
  const conversations = result.structuredContent.conversations as {
    conversationId: string;
    running: boolean;
    projectId?: string;
  }[];
  assert.equal(conversations.length, 1);
  assert.equal(conversations[0].conversationId, CONV_A);
  assert.equal(conversations[0].projectId, "proj-a");
  assert.match(result.text, /Alpha chat/);
});

test("list-conversations hides connector-archived conversations by default", async () => {
  const { archiveConversation } = await import("../utils/agyArchiveStore.js");
  archiveConversation(CONV_A);
  const hidden = await listConversationsTool.execute({ project: "Alpha" });
  if (
    !hidden ||
    typeof hidden !== "object" ||
    !("structuredContent" in hidden)
  ) {
    assert.fail("expected structured list-conversations result");
  }
  assert.equal((hidden.structuredContent.conversations as unknown[]).length, 0);
  const shown = await listConversationsTool.execute({
    project: "Alpha",
    includeArchived: true,
  });
  if (!shown || typeof shown !== "object" || !("structuredContent" in shown)) {
    assert.fail("expected structured list-conversations result");
  }
  assert.equal((shown.structuredContent.conversations as unknown[]).length, 1);
});
