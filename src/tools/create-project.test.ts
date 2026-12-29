import { test, after } from "node:test";
import assert from "node:assert/strict";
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

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-create-proj-home-")));
const bin = realpathSync(mkdtempSync(join(tmpdir(), "agy-create-proj-bin-")));
const work = realpathSync(mkdtempSync(join(tmpdir(), "agy-create-proj-work-")));
process.env.HOME = home;
after(() => {
  rmSync(home, { recursive: true, force: true });
  rmSync(bin, { recursive: true, force: true });
  rmSync(work, { recursive: true, force: true });
});

mkdirSync(join(home, ".gemini", "config", "projects"), { recursive: true });
writeFileSync(
  join(bin, "agy"),
  `#!/bin/sh
# Record argv and create a project file the way --new-project does.
printf '%s\\n' "$@" > "${join(home, "argv.txt")}"
mkdir -p "${join(home, ".gemini", "config", "projects")}"
cat > "${join(home, ".gemini", "config", "projects", "new-id.json")}" <<'EOF'
{"id":"new-id","name":"agy-create-proj-work","projectResources":{"resources":[{"folderUri":"file://${work}"}]}}
EOF
printf '%s\\n' '{"conversation_id":"cccccccc-cccc-cccc-cccc-cccccccccccc","status":"SUCCESS","response":"OK"}'
`,
);
chmodSync(join(bin, "agy"), 0o755);
process.env.PATH = `${bin}:${process.env.PATH ?? ""}`;

const { createProjectTool } = await import("./create-project.tool.js");
const { readFileSync } = await import("node:fs");

test("create-project runs agy --new-project and returns the new project", async () => {
  const result = await createProjectTool.execute({ workingDir: work });
  assert.equal(typeof result, "object");
  if (
    !result ||
    typeof result !== "object" ||
    !("structuredContent" in result)
  ) {
    assert.fail("expected structured create-project result");
  }
  const project = result.structuredContent.project as {
    id: string;
    name: string;
  };
  assert.equal(project.id, "new-id");
  assert.equal(
    result.structuredContent.conversationId,
    "cccccccc-cccc-cccc-cccc-cccccccccccc",
  );
  const argv = readFileSync(join(home, "argv.txt"), "utf8");
  assert.match(argv, /--new-project/);
  assert.match(argv, /--output-format/);
  assert.match(argv, /json/);
  assert.match(argv, /--settings/);
  assert.match(argv, /agentMode/);
});

test("create-project passes an optional model", async () => {
  await createProjectTool.execute({
    workingDir: work,
    model: "gemini-4-hydrogen-high",
  });
  const argv = readFileSync(join(home, "argv.txt"), "utf8");
  assert.match(argv, /--model/);
  assert.match(argv, /gemini-4-hydrogen-high/);
});
