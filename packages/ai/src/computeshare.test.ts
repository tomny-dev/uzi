import { describe, expect, it, vi } from 'vitest';
import {
  createComputeShareClient,
  readComputeShareConfig,
  type ComputeShareProviderSettings,
  type WebSearchRequest,
} from './index.js';

const config = { baseURL: 'https://gateway.example:8443/api', apiKey: 'app-token', modelId: 'alias' };
const env = {
  COMPUTESHARE_BASE_URL: config.baseURL,
  COMPUTESHARE_API_KEY: config.apiKey,
  COMPUTESHARE_MODEL: config.modelId,
};
const request: WebSearchRequest = { query: 'public docs', limit: 2, timeRange: 'month' };
const source = { title: 'Example', url: 'https://example.org/docs', snippet: 'Public' };
const factory = (settings: ComputeShareProviderSettings) => settings;
const client = (fetch: typeof globalThis.fetch) => createComputeShareClient({ ...config, fetch }, factory);

describe('ComputeShare configuration', () => {
  it('distinguishes unconfigured from every partial configuration', () => {
    expect(readComputeShareConfig({})).toBeNull();
    expect(readComputeShareConfig({ COMPUTESHARE_MODEL: ' ' })).toBeNull();
    for (let mask = 1; mask < 7; mask++) {
      const partial = Object.fromEntries(Object.entries(env).filter((_, i) => mask & (1 << i)));
      expect(() => readComputeShareConfig(partial)).toThrow('ComputeShare requires');
    }
  });

  it.each(['', '/', '/inference/v1', '/inference/v1/'])('normalizes the base suffix "%s"', suffix => {
    expect(readComputeShareConfig({
      ...env, COMPUTESHARE_BASE_URL: config.baseURL + suffix, COMPUTESHARE_MODEL: ' alias ',
    })).toEqual(config);
  });

  it.each([
    'http://gateway.example/api', 'https://token@gateway.example/api', 'https://gateway.example/api?key=private',
    'https://gateway.example/api#', 'https://gateway.example:99999/api', 'https://gateway.example/api/Inference/v1',
    'https://gateway.example/invalid/../api', 'https://gateway.example//api', 'https://gateway.example/api/other',
  ])('rejects invalid bases before provider creation (%s)', baseURL => {
    const create = vi.fn();
    expect(() => createComputeShareClient({ ...config, baseURL }, create)).toThrow('Invalid ComputeShare URL');
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects invalid credentials, model aliases and deadlines', () => {
    expect(() => clientWith({ apiKey: 'token\r\nX: other' })).toThrow(TypeError);
    expect(() => clientWith({ modelId: 'model one' })).toThrow(TypeError);
    expect(() => clientWith({ timeoutMs: 0 })).toThrow(RangeError);
    function clientWith(extra: { apiKey?: string; modelId?: string; timeoutMs?: number }) {
      return createComputeShareClient({ ...config, ...extra }, factory);
    }
  });
});

describe('ComputeShare client', () => {
  it('uses fixed inference and search paths and never forwards arbitrary query fields', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({ sources: [source] }));
    const { provider, modelId, search } = client(fetch);
    expect(fetch).not.toHaveBeenCalled();
    expect(modelId).toBe(config.modelId);
    expect(provider).toMatchObject({ name: 'computeshare', baseURL: config.baseURL + '/inference/v1', apiKey: config.apiKey });
    await provider.fetch(provider.baseURL + '/chat/completions', { redirect: 'follow' });
    expect(fetch.mock.calls[0]?.[1]?.redirect).toBe('error');
    const input = { ...request, extra: 'private context' };
    expect(await search(input)).toEqual([source]);
    expect(fetch).toHaveBeenLastCalledWith(config.baseURL + '/search/v1/web', expect.objectContaining({
      method: 'POST', redirect: 'error', body: JSON.stringify(request),
      headers: expect.objectContaining({ Authorization: 'Bearer app-token' }),
    }));
  });

  it('sanitizes, filters and deduplicates sources within the caller limit', async () => {
    const { search } = client(async () => Response.json({ sources: [
      { ...source, url: 'https://127.0.0.1/info' },
      { ...source, title: '<b>Example</b>', url: source.url + '?utm_source=test#fragment' },
      source,
      { ...source, url: 'https://example.org/other' },
    ] }));
    expect(await search({ ...request, limit: 1 })).toEqual([source]);
    expect(await search(request)).toEqual([source, { ...source, url: 'https://example.org/other' }]);
  });

  it('enforces public-query, time and result bounds before sending', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const { search } = client(fetch);
    for (const input of [
      { query: ' ' }, { query: 'a'.repeat(401) }, { query: 'name@example.org' }, { query: 'token=private' },
      { limit: 0 }, { limit: 11 }, { limit: 1.1 }, { timeRange: 'invalid' },
    ]) await expect(search({ ...request, ...input } as WebSearchRequest)).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports sanitized errors for upstream, malformed and oversized responses', async () => {
    for (const response of [
      new Response('private', { status: 503 }), new Response('private'), Response.json({ payload: 'private' }),
      Response.json({ sources: [], extra: 'private'.repeat(20000) }),
    ]) {
      const { search } = client(async () => response);
      await expect(search(request)).rejects.toThrow(/^ComputeShare search unavailable$/);
    }
    const { search } = client(async () => { throw new Error('private'); });
    await expect(search(request)).rejects.toThrow(/^ComputeShare search unavailable$/);
  });

  it('propagates caller cancellation and avoids starting an already cancelled request', async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(async (_, init) => {
      controller.abort();
      init?.signal?.throwIfAborted();
      return Response.json({ sources: [] });
    });
    const { search } = client(fetch);
    const cancelled = () => search({ ...request, signal: controller.signal });
    await expect(cancelled()).rejects.toMatchObject({ name: 'AbortError' });
    await expect(cancelled()).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('aborts stalled search without changing the inference deadline', async () => {
    vi.useFakeTimers();
    try {
      const { search } = client((_, init) => new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('timed out')));
      }));
      const check = expect(search(request)).rejects.toThrow('ComputeShare search unavailable');
      await vi.advanceTimersByTimeAsync(7000);
      await check;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
