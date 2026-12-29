import { z } from "zod";
import { UnifiedTool, StructuredToolResult, toolError } from "./registry.js";
import { listProjects } from "../utils/agyProjects.js";

const listProjectsArgsSchema = z.object({});

export const listProjectsTool: UnifiedTool = {
  name: "list-projects",
  description:
    "List Antigravity projects available on this machine (ID, name, folders). There is no `agy projects` CLI command; this reads the project files the CLI stores under ~/.gemini/config/projects/.",
  zodSchema: listProjectsArgsSchema,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      projects: { type: "array" },
    },
    required: ["projects"],
  },
  prompt: {
    description: "List Antigravity projects on this machine",
  },
  category: "utility",
  execute: async () => {
    try {
      const projects = listProjects();
      if (projects.length === 0) {
        return {
          text: `**No Antigravity projects found**

Project files are stored under \`~/.gemini/config/projects/\`. Create one with \`agy --new-project\` from the folder that should belong to it, or interactively with \`/projects\` in \`agy\`.`,
          structuredContent: { projects: [] },
        } as StructuredToolResult;
      }
      let text = `## Antigravity projects (${projects.length})\n\n`;
      text += `| ID | Name | Folders |\n|----|------|---------|\n`;
      for (const p of projects) {
        const folders = p.folders.length ? p.folders.join(", ") : "—";
        text += `| \`${p.id}\` | ${p.name} | ${folders} |\n`;
      }
      return {
        text,
        structuredContent: {
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            folders: p.folders,
          })),
        },
      } as StructuredToolResult;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return toolError(`❌ Failed to list Antigravity projects: ${msg}`);
    }
  },
};
