import { executeCommandDetailed } from "./commandExecutor.js";
import { CLI, READ_ONLY_SETTINGS } from "../constants.js";
import { AgyProject, listProjects } from "./agyProjects.js";
import { resolveWorkingDirectory } from "./workingDirResolver.js";

/**
 * Create an Antigravity project with the documented `--new-project` flag.
 *
 * Verified on signed-in CLI 1.6.5: `agy --new-project -p "..." --output-format json`
 * creates a project named after the working folder and attaches that folder
 * as a resource. Renaming is only available interactively via `/projects`.
 * This helper never writes project files itself.
 */

export interface CreatedProject {
  project: AgyProject;
  conversationId?: string;
  stdout: string;
  stderr: string;
}

function parseConversationId(stdout: string): string | undefined {
  try {
    const parsed = JSON.parse(stdout) as { conversation_id?: string };
    if (parsed.conversation_id) return parsed.conversation_id;
  } catch {
    const match = stdout.match(/"conversation_id"\s*:\s*"([0-9a-f-]{36})"/i);
    if (match) return match[1];
  }
  return undefined;
}

export async function createProject(opts: {
  workingDir?: string;
  prompt?: string;
  model?: string;
  timeoutMs?: number;
}): Promise<CreatedProject> {
  const cwd =
    resolveWorkingDirectory({ workingDir: opts.workingDir }) || process.cwd();
  const before = new Set(listProjects().map((p) => p.id));
  const prompt =
    opts.prompt?.trim() ||
    "This conversation initializes the project. Reply with OK and do not use tools.";
  const timeoutMs =
    opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : 120000;

  const args: string[] = [CLI.FLAGS.NEW_PROJECT];
  if (opts.model?.trim()) {
    args.push(CLI.FLAGS.MODEL, opts.model.trim());
  }
  // Initialization must not edit the folder: Default mode, allow-rules
  // suspended, same overlay the read-only tools use.
  args.push(
    CLI.FLAGS.SETTINGS,
    READ_ONLY_SETTINGS,
    CLI.FLAGS.OUTPUT_FORMAT,
    "json",
    CLI.FLAGS.PRINT_TIMEOUT,
    `${Math.max(1, Math.ceil(timeoutMs / 1000))}s`,
    CLI.FLAGS.PRINT,
    prompt,
  );

  const result = await executeCommandDetailed(CLI.COMMANDS.AGY, args, {
    cwd,
    timeoutMs: timeoutMs + 15000,
  });

  const created = listProjects().filter((p) => !before.has(p.id));
  const project =
    created.find((p) =>
      p.folders.some((f) => f === cwd || cwd.startsWith(f)),
    ) || created[0];
  if (!project) {
    const detail = (
      result.stderr ||
      result.stdout ||
      "no new project file"
    ).trim();
    throw new Error(
      `Failed to create an Antigravity project with --new-project: ${detail}`,
    );
  }

  return {
    project,
    conversationId: parseConversationId(result.stdout),
    stdout: result.stdout,
    stderr: result.stderr,
  };
}
