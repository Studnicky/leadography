/**
 * WorkerEffectType — the FSM's side-effect descriptors. Effects are pure
 * data; `WorkerRuntime`'s interpreter handlers perform the actual I/O.
 *
 * `postToUi` plus every Migration Batch 1-7 variant are fully real (see
 * `WorkerRuntime._makeHandlers`). All of them besides `postToUi` are
 * *bridge* effects: worker.ts's `myrmGraph`/`activeLlmConfig`/campaign+graph
 * state/`SetCap.handle` and friends are still module-level singletons read
 * by many message types this migration hasn't reached yet, so their
 * handlers delegate to worker.ts-injected callables rather than modeling
 * that shared state as `WorkerStateType` fields — forking a second copy
 * would desync from every still-unmigrated reader/writer. Each bridge
 * effect carries the original message and calls straight into the still-real,
 * unmodified handler class (`TripsQuery.handle`, `SemanticQuery.handle`,
 * `Retune.handle`, `SetConfig.handle`, `Upload.handle`, etc. — several also
 * still wrapped in the same `QueryErrorGuard.run` the old if-chain used, and
 * `timelineQuery` still sets `lastTimelineQuery` before running, matching
 * the old if-branch's exact side effect) — the reducer only decides *that*
 * the effect runs, not *how*.
 *
 * IMPORTANT — every bridge effect handler in `WorkerRuntime._makeHandlers`
 * catches and swallows its own errors (never lets one propagate back into
 * `EffectInterpreter`). Discovered while migrating `upload`:
 * `@studnicky/fsm`'s `EffectInterpreter#drain` sets `#draining = true` at
 * the top of an un-try/caught `while` loop and only resets it to `false`
 * after the loop completes normally — if any awaited effect handler throws,
 * that reset is never reached and `#draining` stays `true` forever, so
 * every *subsequent* `send()` (for *any* message type, not just the one
 * that threw) just pushes to the mailbox and returns without draining it —
 * dispatch is silently, permanently dead for the rest of the worker's
 * lifetime. Centralizing dispatch through one shared interpreter introduced
 * this failure mode; the old if-chain never had it (each branch was an
 * independent fire-and-forget call, so one throwing never affected the
 * next). `upload`'s old if-branch already had an explicit `.catch()` for
 * exactly this reason (posts a real `ingest:error`); `runUpload`'s bridge
 * closure reproduces that. Every other bridge handler now gets the same
 * catch-and-log protection uniformly, closing the same hole for the 28
 * message types migrated in Batches 1-6, which had none.
 *
 * `remap` has no effect variant at all — `Remap.handle` (the old if-branch's
 * handler) was already a genuine terminal no-op (no state read/write, no
 * I/O; a full re-ingest requires the original `File`, which the worker
 * doesn't retain), so its reducer reproduces that exact behavior directly
 * (`{ 'effects': [], 'state': state }`) rather than bridging to a class that
 * would have done nothing anyway — see `WorkerMachine.ts`.
 *
 * The remaining three variants are typed stubs for I/O categories observed
 * in worker.ts's not-yet-migrated handler classes — graph store writes (e.g.
 * `TieredGraphStore.replaceHotWithSnapshotQuads`, `scheduleLiveGraphStoreSync`),
 * vector store writes (e.g. `VectorStoreInterface.upsert`,
 * `scheduleLiveSemanticSync`), and durable persistence writes (e.g.
 * `WorkerPersistence`/`scheduleCurrentWorkerPersistence`). Nothing dispatches
 * these yet — later migration waves add a payload shape and a real handler as
 * each message type that needs them is ported off the live if-chain.
 *
 * @module
 */

import type { Protocol } from '../../app/worker/protocol.js';
import type { LlmWorkerConfigType } from '../../llm/providers/ProviderId.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';

