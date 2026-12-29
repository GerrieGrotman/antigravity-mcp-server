import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DEFAULT_SKIP_PERMISSIONS_ENV } from "./skipPermissions.js";

// bgTaskManager and delegate store state under ~/.agy-mcp; point HOME at a
// scratch dir before those modules compute their paths.
const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-skip-home-")));
const bin = realpathSync(mkdtempSync(join(tmpdir(), "agy-skip-bin-")));
const work = realpathSync(mkdtempSync(join(tmpdir(), "agy-skip-work-")));
const argvFile = join(home, "argv.txt");
process.env.HOME = home;

const fakeAgy = join(bin, "agy");
writeFileSync(
  fakeAgy,
  `#!/bin/sh
printf '%s\\n' "$@" > "${argvFile}"
if [ "$1" = "models" ]; then
  printf 'gemini-4-hydrogen-high\\tGemini 4 Hydrogen (High)\\n'
  exit 0
fi
echo '{"event":"init","conversation_id":"22222222-3333-4444-5555-666666666666"}'
echo '{"event":"result","result":{"conversation_id":"22222222-3333-4444-5555-666666666666","status":"SUCCESS","response":"OK"}}'
echo OK
`,
);
chmodSync(fakeAgy, 0o755);
const oldPath = process.env.PATH;
process.env.PATH = `${bin}:${oldPath ?? ""}`;

const { startBgTask, getBgTask } = await import("./bgTaskManager.js");
const { batchAgyTool } = await import("../tools/batch-agy.tool.js");
const { bgAgyTool } = await import("../tools/bg-agy.tool.js");
const { delegateAgyTool } = await import("../tools/delegate-agy.tool.js");

after(() => {
  process.env.PATH = oldPath;
  rmSync(home, { recursive: true, force: true });
  rmSync(bin, { recursive: true, force: true });
  rmSync(work, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@t", ...args],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
}

function withSkipEnv(value: string | undefined, fn: () => Promise<void>) {
  const saved = process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
  if (value === undefined) delete process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
  else process.env[DEFAULT_SKIP_PERMISSIONS_ENV] = value;
  return fn().finally(() => {
    if (saved === undefined) delete process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
    else process.env[DEFAULT_SKIP_PERMISSIONS_ENV] = saved;
  });
}

async function waitForTask(taskId: string): Promise<void> {
  for (let i = 0; i < 50; i++) {
    const meta = getBgTask(taskId);
    if (meta && meta.state !== "running") return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`background task ${taskId} did not finish`);
}

function spawnedArgv(): string {
  return readFileSync(argvFile, "utf8");
}

test(
  "unset default still passes --dangerously-skip-permissions to a background start",
  { skip: process.platform === "win32" },
  async () => {
    await withSkipEnv(undefined, async () => {
      const meta = await startBgTask("hi", { workingDir: work });
      await waitForTask(meta.taskId);
      assert.match(spawnedArgv(), /--dangerously-skip-permissions/);
    });
  },
);

test(
  "AGY_MCP_DEFAULT_SKIP_PERMISSIONS=false omits the flag on background start",
  { skip: process.platform === "win32" },
  async () => {
    await withSkipEnv("false", async () => {
      const started = (await bgAgyTool.execute({
        action: "start",
        prompt: "hi",
        workingDir: work,
      } as any)) as any;
      await waitForTask(started.structuredContent.task.taskId);
      assert.doesNotMatch(spawnedArgv(), /--dangerously-skip-permissions/);
    });
  },
);

test(
  "an explicit skipPermissions:true still skips when the operator default is false",
  { skip: process.platform === "win32" },
  async () => {
    await withSkipEnv("false", async () => {
      const meta = await startBgTask("hi", {
        workingDir: work,
        skipPermissions: true,
      });
      await waitForTask(meta.taskId);
      assert.match(spawnedArgv(), /--dangerously-skip-permissions/);
    });
  },
);

test(
  "batch-antigravity honours AGY_MCP_DEFAULT_SKIP_PERMISSIONS=false",
  { skip: process.platform === "win32" },
  async () => {
    await withSkipEnv("false", async () => {
      const r = (await batchAgyTool.execute({
        tasks: [{ task: "noop" }],
        workingDir: work,
      } as any)) as any;
      assert.equal(r.isError, undefined);
      assert.doesNotMatch(spawnedArgv(), /--dangerously-skip-permissions/);
    });
  },
);

test(
  "unset batch default still passes --dangerously-skip-permissions",
  { skip: process.platform === "win32" },
  async () => {
    await withSkipEnv(undefined, async () => {
      await batchAgyTool.execute({
        tasks: [{ task: "noop" }],
        workingDir: work,
      } as any);
      assert.match(spawnedArgv(), /--dangerously-skip-permissions/);
    });
  },
);

test(
  "delegate start and continue follow AGY_MCP_DEFAULT_SKIP_PERMISSIONS=false",
  { skip: process.platform === "win32" },
  async () => {
    const repo = join(work, "repo");
    mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    writeFileSync(join(repo, "a.txt"), "a\n");
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "init");

    await withSkipEnv("false", async () => {
      const started = (await delegateAgyTool.execute({
        action: "start",
        task: "noop",
        workingDir: repo,
        model: "gemini-4-hydrogen",
      } as any)) as any;
      assert.equal(started.isError, undefined);
      const taskId = started.structuredContent.taskId;
      await waitForTask(taskId);
      assert.doesNotMatch(spawnedArgv(), /--dangerously-skip-permissions/);

      const continued = (await delegateAgyTool.execute({
        action: "continue",
        taskId,
        message: "again",
      } as any)) as any;
      assert.equal(continued.isError, undefined);
      await waitForTask(continued.structuredContent.turnTaskId);
      assert.doesNotMatch(spawnedArgv(), /--dangerously-skip-permissions/);
    });
  },
);
