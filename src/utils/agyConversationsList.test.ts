import { test } from "node:test";
import assert from "node:assert/strict";
import { parseConversationsList } from "./agyConversationsList.js";

const SAMPLE = `Saved conversations: 3 (total 117.1 MB)

ID                                    SIZE     MODIFIED          STATUS  TITLE
3c587aa5-f234-4b1e-9d04-3a1f8c2b9e41  81.3 MB  2026-11-20 14:30  idle    (untitled)
0f6f107f-c720-4c9a-8e12-7d4b1f9a2c08  21.6 MB  2026-11-20 14:32  idle    API cleanup
9b2a4c11-e081-4f3d-a516-2e8c4b7d1a93  14.2 MB  2026-11-27 09:15  active  Fix cache miss
`;

test("parseConversationsList reads the documented table", () => {
  const rows = parseConversationsList(SAMPLE);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].conversationId, "3c587aa5-f234-4b1e-9d04-3a1f8c2b9e41");
  assert.equal(rows[1].title, "API cleanup");
  assert.equal(rows[2].running, true);
  assert.equal(rows[2].lastActivity, "2026-11-27 09:15");
});

test("parseConversationsList accepts an empty listing", () => {
  assert.deepEqual(
    parseConversationsList("No saved conversations found.\n"),
    [],
  );
});
