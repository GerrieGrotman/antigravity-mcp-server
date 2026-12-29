import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-archive-home-")));
after(() => rmSync(home, { recursive: true, force: true }));

const { archiveConversation, restoreConversation, isConversationArchived } =
  await import("./agyArchiveStore.js");

const ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const NATIVE = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";

test("connector archive and restore round-trip", () => {
  assert.equal(isConversationArchived(ID, home), false);
  archiveConversation(ID, home);
  assert.equal(isConversationArchived(ID, home), true);
  const restored = restoreConversation(ID, home);
  assert.equal(restored.connectorRestored, true);
  assert.equal(isConversationArchived(ID, home), false);
});

test("Antigravity annotation archived:true is treated as archived", () => {
  const dir = join(home, ".gemini", "antigravity-cli", "annotations");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${NATIVE}.pbtxt`),
    "archived:true  archival_status_timestamp:{seconds:1 nanos:0}\n",
  );
  assert.equal(isConversationArchived(NATIVE, home), true);
  const restored = restoreConversation(NATIVE, home);
  assert.equal(restored.antigravityArchived, true);
  assert.equal(isConversationArchived(NATIVE, home), true);
});
