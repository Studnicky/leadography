# Archivist Explainer — Wiring Assessment (T3.1)

## Summary

The-archivist's explainer LLM is properly wired. It follows a clean separation of
concerns: a single `LlmClientInterface` (`services.ts:69`) is the sole prose-generation
contract, one concrete class `BaseLlmClient` (`providers/BaseLlmClient.ts`) adapts any of
nine interchangeable backends through a uniform `LlmAdapterInterface`, and all
natural-language directives are centralized in `providers/prompts.ts`, composed of atomic,
reusable directive primitives. Structured decisions (tool-selection, candidate-ranking)
force JSON-schema output through the adapter's `outputSchema` channel; prose composition
uses unconstrained free-text at temperature 0.2. LLM calls happen inside FSM node
`executeOne()` methods — never outside the DAG — with per-node deadlines managed by their
own `AbortController`. An `explainTool(name, context)` method on `LlmClientInterface`
(`services.ts`, `BaseLlmClient.ts:272–274`) already shows the explainer pattern in
miniature: the node calls `this.services.llm.explainTool(name, context)` and receives
free-text prose, with zero FSM plumbing beyond a standard `ScalarNode`. Leadography has
the adapter-injection seam (`DagServices.Interface.llm`, `DagServices.ts:232`) and
forced-schema machinery (`ClassifyNode`, `Decode`, the six output schemas) already in
place, but no prose-generation method on `LlmServiceInterface` — adding one is the gap
T3.2 must close.

## Wiring Pattern

### Client construction and injection

`ProviderInstantiator.instantiate(id, inputs)` (`providers/index.ts:476–528`) constructs
`new BaseLlmClient(adapter, clientOptions)` where `adapter` is one of nine concrete
`LlmAdapterInterface` backends (Gemini Nano, Gemini API, WebLLM, Groq, Cerebras, Mistral,
OpenRouter, Anthropic, Ollama). The system prompt `prompts.systemPrompt()`
(`providers/prompts.ts:258`) is passed to the adapter constructor once
(`providers/index.ts:498–523`), so the adapter prepends it as a real leading system turn
on every backend. The resulting `LlmClientInterface` is placed as the `.llm` field in
`ArchivistServices` (`services.ts:248`). Nodes receive the whole services bag in their
constructor (`nodes/composeResponse.ts:171–173`): `this.services = services`, then call
`this.services.llm.compose(...)` inside `executeOne`.

### Model and provider

Multi-backend, runtime-selected. `BackendMatrix.detect(inputs)`
(`providers/index.ts:235–424`) probes all nine backends, resolves a live model via
`adapter.selectChatModel()`, and stores it in `BackendAvailability.resolvedModel`.
`BackendMatrix.pickBest` ranks by a static priority list (Nano → WebLLM → Groq → Cerebras
→ Gemini API → Anthropic → Mistral → OpenRouter → Ollama). There is no fixed provider
identity; the adapter surface is the only stable contract.

### Prompt assembly

All natural-language is in `providers/prompts.ts`:
- `directives` (`prompts.ts:27–182`) — a `const` map of named, positive-imperative strings
  ("attractors"). Each directive is one terse instruction; they are never assembled
  outside this file.
- `SYSTEM` (`prompts.ts:187–200`) — twelve directives joined into the shared standing
  frame passed to adapters.
- `prompts.*()` builder functions (`prompts.ts:248–689`) — one per call type
  (classifyIntent, extractTerms, decideTools, rankCandidates, compose, composeAuthor,
  composeReviews, describeBook, composeSimilar, validate, explainTool, …). Each builder
  prepends a language preamble via `PromptFormat.withLanguagePreamble(language, body)`,
  then joins directive references and slot interpolations in a deterministic order. No
  builder contains a hard-coded English sentence; every instructional line is a named
  directive key.
- `schemas.*` (`prompts.ts:211–243`) — index-pointer JSON schemas (the LLM emits
  `{tools:[n,…]}` or `{order:[n,…]}`), not per-field schemas, to minimise token cost on
  constrained-output backends.

### Structured vs. free output

Mixed strategy:
- **Forced JSON schema**: `decideTools` and `rankCandidates` pass
  `outputSchema: { variant: 'schema', schema, id }` on the `ChatRequestBuilder`
  (`BaseLlmClient.ts:104–110`, `139–144`). The adapter maps this to its native constraint
  channel (Gemini `responseConstraint`, native function declarations, etc.).
- **Free-text**: `classifyIntent`, `extractTerms`, all compose variants, `validate`,
  `explainTool`, and the greeting helpers call the private `#text(prompt, signal)` helper
  (`BaseLlmClient.ts:276–283`) with temperature 0.2 and maxTokens 512, returning raw
  string content. Parsing is post-hoc.
- `explainTool` (`BaseLlmClient.ts:272–274`) is fully free-text: three directive lines, no
  schema, returns a trimmed string.

### Streaming

No streaming in the main DAG or the explainer path. `streaming/ArchivistStreamingDAGs.ts`
contains two demo DAGs unrelated to the explainer. `explainTool` is a single `#text()`
round-trip returning a resolved `Promise<string>`.

### FSM and worker placement

In-process, not in a `WorkerThreadContainer`. The DAG comment (`dag.ts:77–93`) explains
why: LLM-cascade DAGs carrying network clients and rich provider objects run in-process
and rely on async concurrency rather than OS-level thread isolation. Each LLM node
receives `ArchivistServices` via constructor injection and runs inside
`ScalarNode.executeOne()`. Retry loops are DAG edges (composeResponse routes `retry` back
to itself, bounded by `state.retriesFor('compose') < MAX_COMPOSE_ATTEMPTS`) — the FSM is
the retry mechanism. Per-node deadlines use an owned `AbortController` with
`AbortSignal.any([context.signal, controller.signal])` (`nodes/composeResponse.ts:199–201`).

