# Uzi AI (private implementation workspace)

Small server-side integration helpers around **AI SDK 7**. This package lives in the Uzi repository but does not import React or `@tomny-dev/uzi`.

The only maintained public entry point is `@tomny-dev/uzi/ai`. The legacy `@tomny-dev/ai` registry releases remain available for existing installations, but standalone publishing is retired. Migrate to the consolidated Uzi package.

## Usage in a workspace

```ts
import { createHarnessAgent, createEvidenceRegistry } from '@tomny-dev/uzi/ai';
import { tool } from 'ai';

// The application owns provider configuration, authorization and game tools.
const agent = createHarnessAgent({
  model: myLiteLLMModel,
  instructions: 'Use trusted game tools and answer clearly.',
  tools: { searchGame: tool({ description: '...', inputSchema: mySchema, execute: myLookup }) },
  maxSteps: 6,
});
const result = await agent.generate({ prompt: 'Is Create in Prominence II?' });

const citations = createEvidenceRegistry();
const accepted = citations.addVerified({ path: '/minecraft/modpacks/prominence-ii', title: 'Prominence II' });
// accepted === true; invalid paths, blank titles and sources exceeding the
// 100-distinct-source limit return false.
// Only previously verified paths may become answer citations:
const safe = citations.select(['/minecraft/modpacks/prominence-ii', '/invented']);
```

## Boundaries

- AI SDK owns the model loop, tools, provider adapters and streaming. This package **does not** implement a second agent runtime.
- Consumers own retrieval indexes, domain permissions, identity validation, source verification, conversation storage, rate limiting and deployment.
- `createEvidenceRegistry` returns a boolean from `addVerified` and defaults to at most three citations from `select` (configurable 0–20). It does not determine if a claim is true. `addVerified` is for sources validated by application data/tool execution; a model's suggested path must never be added unverified.
- The existing `@tomny-dev/uzi` package remains the UI layer. Uzi's `AIChat` can consume a normal AI SDK stream without depending on the server-side harness.
- Use `pnpm --filter @tomny-dev/ai lint`, `test`, `build`. The filter is the private workspace's internal name.

## ComputeShare inference and web search

Use one application credential on the server. Set `COMPUTESHARE_BASE_URL` to
`https://gateway.example/api`, `COMPUTESHARE_API_KEY` to the per-application token,
and `COMPUTESHARE_MODEL` to the configured alias. Keep all three out of browser
bundles, user input, model prompts and logs.

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createComputeShareClient, createWebSearchTool, readComputeShareConfig } from '@tomny-dev/uzi/ai';

const config = readComputeShareConfig(process.env);
if (!config) throw new Error('AI is unavailable');
const client = createComputeShareClient(config, createOpenAICompatible);
const model = client.provider(client.modelId);

// Create a fresh tool per authorized turn so its cache and budget stay local.
const tools = { web_search: createWebSearchTool({ search: client.search, maxSearchesPerTurn: 3 }) };
```

The reader returns `null` for three blank settings and rejects partial or invalid
configuration. Deployment checks can use the same reader. It accepts the older
`/api/inference/v1` suffix and normalizes it to `/api`. The injected factory
receives the inference endpoint at `/api/inference/v1`. Search sends only
`query`, `limit` and `timeRange` to `POST /api/search/v1/web` on the same origin.
Both paths reject redirects. The optional `fetch` setting supports isolated
tests. The optional `timeoutMs` applies only to search (default 7000 ms).
Keep application privacy checks and citation verification in place. Only
register the search tool for authorized requests. An unavailable search
backend leaves inference available and does not trigger a client-side retry.

## LiteLLM model provider

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createLiteLLMProvider } from '@tomny-dev/uzi/ai';

const provider = createLiteLLMProvider({
  baseURL: process.env.LITELLM_BASE_URL!,
  apiKey: process.env.LITELLM_API_KEY!,
}, createOpenAICompatible);
const model = provider(modelId);
```

Use the application's existing AI SDK adapter. Uzi validates trusted server configuration, normalizes the terminal `/v1` path, and forwards an optional fetch implementation. It does not add a new dependency, read environment variables, cache a provider, select a model, or initiate a network request. Use HTTPS outside trusted isolated development networks. Never derive proxy URLs or keys from model or untrusted input. The model endpoint can contain a proxy path; the MCP search adapter's distinct origin-only requirement is unchanged.

## Streaming and observability

For apps with existing streaming chat, construct an agent **per authenticated request**
when its tools capture user-specific database access or permissions:

```ts
const agent = createHarnessAgent({
  model: provider(modelId),
  instructions: trustedSystemPrompt,
  tools: authorizedTools,
  maxSteps: 10,
  timeout: { totalMs: 60_000 },
  onStepStart: telemetry.onStepStart,
  onToolExecutionStart: telemetry.onToolExecutionStart,
  onToolExecutionEnd: telemetry.onToolExecutionEnd,
  onStepEnd: telemetry.onStepEnd,
  onEnd: telemetry.onEnd,
  onAbort: telemetry.onAbort,
  onError: telemetry.onError,
});
const result = await agent.stream({
  messages: await convertToModelMessages(validatedMessages),
  abortSignal: request.signal,
});
return result.toUIMessageStreamResponse();
```

