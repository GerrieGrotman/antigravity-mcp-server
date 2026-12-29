import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SKIP_PERMISSIONS_ENV,
  defaultSkipPermissions,
  envDefaultSkipPermissions,
  resolveHeadlessSkipPermissions,
} from "./skipPermissions.js";
import { Logger } from "./logger.js";

function withEnv(value: string | undefined, fn: () => void): void {
  const saved = process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
  if (value === undefined) delete process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
  else process.env[DEFAULT_SKIP_PERMISSIONS_ENV] = value;
  try {
    fn();
  } finally {
    if (saved === undefined) delete process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
    else process.env[DEFAULT_SKIP_PERMISSIONS_ENV] = saved;
  }
}

test("unset AGY_MCP_DEFAULT_SKIP_PERMISSIONS keeps the historical headless default", () => {
  withEnv(undefined, () => {
    assert.equal(envDefaultSkipPermissions(), undefined);
    assert.equal(defaultSkipPermissions(undefined), true);
    assert.equal(defaultSkipPermissions(""), true);
    for (const m of ["plan", "accept-edits", "auto"]) {
      assert.equal(defaultSkipPermissions(m), false, m);
    }
    assert.equal(resolveHeadlessSkipPermissions(undefined), true);
    assert.equal(resolveHeadlessSkipPermissions(undefined, "plan"), false);
    assert.equal(resolveHeadlessSkipPermissions(false), false);
    assert.equal(resolveHeadlessSkipPermissions(true, "auto"), true);
  });
});

test("AGY_MCP_DEFAULT_SKIP_PERMISSIONS=false turns the headless default off", () => {
  withEnv("false", () => {
    assert.equal(envDefaultSkipPermissions(), false);
    assert.equal(defaultSkipPermissions(undefined), false);
    assert.equal(defaultSkipPermissions("auto"), false);
    assert.equal(resolveHeadlessSkipPermissions(undefined), false);
    // Explicit caller choice still wins over the operator default.
    assert.equal(resolveHeadlessSkipPermissions(true), true);
    assert.equal(resolveHeadlessSkipPermissions(false), false);
  });
});

test("AGY_MCP_DEFAULT_SKIP_PERMISSIONS=true keeps skip on unless mode is set", () => {
  withEnv("true", () => {
    assert.equal(defaultSkipPermissions(undefined), true);
    assert.equal(defaultSkipPermissions("plan"), false);
    assert.equal(resolveHeadlessSkipPermissions(undefined), true);
    assert.equal(resolveHeadlessSkipPermissions(false), false);
  });
});

test("boolean env flags accept common true/false spellings", () => {
  for (const value of ["1", "true", "YES", "on"]) {
    withEnv(value, () => {
      assert.equal(envDefaultSkipPermissions(), true, value);
    });
  }
  for (const value of ["0", "false", "NO", "off"]) {
    withEnv(value, () => {
      assert.equal(envDefaultSkipPermissions(), false, value);
    });
  }
});

test("unrecognized env values warn and keep the historical default", () => {
  const original = Logger.warn;
  const warnings: string[] = [];
  Logger.warn = (message: string) => {
    warnings.push(message);
  };
  try {
    withEnv("ture", () => {
      assert.equal(defaultSkipPermissions(undefined), true);
    });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /AGY_MCP_DEFAULT_SKIP_PERMISSIONS/);
    assert.match(warnings[0], /ture/);
  } finally {
    Logger.warn = original;
  }
});
