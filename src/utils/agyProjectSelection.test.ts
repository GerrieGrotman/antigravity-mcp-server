import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { CLI } from "../constants.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-project-sel-")));
process.env.HOME = home;
delete process.env[CLI.ENV_VARS.AGY_MCP_PROJECT];
after(() => rmSync(home, { recursive: true, force: true }));

const projectsDir = join(home, ".gemini", "config", "projects");
mkdirSync(projectsDir, { recursive: true });
writeFileSync(
  join(projectsDir, "default-cli-project.json"),
  JSON.stringify({
    id: "default-cli-project",
    name: "CLI Project",
    projectResources: {},
  }),
);
writeFileSync(
  join(projectsDir, "proj-a.json"),
  JSON.stringify({
    id: "proj-a",
    name: "Alpha",
    projectResources: {
      resources: [{ folderUri: "file:///tmp/alpha" }],
    },
  }),
);

const CONV_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CONV_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const dbDir = join(home, ".gemini", "antigravity-cli");
mkdirSync(dbDir, { recursive: true });
const db = join(dbDir, "conversation_summaries.db");
execFileSync("sqlite3", [
  db,
  `CREATE TABLE conversation_summaries (
     conversation_id TEXT PRIMARY KEY,
     title TEXT,
     preview TEXT,
     last_modified_time TEXT,
     status TEXT,
     project_id TEXT,
     not_fully_idle INTEGER,
     killed INTEGER,
     non_top_level INTEGER,
     parent_conversation_id TEXT
   );
   INSERT INTO conversation_summaries VALUES
     ('${CONV_A}', 'in alpha', 'p', '2026-12-01 10:00', 'CASCADE_RUN_STATUS_IDLE', 'proj-a', 0, 0, 1, ''),
     ('${CONV_B}', 'in default', 'p', '2026-12-01 11:00', 'CASCADE_RUN_STATUS_RUNNING', 'default-cli-project', 1, 0, 1, '');`,
]);

const { AgyCommandBuilder } = await import("./agyCommandBuilder.js");
const {
  resolveProjectSelection,
  projectFallbackWarning,
  assertResumeStaysInProject,
} = await import("./agyProjectSelection.js");
const { executeAgy } = await import("./agyExecutor.js");

test("unset project leaves argv unchanged", async () => {
  assert.equal(resolveProjectSelection(undefined), undefined);
  const built = await new AgyCommandBuilder().build("hi", {});
  for (const f of built.tempFiles) AgyCommandBuilder.cleanupTempFile(f);
  assert.ok(!built.args.includes("--project"));
});

test("a configured name resolves to the project ID", () => {
  assert.equal(resolveProjectSelection("Alpha")?.id, "proj-a");
  process.env[CLI.ENV_VARS.AGY_MCP_PROJECT] = "Alpha";
  try {
    assert.equal(resolveProjectSelection(undefined)?.id, "proj-a");
    assert.equal(resolveProjectSelection("proj-a")?.id, "proj-a");
  } finally {
    delete process.env[CLI.ENV_VARS.AGY_MCP_PROJECT];
  }
});

test("an unknown project fails instead of falling back", () => {
  assert.throws(() => resolveProjectSelection("missing"), /was not found/);
});

test("builder passes the resolved --project ID", async () => {
  const built = await new AgyCommandBuilder().build("hi", {
    project: "proj-a",
  });
  for (const f of built.tempFiles) AgyCommandBuilder.cleanupTempFile(f);
  const i = built.args.indexOf("--project");
  assert.equal(built.args[i + 1], "proj-a");
});

test("dry-run ask includes --project and rejects a missing project", async () => {
  const argv = await executeAgy("hi", { dryRun: true, project: "Alpha" });
  assert.match(argv.output, /--project/);
  assert.match(argv.output, /proj-a/);
  await assert.rejects(
    executeAgy("hi", { dryRun: true, project: "nope" }),
    /was not found/,
  );
});

test("resume refuses a conversation from another project", async () => {
  await assert.rejects(
    assertResumeStaysInProject({
      projectId: "proj-a",
      conversationId: CONV_B,
    }),
    /belongs to project default-cli-project/,
  );
  await assertResumeStaysInProject({
    projectId: "proj-a",
    conversationId: CONV_A,
  });
});

test("continueLatest is rejected when a project is configured", async () => {
  await assert.rejects(
    assertResumeStaysInProject({
      projectId: "proj-a",
      continueLatest: true,
    }),
    /continueLatest cannot be combined/,
  );
});

test("CLI fallback warnings are treated as failures", () => {
  assert.match(
    projectFallbackWarning('warning: project "ghost" not found') ?? "",
    /ghost/,
  );
  assert.equal(projectFallbackWarning("all good"), undefined);
});
