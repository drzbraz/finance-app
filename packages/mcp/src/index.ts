import { readFileSync } from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { resolveApi } from './proxy.js';
import { createServer } from './server.js';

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
  const { server, stop } = createServer({ api, version });
  server.onclose = stop;

  process.stderr.write(`financas-mcp ${version} using ${api}\n`);
  void server.connect(new StdioServerTransport());
}

main();