### Context fed to the LLM

For compose nodes: numbered candidate rows rendered by `PromptFormat.formatCandidateRow`;
prior conversation turns as an attributed speaker block; `recalledSummary` (memory hint);
`priorContext` (persistent-memory candidate texts); `repairHint` (accumulated failure
cause for compose-retry correction). For `explainTool`: just `name: string` and
`context: string`.

## What to Lift

- **`LlmClientInterface` as a prose-generation contract separate from decode utilities.**
  Leadography's `DagServices.LlmServiceInterface` (`DagServices.ts:139–166`) covers only
  `decodeNumbered`, `decodeToolCall`, `routeDeterministic`. Add a generative method —
  at minimum `explainResult(context, signal?): Promise<…>` — mirroring `explainTool`.
- **Adapter injection through the services bag.** `DagServices.Interface.llm`
  (`DagServices.ts:232`) is the existing injection point; the new generative method slots
  onto the concrete object bound there — no DAG-wiring change required.
- **A `prompts.ts`-style directive module as single source of truth.** Leadography's
  prompts are currently inline (`ModelDetectClassifyNode.composePrompt`,
  `DagServices.ts:56–65`). A `src/llm/explainerPrompts.ts` following the
  `directives + builder` pattern keeps instructional text in one place and prevents drift.
- **Mixed schema strategy.** Force a top-level schema with `headline` (string) and
  `findings` (string[]) to keep output parseable while allowing prose inside string
  values — matching the archivist's forced-decision / free-prose split.
- **FSM node placement with an owned `AbortController` and retry via DAG edges.**
  Leadography nodes already extend Dagonizer's `ScalarNode`/`DecisionNode`; copy the
  `AbortSignal.any([...])` + `retry`/`salvage` routing pattern into the explainer node.
- **`SchemaIntrospect` as a prompt-context provider.** `SchemaIntrospect.fields({ schema })`
  and `SchemaIntrospect.examples({ schema })` read `description`/`examples` from any
  schema. An explainer node can extract `GeoSegmentMetrics.Schema` (or the new analysis
  schemas) field descriptions and embed them in the prompt, closing the schema-to-prose
  drift loop with no extra code.

## What to Do Differently

- **No multi-backend provider matrix.** `BackendMatrix`/`ProviderInstantiator`/`ApiKeyStore`
  exist because the demo supports nine providers. Leadography targets a single configured
  adapter; bind it directly at the composition root.
- **No streaming in the explainer.** Post a single `explain:result` worker message after
  the run completes; no token-by-token channel is warranted.
- **No in-character persona.** Use analyst-voice directives ("Summarise the findings in
  plain language", "Cite only metric values present in the supplied payload", "Do not
  introduce claims not present in the supplied metrics") rather than a librarian persona.
- **No validate/retry prose-quality loop.** The explainer narrates structured metrics with
  all values supplied inline; a single forced-schema call is sufficient. Let the adapter's
  `outputSchema` constraint enforce shape rather than a second LLM round-trip.
- **No conversation history.** The explainer is stateless per ingest run; no conversation
  state needs threading.

## Recommended Next Step (T3.2)

**`ExplainResultNode` — one LLM node wired after `score-record` in the ingest DAG.** Scope:
1 schema, 1 prompt module, 1 node, 1 service method, 1 worker message type.

- **Output schema `src/llm/schemas/ExplainResult.ts`** — forced-schema object:
  `headline: string` (one-sentence summary), `findings: string[]` (3–5 grounded
  sentences), `recommendation: string | null` (one concrete next step, or null when data
  is insufficient). `additionalProperties: false`, all `required`, schema-level `examples`
  (two complete objects) so `SchemaIntrospect.examples()` can inject shape anchors.
  `$id: 'urn:leadography:llm:explain-result'`.
- **Prompt module `src/llm/explainerPrompts.ts`** — `analyzerDirectives` constant
  (`persona`, `groundInMetrics`, `noInvention`, `plainEnglish`, `metricsContextLabel`)
  plus `prompts.explainResult(context)` builder: language preamble + directives +
  serialized metric payload + `SchemaIntrospect`-derived field descriptions.
  `ExplainContext = { geoMetrics: GeoSegmentMetrics.Type, topInsights: Record<string, unknown>[], schemaDescriptions: SchemaIntrospect.FieldDescriptorType[] }`.
- **Service method** — add `explainResult(context, signal?): Promise<ExplainResult.Type>`
  to `DagServices.LlmServiceInterface` (`DagServices.ts:139`); concrete impl calls
  `adapter.chat(...)` with the forced `outputSchema` and decodes via
  `Decode.fromToolCall(ExplainResult.Schema, raw)`.
- **FSM node `src/nodes/explain/ExplainResultNode.ts`** — `extends ScalarNode`, owns a
  45-second `AbortController` deadline, routes `explained` / `retry` (budget 2) /
  `salvage` (deterministic null fallback so the UI shows no narration rather than bad
  prose).
- **DAG placement** — chain `score-record → explain-result → end` in `IngestDag.build`;
  read `state.geoMetrics`, post `{ type: 'explain:result', payload }` to the worker channel.
- **Schema sync** — build the `schemaDescriptions` slot via
  `SchemaIntrospect.fields({ schema: GeoSegmentMetrics.Schema })` so changing a schema
  `description` automatically reflects in the prompt on the next run.
