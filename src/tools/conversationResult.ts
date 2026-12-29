import { StructuredToolResult } from "./registry.js";

/**
 * Keep the existing text payload and add the native conversation ID in
 * structuredContent so callers can resume without listing conversations.
 */
export function withConversationId(
  text: string,
  conversationId?: string,
  extra?: Record<string, unknown>,
): StructuredToolResult {
  return {
    text,
    structuredContent: {
      ...extra,
      conversationId: conversationId ?? null,
      response: extra?.response ?? text,
    },
  };
}
