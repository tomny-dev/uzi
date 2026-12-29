export { createHarnessAgent, type HarnessAgentOptions } from './agent.js';
export {
  createEvidenceRegistry,
  isSafeInternalPath,
  type EvidenceRegistry,
  type EvidenceSource,
} from './evidence.js';

export { createWebSearchTool, isSafePublicWebURL } from './web-search.js';
export type { WebSearchToolOptions, WebSearchSource, WebSearchRequest, WebSearchProvider, WebSearchTimeRange, WebSearchToolResult } from './web-search.js';
export { createSearxngSearch } from './searxng.js';
export type { SearxngSearchOptions } from './searxng.js';

export { createLiteLLMMcpSearch } from './litellm-mcp-search.js';
export type { LiteLLMMcpSearchOptions } from './litellm-mcp-search.js';

export { createLiteLLMProvider, normalizeLiteLLMBaseUrl, type LiteLLMProviderOptions, type LiteLLMProviderSettings } from './litellm-provider.js';

export { createComputeShareClient, readComputeShareConfig } from './computeshare.js';
export type { ComputeShareConfig, ComputeShareClientOptions, ComputeShareProviderSettings } from './computeshare.js';
