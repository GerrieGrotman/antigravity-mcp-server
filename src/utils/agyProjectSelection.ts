import { CLI } from "../constants.js";
import { AgyProject, resolveProject } from "./agyProjects.js";
import { lookupConversationProject } from "./agyConversationMeta.js";

/**
 * Opt-in Antigravity project selection.
 *
 * Unset AGY_MCP_PROJECT and an omitted `project` argument keep today's
 * behaviour: no `--project` flag, so the CLI uses default-cli-project.
 * A configured value is resolved to a project ID and rejected when missing.
 */

export function configuredProject(explicit?: string): string | undefined {
  const fromArg = explicit?.trim();
  if (fromArg) return fromArg;
  const fromEnv = process.env[CLI.ENV_VARS.AGY_MCP_PROJECT]?.trim();
  return fromEnv || undefined;
}

export function resolveProjectSelection(
  explicit?: string,
): AgyProject | undefined {
  const requested = configuredProject(explicit);
  if (!requested) return undefined;
  return resolveProject(requested);
}

/**
 * CLI 1.6.5 prints this warning and continues without a project when
 * `--project` matches nothing, or when a resumed conversation's project is
 * no longer valid. Treat that as a hard failure.
 */
export function projectFallbackWarning(stderr: string): string | undefined {
  const missing = stderr.match(/warning: project "([^"]+)" not found/i);
  if (missing) {
    return `Antigravity project "${missing[1]}" was not found; refusing to continue without a project.`;
  }
  const stale = stderr.match(
    /warning: project "([^"]+)" associated with conversation "([^"]+)" is no longer valid/i,
  );
  if (stale) {
    return `Antigravity project "${stale[1]}" associated with conversation ${stale[2]} is no longer valid; refusing to continue without a project.`;
  }
  return undefined;
}

export async function assertResumeStaysInProject(opts: {
  projectId: string;
  conversationId?: string;
  continueLatest?: boolean;
}): Promise<void> {
  if (opts.continueLatest) {
    throw new Error(
      `Invalid arguments: continueLatest cannot be combined with a configured Antigravity project (${opts.projectId}). Resume a conversation by ID so the connector can keep it inside that project.`,
    );
  }
  if (!opts.conversationId) return;
  const actual = lookupConversationProject(opts.conversationId);
  if (!actual) {
    throw new Error(
      `Invalid arguments: cannot confirm that conversation ${opts.conversationId} belongs to project ${opts.projectId}. Resume refused so the conversation cannot silently switch projects.`,
    );
  }
  if (actual !== opts.projectId) {
    throw new Error(
      `Invalid arguments: conversation ${opts.conversationId} belongs to project ${actual}, not ${opts.projectId}.`,
    );
  }
}
