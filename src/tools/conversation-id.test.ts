import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const home = realpathSync(mkdtempSync(join(tmpdir(), "agy-convid-home-")));
const bin = realpathSync(mkdtempSync(join(tmpdir(), "agy-convid-bin-")));
process.env.HOME = home;
after(() => {
  rmSync(home, { recursive: true, force: true });
  rmSync(bin, { recursive: true, force: true });
});

const CONV = "12121212-1212-1212-1212-121212121212";
writeFileSync(
  join(bin, "agy"),
  `#!/bin/sh
log=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "--log-file" ]; then log="$arg"; fi
  prev="$arg"
done
if [ -n "$log" ]; then
  printf 'Created conversation ${CONV}\\n' > "$log"
fi
printf '%s\\n' '{"summary":"ok","steps":[],"filesToTouch":[],"filesToRead":[],"risks":[],"openQuestions":[],"outOfScope":[]}'
`,
);
chmodSync(join(bin, "agy"), 0o755);
process.env.PATH = `${bin}:${process.env.PATH ?? ""}`;

const { askAgyTool } = await import("./ask-agy.tool.js");
const { planAgyTool } = await import("./plan-agy.tool.js");

test("ask-antigravity keeps the answer text and returns conversationId", async () => {
  const result = await askAgyTool.execute({
    prompt: "hi",
    workingDir: home,
  });
  assert.equal(typeof result, "object");
  if (
    !result ||
    typeof result !== "object" ||
    !("structuredContent" in result)
  ) {
    assert.fail("expected structured ask result");
  }
  assert.match(result.text, /summary/);
  assert.equal(result.structuredContent.conversationId, CONV);
});

test("plan-antigravity returns conversationId with the plan", async () => {
  const result = await planAgyTool.execute({
    goal: "add a flag",
    workingDir: home,
  });
  assert.equal(typeof result, "object");
  if (
    !result ||
    typeof result !== "object" ||
    !("structuredContent" in result)
  ) {
    assert.fail("expected structured plan result");
  }
  assert.equal(result.structuredContent.conversationId, CONV);
  assert.equal(
    (result.structuredContent.plan as { summary: string }).summary,
    "ok",
  );
});