export type WorkerEffectType =
  | { 'message': Protocol.WorkerToUiMsgType; 'variant': 'postToUi'; }
  | { 'turn': MyrmTurnType; 'variant': 'myrmSaveTurn'; }
  | { 'variant': 'myrmLoadContext'; }
  | { 'variant': 'myrmClearContext'; }
  | { 'config': LlmWorkerConfigType; 'variant': 'setLlmConfig'; }
  | { 'message': Protocol.SetCapMsgType; 'variant': 'setCap'; }
  | { 'message': Protocol.TripsQueryMsgType; 'variant': 'tripsQuery'; }
  | { 'message': Protocol.ExperimentQueryMsgType; 'variant': 'experimentQuery'; }
  | { 'message': Protocol.InsightQueryMsgType; 'variant': 'insightQuery'; }
  | { 'message': Protocol.LineageQueryMsgType; 'variant': 'lineageQuery'; }
  | { 'message': Protocol.ArcAssociationsQueryMsgType; 'variant': 'arcAssociationsQuery'; }
  | { 'message': Protocol.SemanticQueryMsgType; 'variant': 'semanticQuery'; }
  | { 'message': Protocol.MyrmIntentQueryMsgType; 'variant': 'myrmIntentQuery'; }
  | { 'message': Protocol.QueryGraphQueryMsgType; 'variant': 'queryGraphQuery'; }
  | { 'message': Protocol.ComposeSparqlQueryMsgType; 'variant': 'composeSparqlQuery'; }
  | { 'message': Protocol.TimelineQueryMsgType; 'variant': 'timelineQuery'; }
  | { 'message': Protocol.WindowedPocketsQueryMsgType; 'variant': 'windowedPocketsQuery'; }
  | { 'message': Protocol.GeohashLodQueryMsgType; 'variant': 'geohashLodQuery'; }
  | { 'message': Protocol.GraphQueryMsgType; 'variant': 'graphQuery'; }
  | { 'message': Protocol.ExplainBadDataQueryMsgType; 'variant': 'explainBadDataQuery'; }
  | { 'message': Protocol.ViewportRecordsQueryMsgType; 'variant': 'viewportRecordsQuery'; }
  | { 'message': Protocol.RetuneMsgType; 'variant': 'retune'; }
  | { 'message': Protocol.SetConfigMsgType; 'variant': 'setConfig'; }
  | { 'message': Protocol.ClearMsgType; 'variant': 'clear'; }
  | { 'message': Protocol.ConfirmSourceMsgType; 'variant': 'confirmSource'; }
  | { 'message': Protocol.ConfirmMappingMsgType; 'variant': 'confirmMapping'; }
  | { 'message': Protocol.RejectMappingMsgType; 'variant': 'rejectMapping'; }
  /**
   * `Query.handle` — the drilldown/evidence projection handler (also the
   * home of shared utilities several already-migrated bridges call directly:
   * `graphRecordFilter`, `captureScopedFreshnessForScope`,
   * `isScopedFreshnessCurrent`, `invalidateCaches`, `replayIfCurrent` — none
   * of those are touched by this migration, only the `'query'` message
   * type's dispatch). The injected `runQuery` closure reproduces the old
   * if-branch's `projection` computation (`'drilldown'` vs `'evidence'` from
   * `message.queryVariant`), the conditional `lastDrilldownQuery = message`
   * assignment, and the `QueryErrorGuard.run(..., projection, ...)` wrap —
   * in that exact order.
   */
  | { 'message': Protocol.QueryMsgType; 'variant': 'query'; }
  /**
   * `Upload.handle` — 882 lines across it and `IngestAndPost#runLoad`/
   * `#runFinalize`, the biggest handler migrated. `runUpload`'s injected
   * closure reproduces the old if-branch's `.catch()` exactly: on a thrown
   * error, logs it and posts a real `ingest:error` (stage `'load'`) instead
   * of leaving the UI's upload progress stuck with no explanation.
   */
  | { 'message': Protocol.UploadMsgType; 'variant': 'upload'; }
  | { 'variant': 'graphStoreSync'; }
  | { 'variant': 'vectorStoreSync'; }
  | { 'variant': 'persistSnapshot'; };
