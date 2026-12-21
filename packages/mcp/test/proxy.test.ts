import { createProxy, resolveApi, DEFAULT_API } from '../src/proxy.js';

const API = 'http://127.0.0.1:8080/api';
const schema = { type: 'object', additionalProperties: false, required: ['year'], properties: { year: { type: 'integer' } } };
const catalog = [
  { name: 'totals', description: 'Totals', kind: 'read', inputSchema: schema },
  { name: 'save_thing', description: 'Saves', kind: 'write', inputSchema: schema },
];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => handler(String(url), init));
  return { fetchMock, proxy: createProxy({ api: API, fetch: fetchMock as unknown as typeof fetch }) };
}

const routes = (url: string) => (url === `${API}/tools` ? json(catalog) : json({ ok: true }));

describe('listTools', () => {
  it('lists every tool with its schema and the right hint', async () => {
    const { proxy, fetchMock } = setup(routes);
    const tools = await proxy.listTools();
    expect(fetchMock).toHaveBeenCalledWith(`${API}/tools`, expect.anything());
    expect(tools).toEqual([
      { name: 'totals', description: 'Totals', inputSchema: schema, annotations: { readOnlyHint: true } },
      { name: 'save_thing', description: 'Saves', inputSchema: schema, annotations: { destructiveHint: true } },
    ]);
  });

  it('fails with the start-the-app hint when the app is not running', async () => {
    const { proxy } = setup(() => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    });
    await expect(proxy.listTools()).rejects.toThrow(/npm run up/);
  });

  it('fails when the API answers with an error status', async () => {
    const { proxy } = setup(() => json({ message: 'boom' }, 500));
    await expect(proxy.listTools()).rejects.toThrow(/500/);
  });
});

describe('callTool', () => {
  it('forwards a read call to the run endpoint and returns the JSON as text', async () => {
    const { proxy, fetchMock } = setup((url) => (url === `${API}/tools` ? json(catalog) : json({ income: 10 })));
    const result = await proxy.callTool('totals', { year: 2026 });
    const call = fetchMock.mock.calls.find(([u]) => String(u) === `${API}/tools/totals`)!;
    expect(call[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ year: 2026 }) });
    expect(result.isError).toBeUndefined();
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual({ income: 10 });
  });

  it('sends a write call to /apply', async () => {
    const { proxy, fetchMock } = setup(routes);
    await proxy.callTool('save_thing', { year: 2026 });
    expect(fetchMock.mock.calls.map(([u]) => String(u))).toContain(`${API}/tools/save_thing/apply`);
  });

  it('uses the catalog cached by listTools instead of fetching it again', async () => {
    const { proxy, fetchMock } = setup(routes);
    await proxy.listTools();
    await proxy.callTool('totals', { year: 2026 });
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === `${API}/tools`)).toHaveLength(1);
  });

  it('defaults a missing argument object to {}', async () => {
    const { proxy, fetchMock } = setup(routes);
    await proxy.callTool('totals', undefined);
    const call = fetchMock.mock.calls.find(([u]) => String(u) === `${API}/tools/totals`)!;
    expect(call[1]?.body).toBe('{}');
  });

  it('turns an HTTP 400 into an error result with the API messages', async () => {
    const { proxy } = setup((url) => (url === `${API}/tools` ? json(catalog) : json({ statusCode: 400, error: 'Bad Request', message: ['/year must be integer', 'input must NOT have additional properties (x)'] }, 400)));
    const result = await proxy.callTool('totals', { year: 'x' });
    expect(result.isError).toBe(true);
    const text = (result.content[0] as { text: string }).text;
    expect(text).toContain('400');
    expect(text).toContain('/year must be integer');
    expect(text).toContain('additional properties (x)');
  });

  it('accepts a string message and a non-JSON error body', async () => {
    const a = setup((url) => (url === `${API}/tools` ? json(catalog) : json({ message: 'Nope' }, 404)));
    expect(((await a.proxy.callTool('totals', {})).content[0] as { text: string }).text).toContain('Nope');
    const b = setup((url) => (url === `${API}/tools` ? json(catalog) : new Response('<html>bad gateway</html>', { status: 502 })));
    const result = await b.proxy.callTool('totals', {});
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain('502');
  });

  it('tells the user to start the app when the connection is refused', async () => {
    const { proxy } = setup(() => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    });
    const result = await proxy.callTool('totals', {});
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toMatch(/npm run up/);
  });

  it('reports other network errors with their message', async () => {
    const { proxy } = setup((url) => {
      if (url === `${API}/tools`) return json(catalog);
      throw new Error('socket hang up');
    });
    const result = await proxy.callTool('totals', {});
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain('socket hang up');
  });

  it('reports an unknown tool without calling a run endpoint', async () => {
    const { proxy, fetchMock } = setup(routes);
    const result = await proxy.callTool('nope', {});
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain('nope');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('request options', () => {
  it('never follows redirects and always carries a timeout signal', async () => {
    const { proxy, fetchMock } = setup(routes);
    await proxy.callTool('totals', { year: 1 });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.redirect).toBe('error');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it.each(['TimeoutError', 'AbortError'])('maps a %s to a readable timed-out message', async (name) => {
    const { proxy } = setup(() => {
      throw Object.assign(new Error('aborted'), { name });
    });
    await expect(proxy.listTools()).rejects.toThrow(/timed out/);
    const result = await proxy.callTool('totals', {});
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toMatch(/timed out/);
  });

  it.each(['EHOSTUNREACH', 'ECONNRESET', 'ENOTFOUND'])('treats %s like a stopped app', async (code) => {
    const { proxy } = setup(() => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code } });
    });
    await expect(proxy.listTools()).rejects.toThrow(/npm run up/);
  });
});

describe('resolveApi', () => {
  it('defaults to the local API and strips a trailing slash', () => {
    expect(resolveApi(undefined)).toBe(DEFAULT_API);
    expect(resolveApi('http://localhost:9000/api/')).toBe('http://localhost:9000/api');
    expect(resolveApi('http://[::1]:8080/api')).toBe('http://[::1]:8080/api');
  });

  it('accepts localhost in any case and over https, and returns the normalized URL', () => {
    expect(resolveApi('http://LOCALHOST:9000/api')).toBe('http://localhost:9000/api');
    expect(resolveApi('https://localhost')).toBe('https://localhost');
    expect(resolveApi('http://localhost:9000/api//?x=1#y')).toBe('http://localhost:9000/api');
  });

  it.each(['http://example.com/api', 'http://192.168.1.5:8080/api', 'https://127.0.0.1.evil.com/api', 'http://0.0.0.0:8080/api', 'http://localhost@evil.com/api', 'http://[::ffff:127.0.0.1]:8080/api'])('rejects the non-loopback host in %s', (url) => {
    expect(() => resolveApi(url)).toThrow(/loopback/);
  });

  it('rejects something that is not a URL and non-http protocols', () => {
    expect(() => resolveApi('not a url')).toThrow(/FINANCE_API/);
    expect(() => resolveApi('ftp://127.0.0.1/api')).toThrow(/http/);
  });
});
