import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { INSTRUCTIONS } from '../src/instructions.js';
import { createServer } from '../src/server.js';

const API = 'http://127.0.0.1:8080/api';
const catalog = [{ name: 'totals', description: 'Totals', kind: 'read', inputSchema: { type: 'object' } }];
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

async function connect(fetchMock: typeof fetch) {
  const { server, stop } = createServer({ api: API, version: '9.9.9', fetch: fetchMock });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  const changed = vi.fn();
  client.setNotificationHandler(ToolListChangedNotificationSchema, changed);
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return { client, changed, stop };
}

describe('MCP server', () => {
  afterEach(() => vi.useRealTimers());

  it('advertises instructions with the units glossary and tools.listChanged', async () => {
    const { client, stop } = await connect((async () => json(catalog)) as unknown as typeof fetch);
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    expect(INSTRUCTIONS).toMatch(/EUR/);
    expect(INSTRUCTIONS).toMatch(/BRL/);
    expect(INSTRUCTIONS).toMatch(/fraction/);
    expect(INSTRUCTIONS).toMatch(/Portuguese/);
    expect(INSTRUCTIONS).toMatch(/negativeForecast/);
    expect(client.getServerCapabilities()?.tools).toEqual({ listChanged: true });
    expect(client.getServerVersion()).toMatchObject({ name: 'financas', version: '9.9.9' });
    stop();
  });

  it('lists an empty catalog when the app is down, then sends tools/list_changed once it is up', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    let up = false;
    const fetchMock = (async () => {
      if (!up) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      return json(catalog);
    }) as unknown as typeof fetch;
    const { client, changed, stop } = await connect(fetchMock);
    expect((await client.listTools()).tools).toEqual([]);
    up = true;
    await vi.advanceTimersByTimeAsync(10_000);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(['totals']);
    stop();
  });

  it('calls a tool through the proxy', async () => {
    const fetchMock = (async (url: string) => (String(url).endsWith('/tools') ? json(catalog) : json({ ok: 1 }))) as unknown as typeof fetch;
    const { client, stop } = await connect(fetchMock);
    const result = await client.callTool({ name: 'totals', arguments: {} });
    expect(result.content).toEqual([{ type: 'text', text: '{"ok":1}' }]);
    stop();
  });
});
