import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-archive-tool-")));
process.env.HOME = home;
after(() => rmSync(home, { recursive: true, force: true }));

const { archiveConversationTool } =
  await import("./archive-conversation.tool.js");

const ID = "ffffffff-ffff-ffff-ffff-ffffffffffff";

test("archive-conversation hides and restore brings a conversation back", async () => {
  const archived = await archiveConversationTool.execute({
    action: "archive",
    conversationId: ID,
  });
  assert.equal(typeof archived, "object");
  if (
    !archived ||
    typeof archived !== "object" ||
    !("structuredContent" in archived)
  ) {
    assert.fail("expected structured archive result");
  }
  assert.equal(archived.structuredContent.archived, true);

  const restored = await archiveConversationTool.execute({
    action: "restore",
    conversationId: ID,
  });
  assert.equal(typeof restored, "object");
  if (
    !restored ||
    typeof restored !== "object" ||
    !("structuredContent" in restored)
  ) {
    assert.fail("expected structured restore result");
  }
  assert.equal(restored.structuredContent.archived, false);
});
