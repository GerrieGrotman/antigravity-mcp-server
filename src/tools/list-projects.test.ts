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

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-list-projects-")));
process.env.HOME = home;
after(() => rmSync(home, { recursive: true, force: true }));

const { listProjectsTool } = await import("./list-projects.tool.js");

test("list-projects reports an empty machine clearly", async () => {
  const result = await listProjectsTool.execute({});
  const text = typeof result === "string" ? result : result.text;
  assert.match(text, /No Antigravity projects found/);
});

test("list-projects returns IDs, names and folders", async () => {
  const dir = join(home, ".gemini", "config", "projects");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "default-cli-project.json"),
    JSON.stringify({
      id: "default-cli-project",
      name: "CLI Project",
      projectResources: {},
    }),
  );
  const result = await listProjectsTool.execute({});
  assert.equal(typeof result, "object");
  if (
    !result ||
    typeof result !== "object" ||
    !("structuredContent" in result)
  ) {
    assert.fail("expected structured list-projects result");
  }
  const structured = result.structuredContent as {
    projects: { id: string }[];
  };
  assert.equal(structured.projects[0].id, "default-cli-project");
  assert.match(result.text, /CLI Project/);
});
