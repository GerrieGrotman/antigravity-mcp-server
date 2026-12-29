import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createSqliteDb } from "../utils/testSqlite.js";
import { CLI } from "../constants.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-continue-home-")));
const bin = realpathSync(mkdtempSync(join(tmpdir(), "agy-continue-bin-")));
process.env.HOME = home;
delete process.env[CLI.ENV_VARS.AGY_MCP_PROJECT];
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
createSqliteDb(
  join(home, ".gemini", "antigravity-cli", "conversation_summaries.db"),
  `CREATE TABLE conversation_summaries (
     conversation_id TEXT PRIMARY KEY,
     title TEXT, preview TEXT, last_modified_time TEXT, status TEXT,
     project_id TEXT, not_fully_idle INTEGER, killed INTEGER,
     non_top_level INTEGER, parent_conversation_id TEXT
   );
   INSERT INTO conversation_summaries VALUES
     ('${CONV_A}', 'Alpha chat', 'p', '2026-12-02 09:00', 'CASCADE_RUN_STATUS_IDLE', 'proj-a', 0, 0, 1, ''),
     ('${CONV_B}', 'Other chat', 'p', '2026-12-02 10:00', 'CASCADE_RUN_STATUS_IDLE', 'default-cli-project', 0, 0, 1, '');`,
);

const argvFile = join(home, "argv.txt");
writeFileSync(
  join(bin, "agy"),
  `#!/bin/sh
printf '%s\\n' "$@" > "${argvFile}"
log=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "--log-file" ]; then log="$arg"; fi
  prev="$arg"
done
if [ -n "$log" ]; then
  printf 'Print mode: conversation=${CONV_A}\\n' > "$log"
fi
printf '%s\\n' '{"summary":"continued","steps":[],"filesToTouch":[],"filesToRead":[],"risks":[],"openQuestions":[],"outOfScope":[]}'
`,
);
chmodSync(join(bin, "agy"), 0o755);
process.env.PATH = `${bin}:${process.env.PATH ?? ""}`;

const { planAgyTool } = await import("./plan-agy.tool.js");
const { bgAgyTool } = await import("./bg-agy.tool.js");

test("plan-antigravity continues a conversation in the configured project", async () => {
  const result = await planAgyTool.execute({
    goal: "continue the plan",
    project: "Alpha",
    conversationId: CONV_A,
    workingDir: home,
  });
  assert.equal(typeof result, "object");
  const argv = readFileSync(argvFile, "utf8");
  assert.match(argv, /--conversation/);
  assert.match(argv, new RegExp(CONV_A));
  assert.match(argv, /--project/);
  assert.match(argv, /proj-a/);
});

test("plan-antigravity refuses a conversation from another project", async () => {
  const result = await planAgyTool.execute({
    goal: "continue the plan",
    project: "Alpha",
    conversationId: CONV_B,
    workingDir: home,
  });
  assert.equal(typeof result, "object");
  if (!result || typeof result !== "object" || !("isError" in result)) {
    assert.fail("expected an error result");
  }
  assert.match(result.text, /belongs to project default-cli-project/);
});

test("bg-antigravity start continues a conversation by ID", async () => {
  const result = await bgAgyTool.execute({
    action: "start",
    prompt: "keep going",
    conversationId: CONV_A,
    workingDir: home,
    skipPermissions: false,
  });
  assert.equal(typeof result, "object");
  if (
    !result ||
    typeof result !== "object" ||
    !("structuredContent" in result)
  ) {
    assert.fail("expected structured bg start result");
  }
  const argv = readFileSync(argvFile, "utf8");
  assert.match(argv, /--conversation/);
  assert.match(argv, new RegExp(CONV_A));
});
