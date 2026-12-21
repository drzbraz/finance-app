import { readFileSync } from 'node:fs';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createProxy, resolveApi } from './proxy.js';

// Stdout carries the MCP protocol only: every log goes to stderr.
function main(): void {
  let api: string;
  try {
    api = resolveApi(process.env.FINANCE_API);
  } catch (error) {
    process.stderr.write(`financas-mcp: ${(error as Error).message}\n`);
    process.exit(1);
  }

  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  const proxy = createProxy({ api });
  const server = new Server({ name: 'financas', version }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: await proxy.listTools() }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => proxy.callTool(params.name, params.arguments));

  process.stderr.write(`financas-mcp ${version} using ${api}\n`);
  void server.connect(new StdioServerTransport());
}

main();
