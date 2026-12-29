import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALLOW_SKIP_PERMISSIONS_ENV,
  DEFAULT_SKIP_PERMISSIONS_ENV,
  defaultSkipPermissions,
  envDefaultSkipPermissions,
  resolveAskSkipPermissions,
  resolveHeadlessSkipPermissions,
} from "./skipPermissions.js";
import { Logger } from "./logger.js";

function withEnv(
  vars: {
    defaultSkip?: string;
    allowSkip?: string;
  },
  fn: () => void,
): void {
  const savedDefault = process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
  const savedAllow = process.env[ALLOW_SKIP_PERMISSIONS_ENV];
  if (vars.defaultSkip === undefined)
    delete process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
  else process.env[DEFAULT_SKIP_PERMISSIONS_ENV] = vars.defaultSkip;
  if (vars.allowSkip === undefined)
    delete process.env[ALLOW_SKIP_PERMISSIONS_ENV];
  else process.env[ALLOW_SKIP_PERMISSIONS_ENV] = vars.allowSkip;
  try {
    fn();
  } finally {
    if (savedDefault === undefined)
      delete process.env[DEFAULT_SKIP_PERMISSIONS_ENV];
    else process.env[DEFAULT_SKIP_PERMISSIONS_ENV] = savedDefault;
    if (savedAllow === undefined)
      delete process.env[ALLOW_SKIP_PERMISSIONS_ENV];
    else process.env[ALLOW_SKIP_PERMISSIONS_ENV] = savedAllow;
  }
}

test("unset AGY_MCP_DEFAULT_SKIP_PERMISSIONS keeps the historical headless default", () => {
  withEnv({}, () => {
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
    assert.equal(resolveAskSkipPermissions(undefined), false);
    assert.equal(resolveAskSkipPermissions(true), true);
  });
});

test("AGY_MCP_DEFAULT_SKIP_PERMISSIONS=false turns the headless default off", () => {
  withEnv({ defaultSkip: "false" }, () => {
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
  withEnv({ defaultSkip: "true" }, () => {
    assert.equal(defaultSkipPermissions(undefined), true);
    assert.equal(defaultSkipPermissions("plan"), false);
    assert.equal(resolveHeadlessSkipPermissions(undefined), true);
    assert.equal(resolveHeadlessSkipPermissions(false), false);
  });
});

test("boolean env flags accept common true/false spellings", () => {
  for (const value of ["1", "true", "YES", "on"]) {
    withEnv({ defaultSkip: value }, () => {
      assert.equal(envDefaultSkipPermissions(), true, value);
    });
  }
  for (const value of ["0", "false", "NO", "off"]) {
    withEnv({ defaultSkip: value }, () => {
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
    withEnv({ defaultSkip: "ture" }, () => {
      assert.equal(defaultSkipPermissions(undefined), true);
    });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /AGY_MCP_DEFAULT_SKIP_PERMISSIONS/);
    assert.match(warnings[0], /ture/);
  } finally {
    Logger.warn = original;
  }
});

test("AGY_MCP_ALLOW_SKIP_PERMISSIONS=false blocks skip even when requested", () => {
  withEnv({ allowSkip: "false" }, () => {
    assert.equal(defaultSkipPermissions(undefined), false);
    assert.equal(resolveHeadlessSkipPermissions(undefined), false);
    assert.equal(resolveAskSkipPermissions(undefined), false);
    assert.throws(
      () => resolveHeadlessSkipPermissions(true),
      /skipPermissions is disabled by AGY_MCP_ALLOW_SKIP_PERMISSIONS=false/,
    );
    assert.throws(
      () => resolveAskSkipPermissions(true),
      /skipPermissions is disabled by AGY_MCP_ALLOW_SKIP_PERMISSIONS=false/,
    );
  });
});

test("ALLOW_SKIP_PERMISSIONS unset still lets a caller override the default", () => {
  withEnv({ defaultSkip: "false" }, () => {
    assert.equal(resolveHeadlessSkipPermissions(true), true);
    assert.equal(resolveAskSkipPermissions(true), true);
  });
});
