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
import { listProjects, resolveProject, projectsDir } from "./agyProjects.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-projects-home-")));
after(() => rmSync(home, { recursive: true, force: true }));

function writeProject(file: string, body: unknown): void {
  const dir = projectsDir(home);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), JSON.stringify(body, null, 2));
}

test("listProjects returns an empty list when the directory is missing", () => {
  assert.deepEqual(listProjects(home), []);
});

test("listProjects reads id, name and folder URIs and skips junk", () => {
  writeProject("default-cli-project.json", {
    id: "default-cli-project",
    name: "CLI Project",
    projectResources: {},
  });
  writeProject("abc.json", {
    id: "abc",
    name: "backend",
    projectResources: {
      resources: [{ folderUri: "file:///tmp/backend" }],
    },
  });
  writeProject("broken.json", "{not json");
  writeFileSync(join(projectsDir(home), "notes.txt"), "nope");
  writeProject("no-id.json", { name: "missing id" });
  writeProject("archived.json", {
    id: "archived",
    name: "old",
    archived: true,
  });

  const projects = listProjects(home);
  assert.deepEqual(
    projects.map((p) => p.id),
    ["abc", "default-cli-project"],
  );
  assert.equal(projects[0].name, "backend");
  assert.deepEqual(projects[0].folders, ["/tmp/backend"]);
  assert.deepEqual(projects[1].folders, []);
});

test("resolveProject accepts an ID or a unique name", () => {
  assert.equal(resolveProject("abc", home).name, "backend");
  assert.equal(resolveProject("CLI Project", home).id, "default-cli-project");
});

test("resolveProject fails clearly when the project is missing or ambiguous", () => {
  assert.throws(() => resolveProject("does-not-exist", home), /was not found/);
  writeProject("dup-a.json", { id: "dup-a", name: "shared" });
  writeProject("dup-b.json", { id: "dup-b", name: "shared" });
  assert.throws(() => resolveProject("shared", home), /ambiguous/);
});
