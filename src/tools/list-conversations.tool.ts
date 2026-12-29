import { z } from "zod";
import { UnifiedTool, StructuredToolResult, toolError } from "./registry.js";
import { listSavedConversations } from "../utils/agyConversationsList.js";
import { projectSchema } from "./sharedSchemas.js";

const listConversationsArgsSchema = z.object({
  project: projectSchema.describe(
    "Antigravity project ID or name. Defaults to AGY_MCP_PROJECT. When set, only conversations in that project are returned.",
  ),
  includeArchived: z
    .boolean()
    .optional()
    .default(false)
    .describe(
      "Include archived conversations. Default false. Archived means connector-side archive or Antigravity annotations archived:true.",
    ),
});

export const listConversationsTool: UnifiedTool = {
  name: "list-conversations",
  description:
    "List saved Antigravity conversations, including ones started outside this connector or before a restart. Returns conversation ID, title or summary, last activity, and running state. Pass project or set AGY_MCP_PROJECT to limit the list to one project.",
  zodSchema: listConversationsArgsSchema,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: true,
  },
  outputSchema: {
    type: "object",
    properties: {
      projectId: { type: "string" },
      conversations: { type: "array" },
    },
    required: ["conversations"],
  },
  prompt: {
    description: "List saved Antigravity conversations",
  },
  category: "utility",
  execute: async (args) => {
    try {
      const { projectId, conversations } = await listSavedConversations({
        project: args.project as string | undefined,
        includeArchived: Boolean(args.includeArchived),
      });
      if (conversations.length === 0) {
        return {
          text: projectId
            ? `No saved conversations found in project \`${projectId}\`.`
            : "No saved conversations found.",
          structuredContent: { projectId, conversations: [] },
        } as StructuredToolResult;
      }
      let text = projectId
        ? `## Conversations in project \`${projectId}\` (${conversations.length})\n\n`
        : `## Saved conversations (${conversations.length})\n\n`;
      text += `| Conversation ID | Title | Last activity | Running | Project |\n`;
      text += `|-----------------|-------|---------------|---------|---------|\n`;
      for (const c of conversations) {
        text += `| \`${c.conversationId}\` | ${c.title} | ${c.lastActivity ?? "—"} | ${c.running ? "yes" : "no"} | ${c.projectId ?? "—"} |\n`;
      }
      text += `\nResume with \`ask-antigravity\` and \`conversationId\`.\n`;
      return {
        text,
        structuredContent: {
          projectId,
          conversations: conversations.map((c) => ({
            conversationId: c.conversationId,
            title: c.title,
            summary: c.summary,
            lastActivity: c.lastActivity,
            status: c.status,
            running: c.running,
            projectId: c.projectId,
            size: c.size,
            archived: c.archived,
          })),
        },
      } as StructuredToolResult;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return toolError(`❌ Failed to list Antigravity conversations: ${msg}`);
    }
  },
};