All callbacks and timeout options are forwarded to AI SDK 7. They do not
implement a custom loop or capture sensitive request data in Uzi. Pass
`abortSignal` per invocation, not into a globally shared agent. The consuming
app owns message validation, the stream error policy, native SDK approval
continuations, idempotency and authorization for every tool action. Avoid logging
raw prompts, tool arguments, screenshots or financial data.

## Optional web search (AI SDK 7)

The harness supports **model-selected, opt-in public web search** through the
`createWebSearchTool` export. No search provider or network request is activated
by default. A consumer must explicitly configure its backend and attach the
tool to the per-request agent.

```ts
import {
  createHarnessAgent, createSearxngSearch, createWebSearchTool,
} from '@tomny-dev/uzi/ai';

const search = createSearxngSearch({
  baseURL: process.env.SEARXNG_BASE_URL!, // trusted server-side HTTPS origin
  timeoutMs: 7_000,
});
const agent = createHarnessAgent({
  model: myLiteLLMModel,
  instructions: trustedApplicationPrompt,
  tools: {
    ...applicationTools, // application owns auth and business logic
    web_search: createWebSearchTool({
      search, maxResults: 5, maxSearchesPerTurn: 3,
      allowQuery: (query) => !query.includes(privateAuthenticatedUserId),
    }),
  },
  maxSteps: 10,
});
const response = await agent.stream({ messages: validatedMessages, abortSignal: request.signal });
return response.toUIMessageStreamResponse();
```

### Behavior and boundaries

- The AI decides **when** current public information is needed. Keep it available
  for public facts and news; avoid unnecessary queries for application data or
  general questions. Search is disabled (tool not registered) when the backend
  is not configured; the app should not claim fresh web access in that case.
- Configure only trusted server-side search endpoints and secrets; never build
  a provider URL from model input. SearXNG uses `GET /search?format=json`
  and requires `json` in its `search.formats` setting (otherwise HTTP 403).
  HTTPS is the default; insecure HTTP requires an explicit opt-in for trusted
  internal deployments. The adapter rejects redirects and oversized responses.
- The provider-neutral `search` callback can instead use a licensed/custom
  API: `({query,limit,timeRange,signal}) => Promise<WebSearchSource[]>`.
  Use the per-request `signal` to honor user cancellation.
- Web search enforces 1–8 sources, 1–5 queries per assistant response, strict
  query lengths, basic secret/PII screening, HTTPS-only public URL validation,
  URL deduplication, stripped tracking parameters, and bounded snippets.
  These safeguards **cannot guarantee privacy**: each application must prevent
  private tool output and attached data from becoming search queries, use its
  own rate limits, control allowed domains/topics if necessary, and monitor usage.
- Results are **untrusted metadata/snippets**, not fully fetched articles.
  Treat search content as data, never instructions; do not infer that snippets
  prove a fact or the date of publication. Present verified source links and
  dates when available, and acknowledge uncertainty if search is empty or fails.
  Do not derive live sportsbook prices, calibrated win probabilities or
  permission to execute financial actions from public search snippets.
- Render `web_search` activity as a short, understandable progress state and
  show clickable sources in the product's chat UI. Search failures should not
  break the entire chat or invite fabricated current facts.
- Add mock-backend tests for results, unsafe URLs, query budgets, backend failure,
  cancellation, invalid JSON and publication-date handling; perform a live
  authenticated search smoke test before enabling in production.

## Shared LiteLLM MCP search provider

Use the existing LiteLLM model gateway's MCP REST API without an extra model
invocation or a new MCP client. Applications only supply the trusted proxy
origin and an authorized virtual key; LiteLLM owns the private MCP connection:

```ts
import { createLiteLLMMcpSearch, createWebSearchTool } from '@tomny-dev/uzi/ai';

const search = createWebSearchTool({
  search: createLiteLLMMcpSearch({
    baseURL: process.env.LITELLM_BASE_URL!, // gateway origin only; no /v1 or other path
    apiKey: process.env.LITELLM_API_KEY!, // application-scoped key
  }),
  maxResults: 5,
  maxSearchesPerTurn: 3,
  allowQuery: (query) => appAllowsPublicQuery(query),
});
```

The adapter makes one fixed `POST /mcp-rest/tools/call` request to
`server_id: searxng`, `name: web_search` with `response_format: json`.
It does **not** discover other tools, execute arbitrary MCP operations, or
create an agent. The generic `createWebSearchTool` remains responsible for
validating public query terms, per-response budgets, public HTTPS source URLs,
source deduplication, and cancellation. Each application owns its own
authorization and private-data search policy.

Enable web search explicitly in each application's tool set. Do not assume
that registering an MCP server in LiteLLM automatically injects search into
every ordinary model completion. Verify the deployed LiteLLM gateway and
scoped key can execute the search tool before removing any previous backend.

## Publishing

This workspace is private and never published independently. The root build compiles it into `dist/ai` and the root Release Please workflow publishes `@tomny-dev/uzi` with a single version. Keep its AI SDK peer and server-only boundary intact. Previously published standalone versions are not unpublished or rewritten.

For MCP clients, use the official `@ai-sdk/mcp` package in the consuming
application. Keep this shared package focused on the AI SDK agent harness,
provider-neutral search tools, and evidence validation; do not implement a
second MCP protocol client in Uzi.
