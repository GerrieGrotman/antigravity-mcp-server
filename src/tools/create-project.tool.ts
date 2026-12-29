import { z } from "zod";
import { UnifiedTool, StructuredToolResult, toolError } from "./registry.js";
import { createProject } from "../utils/agyCreateProject.js";

const createProjectArgsSchema = z.object({
  workingDir: z
    .string()
    .optional()
    .describe(
      "Folder that should belong to the new project. The CLI names the project after this folder.",
    ),
  prompt: z
    .string()
    .optional()
    .describe(
      "Optional print-mode prompt used to start the new project. Defaults to a short initialization prompt.",
    ),
  model: z
    .string()
    .optional()
    .describe(
      "Optional model override for the initialization conversation. Omit to use the Antigravity CLI default.",
    ),
  timeout: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Maximum execution time in milliseconds (default 120000)"),
});

export const createProjectTool: UnifiedTool = {
  name: "create-project",
  description:
    "Create an Antigravity project with `agy --new-project`. The CLI names the project after the working folder and attaches that folder as a resource. Rename later with interactive `/projects` if needed.",
  zodSchema: createProjectArgsSchema,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: true,
  },
  outputSchema: {
    type: "object",
    properties: {
      project: { type: "object" },
      conversationId: { type: "string" },
    },
    required: ["project"],
  },
  prompt: {
    description: "Create an Antigravity project for the current folder",
  },
  category: "utility",
  execute: async (args) => {
    try {
      const created = await createProject({
        workingDir: args.workingDir as string | undefined,
        prompt: args.prompt as string | undefined,
        model: args.model as string | undefined,
        timeoutMs: args.timeout as number | undefined,
      });
      const folders = created.project.folders.length
        ? created.project.folders.join(", ")
        : "—";
      return {
        text: `Created Antigravity project **${created.project.name}** (\`${created.project.id}\`)\nFolders: ${folders}${
          created.conversationId
            ? `\nConversation: \`${created.conversationId}\``
            : ""
        }\n\nRename is only available interactively with \`/projects\` in \`agy\`.`,
        structuredContent: {
          project: {
            id: created.project.id,
            name: created.project.name,
            folders: created.project.folders,
          },
          conversationId: created.conversationId,
        },
      } as StructuredToolResult;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return toolError(`❌ ${msg}`);
    }
  },
};
