/** Pure proxy logic: talks to the finance API over HTTP and shapes the answers for MCP. No stdio here. */

/** Longest a single API call may take before the tool call fails. */
export const REQUEST_TIMEOUT_MS = 30_000;

export const DEFAULT_API = 'http://127.0.0.1:8080/api';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

const UNREACHABLE_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ECONNRESET']);

const START_HINT = 'Não consegui falar com o app de finanças. Ele está rodando? Inicie com `npm run up` na pasta do projeto. (Finance app unreachable: start it with `npm run up`.)';

export interface ApiTool {
  name: string;
  description: string;
  kind: 'read' | 'write';
  inputSchema: Record<string, unknown>;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint?: true; destructiveHint?: true };
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: true;
}

/** Validates FINANCE_API: it must be http(s) on a loopback host, so data never leaves the machine through this proxy. */
export function resolveApi(value: string | undefined): string {
  const raw = value?.trim() || DEFAULT_API;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`FINANCE_API is not a valid URL: ${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`FINANCE_API must use http or https, got ${url.protocol}`);
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error(`FINANCE_API host must be loopback (127.0.0.1, localhost or [::1]), got ${url.hostname}: your data must not leave this machine.`);
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

class Unreachable extends Error {
  constructor() {
    super(START_HINT);
  }
}

const text = (message: string): ToolResult['content'] => [{ type: 'text', text: message }];

async function describeHttpError(res: Response): Promise<string> {
  let detail = '';
  try {
    const body = (await res.json()) as { message?: unknown };
    detail = Array.isArray(body.message) ? body.message.join('; ') : typeof body.message === 'string' ? body.message : '';
  } catch {
    // non-JSON body: the status alone has to do
  }
  return `A API respondeu ${res.status} (API error ${res.status})${detail ? `: ${detail}` : ''}`;
}

/** How often the catalog is fetched again while the app is not reachable. */
export const RETRY_MS = 10_000;

export function createProxy({ api, fetch: doFetch = fetch, onListChanged }: { api: string; fetch?: typeof fetch; onListChanged?: () => void }) {
  let catalog: ApiTool[] | undefined;
  let signature = '';
  let retry: ReturnType<typeof setInterval> | undefined;

  function stop(): void {
    if (retry) clearInterval(retry);
    retry = undefined;
  }

  /** Keeps trying in the background (the app may start after Claude does) until a catalog arrives. */
  function startRetry(): void {
    if (retry) return;
    retry = setInterval(() => {
      void loadCatalog(true).catch(() => undefined);
    }, RETRY_MS);
    retry.unref?.();
  }

  async function request(path: string, init?: RequestInit): Promise<Response> {
    try {
      // redirect: 'error' so a 3xx can never carry the request body off this machine.
      return await doFetch(`${api}${path}`, { method: 'GET', ...init, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new Error(`A API não respondeu em ${REQUEST_TIMEOUT_MS / 1000}s (API request timed out).`);
      }
      const code = (error as { cause?: { code?: string } }).cause?.code;
      if (code && UNREACHABLE_CODES.has(code)) throw new Unreachable();
      throw error;
    }
  }

  /** `notify` is false when the caller is about to hand the fresh list to the client itself. */
  async function loadCatalog(notify: boolean): Promise<ApiTool[]> {
    const res = await request('/tools', { method: 'GET' });
    if (!res.ok) throw new Error(await describeHttpError(res));
    const fresh = (await res.json()) as ApiTool[];
    const changed = JSON.stringify(fresh) !== signature;
    catalog = fresh;
    signature = JSON.stringify(fresh);
    stop();
    if (changed && notify) onListChanged?.();
    return fresh;
  }

  /**
   * The tool list is fetched on every ListTools request (it is local and cheap), so a restarted backend is always picked up.
   * If the app is not reachable the last good catalog is served, or an empty list (never an error, which clients show as
   * "no tools" until restart) while a background retry waits for the app.
   */
  async function listTools(): Promise<McpTool[]> {
    let tools: ApiTool[];
    try {
      tools = await loadCatalog(false);
    } catch {
      if (!catalog) startRetry();
      tools = catalog ?? [];
    }
    return tools.map(({ name, description, kind, inputSchema }) => ({
      name,
      description,
      inputSchema,
      annotations: kind === 'write' ? { destructiveHint: true } : { readOnlyHint: true },
    }));
  }

  async function callTool(name: string, args: Record<string, unknown> | undefined): Promise<ToolResult> {
    try {
      let tool = catalog?.find((t) => t.name === name);
      if (!tool) {
        const fresh = await loadCatalog(true);
        tool = fresh.find((t) => t.name === name);
        if (!tool && fresh.length === 0) return { isError: true, content: text(START_HINT) };
      }
      if (!tool) return { isError: true, content: text(`Ferramenta desconhecida (unknown tool): ${name}`) };
      const path = tool.kind === 'write' ? `/tools/${encodeURIComponent(name)}/apply` : `/tools/${encodeURIComponent(name)}`;
      const res = await request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args ?? {}) });
      if (!res.ok) return { isError: true, content: text(await describeHttpError(res)) };
      return { content: text(JSON.stringify(await res.json())) };
    } catch (error) {
      return { isError: true, content: text(error instanceof Error ? error.message : String(error)) };
    }
  }

  return { listTools, callTool, stop };
}
