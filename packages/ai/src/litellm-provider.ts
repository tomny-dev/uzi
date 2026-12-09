/** Trusted, server-side configuration only; never derive endpoints from model or user input. */
export interface LiteLLMProviderOptions {
  readonly baseURL: string;
  readonly apiKey: string;
  readonly fetch?: typeof globalThis.fetch;
}

export interface LiteLLMProviderSettings {
  readonly name: "litellm";
  readonly baseURL: string;
  readonly apiKey: string;
  readonly fetch?: typeof globalThis.fetch;
}

/** Preserve a configured proxy path, normalize the terminal /v1, reject URL credentials. */
export function normalizeLiteLLMBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new TypeError("LiteLLM requires a valid proxy URL");
  }
  if (!["https:", "http:"].includes(url.protocol) || !url.hostname ||
      url.username || url.password || url.search || url.hash) {
    throw new TypeError("LiteLLM requires an HTTP(S) proxy URL without credentials, query or fragment");
  }
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/(?:\/v1)+$/i, "") + "/v1";
  return url.toString();
}

/**
 * Configure the consumer's existing AI SDK OpenAI-compatible provider factory.
 * No SDK adapter dependency, global cache, implicit env lookup or model selection.
 * Use HTTPS outside a trusted isolated development network.
 */
export function createLiteLLMProvider<Provider>(
  options: LiteLLMProviderOptions,
  createProvider: (settings: LiteLLMProviderSettings) => Provider,
): Provider {
  const apiKey = options.apiKey.trim();
  if (!apiKey || /[\r\n]/.test(options.apiKey)) {
    throw new TypeError("LiteLLM requires a valid API key");
  }
  return createProvider({
    name: "litellm",
    baseURL: normalizeLiteLLMBaseUrl(options.baseURL),
    apiKey,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
}
