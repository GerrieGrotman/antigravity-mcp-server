import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { Logger } from "./logger.js";

/**
 * Antigravity project definitions.
 *
 * There is no `agy projects` subcommand. `/projects` is interactive and is
 * rejected in print mode. Project files live under
 * `~/.gemini/config/projects/<id>.json` (documented for `/fork`, and observed
 * on CLI 1.6.5). Reads here are isolated to that directory and skip anything
 * that is not a regular `.json` file with a string `id`.
 */

export const DEFAULT_CLI_PROJECT_ID = "default-cli-project";

const PROJECT_FILE_RE = /^[A-Za-z0-9._-]+\.json$/;
const MAX_PROJECT_FILE_BYTES = 1_000_000;

export interface AgyProject {
  id: string;
  name: string;
  folders: string[];
  file: string;
  archived: boolean;
}

export function projectsDir(home: string = homedir()): string {
  return join(home, ".gemini", "config", "projects");
}

function folderFromUri(uri: unknown): string | undefined {
  if (typeof uri !== "string" || !uri) return undefined;
  if (uri.startsWith("file://")) {
    try {
      return decodeURIComponent(uri.replace(/^file:\/\//, ""));
    } catch {
      return uri.replace(/^file:\/\//, "");
    }
  }
  return uri;
}

function foldersOf(raw: Record<string, unknown>): string[] {
  const resources = raw.projectResources;
  if (!resources || typeof resources !== "object") return [];
  const list = (resources as { resources?: unknown }).resources;
  if (!Array.isArray(list)) return [];
  const folders: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const folder = folderFromUri((item as { folderUri?: unknown }).folderUri);
    if (folder) folders.push(folder);
  }
  return folders;
}

function parseProjectFile(
  filePath: string,
  fileName: string,
): AgyProject | null {
  try {
    const st = statSync(filePath);
    if (!st.isFile() || st.size > MAX_PROJECT_FILE_BYTES) return null;
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const raw = parsed as Record<string, unknown>;
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!id) return null;
    const name =
      typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : id;
    return {
      id,
      name,
      folders: foldersOf(raw),
      file: fileName,
      archived: raw.archived === true,
    };
  } catch (err) {
    Logger.warn(
      `Skipping unreadable Antigravity project file ${fileName}: ${err}`,
    );
    return null;
  }
}

/** List readable Antigravity projects. Missing directory → empty list. */
export function listProjects(home: string = homedir()): AgyProject[] {
  const dir = projectsDir(home);
  if (!existsSync(dir)) return [];
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch (err) {
    Logger.warn(`Could not read Antigravity projects directory: ${err}`);
    return [];
  }
  const projects: AgyProject[] = [];
  for (const name of names) {
    if (!PROJECT_FILE_RE.test(name)) continue;
    const project = parseProjectFile(join(dir, name), name);
    if (project && !project.archived) projects.push(project);
  }
  return projects.sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
}

/**
 * Resolve a project ID or display name. Throws a clear error when nothing
 * matches or when a name is ambiguous.
 */
export function resolveProject(
  idOrName: string,
  home: string = homedir(),
): AgyProject {
  const needle = idOrName.trim();
  if (!needle) {
    throw new Error(
      "Invalid arguments: project must be a non-empty ID or name.",
    );
  }
  const projects = listProjects(home);
  const byId = projects.filter((p) => p.id === needle);
  if (byId.length === 1) return byId[0];
  const byName = projects.filter((p) => p.name === needle);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    throw new Error(
      `Invalid arguments: Antigravity project name "${needle}" is ambiguous (${byName
        .map((p) => p.id)
        .join(", ")}). Pass the project ID.`,
    );
  }
  const known =
    projects.map((p) => `${p.name} (${p.id})`).join(", ") || "(none)";
  throw new Error(
    `Invalid arguments: Antigravity project "${needle}" was not found. Known projects: ${known}. Create one with \`agy --new-project\` or interactive \`/projects\`.`,
  );
}
