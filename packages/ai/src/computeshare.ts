import {
  sanitizePublicSource,
  validPublicQuery,
  type WebSearchProvider,
  type WebSearchSource,
} from './web-search.js';

export interface ComputeShareConfig {
  readonly baseURL: string;
  readonly apiKey: string;
  readonly modelId: string;
}

export interface ComputeShareClientOptions extends ComputeShareConfig {
  readonly fetch?: typeof globalThis.fetch;
  /** Search timeout only. The caller owns inference and stream deadlines. */
  readonly timeoutMs?: number;
}

export interface ComputeShareProviderSettings {
  readonly name: 'computeshare';
  readonly baseURL: string;
  readonly apiKey: string;
  readonly fetch: typeof globalThis.fetch;
}

function normalizeConfig(config: ComputeShareConfig): ComputeShareConfig {
  const endpoint = config.baseURL.trim();
  const apiKey = config.apiKey.trim();
  const modelId = config.modelId.trim();
  if (!endpoint || !apiKey || !modelId) {
    throw new TypeError('ComputeShare requires a base URL, application key and model');
  }
  // Validate the literal path before URL parsing can normalize dot segments.
  if (!/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/api(?:\/inference\/v1)?\/?$/.test(endpoint) ||
      !URL.canParse(endpoint) || /[\r\n]/.test(config.baseURL)) {
    throw new TypeError('Invalid ComputeShare URL');
  }
  const url = new URL(endpoint);
  if (url.port === '0' || !url.hostname.split('.').every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new TypeError('Invalid ComputeShare URL');
  }
  if (!/^[!-~]{1,512}$/.test(apiKey) || /[\r\n]/.test(config.apiKey) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,99}$/.test(modelId)) {
    throw new TypeError('Invalid ComputeShare application key or model');
  }
  return { baseURL: url.origin + '/api', apiKey, modelId };
}

/** Read trusted server settings. Missing configuration is distinct from a partial rollout. */
export function readComputeShareConfig(
  env: Readonly<Record<string, string | undefined>>,
): ComputeShareConfig | null {
  const baseURL = env.COMPUTESHARE_BASE_URL ?? '';
  const apiKey = env.COMPUTESHARE_API_KEY ?? '';
  const modelId = env.COMPUTESHARE_MODEL ?? '';
  if (!baseURL.trim() && !apiKey.trim() && !modelId.trim()) return null;
  return normalizeConfig({ baseURL, apiKey, modelId });
}

const MAX_SEARCH_BYTES = 128 * 1024;

async function readSources(response: Response, limit: number): Promise<WebSearchSource[]> {
  if (!response.ok || !response.body || response.redirected) {
    await response.body?.cancel();
    throw new Error('Search unavailable');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_SEARCH_BYTES) throw new RangeError('Search response too large');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  const body: unknown = JSON.parse(text + decoder.decode());
  if (!body || typeof body !== 'object' || !('sources' in body) ||
      !Array.isArray(body.sources) || body.sources.length > 10) {
    throw new Error('Invalid search response');
  }
  const sources = new Map<string, WebSearchSource>();
  for (const item of body.sources) {
    const source = sanitizePublicSource(item);
    if (source && !sources.has(source.url)) sources.set(source.url, source);
    if (sources.size === limit) break;
  }
  return [...sources.values()];
}

/** Use a single app credential, keeping tool authorization and budgets in the consuming app. */
export function createComputeShareClient<Provider>(
  options: ComputeShareClientOptions,
  createProvider: (settings: ComputeShareProviderSettings) => Provider,
): { provider: Provider; modelId: string; search: WebSearchProvider } {
  const { baseURL, apiKey, modelId } = normalizeConfig(options);
  const timeoutMs = options.timeoutMs ?? 7_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > 20_000) {
    throw new RangeError('Invalid ComputeShare search timeout');
  }
  const fetcher = options.fetch ?? globalThis.fetch;
  const provider = createProvider({
    name: 'computeshare',
    baseURL: baseURL + '/inference/v1',
    apiKey,
    fetch: (input, init) => fetcher(input, { ...init, redirect: 'error' }),
  });
  const search: WebSearchProvider = async ({ query, limit, timeRange, signal }) => {
    const terms = validPublicQuery(query, 1, 400);
    if (!terms || !Number.isInteger(limit) || limit < 1 || limit > 10 ||
        !['any', 'day', 'month', 'year'].includes(timeRange)) {
      throw new TypeError('Invalid ComputeShare search request');
    }
    signal?.throwIfAborted();
    const controller = new AbortController();
    const onAbort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(baseURL + '/search/v1/web', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        redirect: 'error',
        signal: controller.signal,
        body: JSON.stringify({ query: terms, limit, timeRange }),
      });
      const sources = await readSources(response, limit);
      controller.signal.throwIfAborted();
      return sources;
    } catch {
      signal?.throwIfAborted();
      // Do not forward upstream errors, query text or response fragments.
      throw new Error('ComputeShare search unavailable');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  };
  return { provider, modelId, search };
}
