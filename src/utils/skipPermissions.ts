/**
 * Operator defaults for `--dangerously-skip-permissions`.
 *
 * Headless tools (bg, batch, delegate) skip permission prompts unless the
 * caller passed `skipPermissions` or an explicit `mode`. MCP clients cannot
 * change that default per tool, so an operator sets environment variables in
 * the MCP server configuration.
 *
 * `AGY_MCP_DEFAULT_SKIP_PERMISSIONS` replaces the headless default when set.
 * Unset keeps today's behaviour. An explicit `skipPermissions` argument still
 * wins, and an explicit `mode` still turns the default off.
 */

import { Logger } from "./logger.js";

export const DEFAULT_SKIP_PERMISSIONS_ENV = "AGY_MCP_DEFAULT_SKIP_PERMISSIONS";

/**
 * Parse a boolean environment flag. Unset or empty → undefined. Unrecognized
 * values warn and fall back to undefined so a typo does not silently change
 * permission behaviour.
 */
export function parseEnvFlag(name: string): boolean | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const value = trimmed.toLowerCase();
  if (["1", "true", "yes", "on"].includes(value)) return true;
  if (["0", "false", "no", "off"].includes(value)) return false;
  Logger.warn(
    `Ignoring unrecognized value "${trimmed}" for ${name} (expected true/false/1/0/yes/no/on/off)`,
  );
  return undefined;
}

/** Explicit value for AGY_MCP_DEFAULT_SKIP_PERMISSIONS, when configured. */
export function envDefaultSkipPermissions(): boolean | undefined {
  return parseEnvFlag(DEFAULT_SKIP_PERMISSIONS_ENV);
}

/**
 * Default for `--dangerously-skip-permissions` in headless tools (bg, batch,
 * delegate) when the caller did not say. Print mode cannot answer permission
 * prompts, so skipping them is the default — but an explicit `mode` is the
 * caller's chosen permission policy, and skip-permissions would override it.
 * `AGY_MCP_DEFAULT_SKIP_PERMISSIONS` replaces that default when set; unset
 * keeps the historical behaviour.
 */
export function defaultSkipPermissions(mode?: string): boolean {
  if (mode) return false;
  return envDefaultSkipPermissions() ?? true;
}

/**
 * Resolve skipPermissions for a headless tool. An explicit argument always
 * wins; otherwise {@link defaultSkipPermissions} applies.
 */
export function resolveHeadlessSkipPermissions(
  explicit: boolean | undefined,
  mode?: string,
): boolean {
  if (explicit !== undefined) return explicit;
  return defaultSkipPermissions(mode);
}
