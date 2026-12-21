import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { INSTRUCTIONS } from './instructions.js';
import { createProxy } from './proxy.js';

/** The MCP server over the proxy; the stdio transport is attached by index.ts. `stop()` ends the background catalog retry. */
export function createServer({ api, version, fetch }: { api: string; version: string; fetch?: typeof globalThis.fetch }): { server: Server; stop: () => void } {
  const server = new Server({ name: 'financas', version }, { capabilities: { tools: { listChanged: true } }, instructions: INSTRUCTIONS });
  const proxy = createProxy({
    api,
    fetch,
    onListChanged: () => {
      void server.sendToolListChanged().catch(() => undefined); // not connected yet or already closed: nothing to tell
    },
  });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: await proxy.listTools() }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => proxy.callTool(params.name, params.arguments));
  return { server, stop: proxy.stop };
}
