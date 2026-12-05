import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { jsonValueSchema, type JsonObject } from '@project/core';
import { z } from 'zod';

/** What a tool call answered: its text content, joined, and whether it reported an error. */
export interface ToolAnswer {
  readonly text: string;
  readonly isError: boolean;
}

/** Call one tool, parsing its answer as the protocol's tool result. */
export const callTool = async (
  client: Client,
  name: string,
  args: Readonly<Record<string, string>> = {},
): Promise<ToolAnswer> => {
  const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
  const text = result.content.map((item) => (item.type === 'text' ? item.text : '')).join('');
  return { text, isError: result.isError === true };
};

/** A tool result's structured content, parsed as JSON. */
const structuredSchema = z.object({
  structuredContent: z.record(z.string(), jsonValueSchema).optional(),
});

/**
 * Call one tool and answer the structured content it carried beside its text:
 * a refusal's kind and the path it was about, or a check's outcome and
 * refusals, which the MCP conformance session compares across runtimes.
 */
export const callToolStructured = async (
  client: Client,
  name: string,
  args: Readonly<Record<string, string>> = {},
): Promise<JsonObject | undefined> =>
  structuredSchema.parse(await client.callTool({ name, arguments: args })).structuredContent;
