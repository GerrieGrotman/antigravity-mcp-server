import { z } from "zod";
import { UnifiedTool, StructuredToolResult, toolError } from "./registry.js";
import {
  archiveConversation,
  restoreConversation,
} from "../utils/agyArchiveStore.js";

const archiveArgsSchema = z.object({
  action: z
    .enum(["archive", "restore"])
    .default("archive")
    .describe("archive (default) or restore a conversation."),
  conversationId: z
    .string()
    .describe("Native Antigravity conversation ID to archive or restore."),
});

export const archiveConversationTool: UnifiedTool = {
  name: "archive-conversation",
  description:
    "Archive or restore a saved Antigravity conversation in this connector. Connector-side archiving hides the conversation from list-conversations; it does not change Antigravity Agent View. Conversations Antigravity itself marks archived stay archived until restored in Agent View.",
  zodSchema: archiveArgsSchema,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      action: { type: "string" },
      conversationId: { type: "string" },
      archived: { type: "boolean" },
    },
    required: ["action", "conversationId", "archived"],
  },
  category: "utility",
  execute: async (args) => {
    const action = (args.action as string) || "archive";
    const conversationId = String(args.conversationId || "");
    try {
      if (action === "restore") {
        const result = restoreConversation(conversationId);
        if (result.antigravityArchived) {
          return toolError(
            `❌ Conversation \`${conversationId}\` is archived in Antigravity itself. Restore it in Agent View (F3, or search \`s:archived\`). Connector-side restore cannot change Antigravity's archive state.`,
          );
        }
        if (!result.connectorRestored) {
          return toolError(
            `❌ Conversation \`${conversationId}\` is not archived by this connector.`,
          );
        }
        return {
          text: `Restored conversation \`${conversationId}\` in this connector.`,
          structuredContent: {
            action: "restore",
            conversationId,
            archived: false,
          },
        } as StructuredToolResult;
      }
      archiveConversation(conversationId);
      return {
        text: `Archived conversation \`${conversationId}\` in this connector. Antigravity Agent View is unchanged. Use \`agy conversations clean\` only when you intend to delete the transcript.`,
        structuredContent: {
          action: "archive",
          conversationId,
          archived: true,
        },
      } as StructuredToolResult;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return toolError(`❌ ${msg}`);
    }
  },
};
