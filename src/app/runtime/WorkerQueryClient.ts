/**
 * WorkerQueryClient — promisified request/response over WorkerClient.
 *
 * Turns the worker's fire-and-forget message pairs into awaitable Promises,
 * correlated by queryId. No app or FSM coupling — pure transport-to-promise.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';
import type { WorkerTransportInterface } from './WorkerTransport.js';

const DEFAULT_TIMEOUT_MS = 15_000;

export class WorkerQueryClient {

  private readonly _makeQueryId: () => string;

  constructor(
    private readonly _client: WorkerTransportInterface,
    makeQueryId?: () => string
  ) {
    this._makeQueryId = makeQueryId ?? (() => { const result = crypto.randomUUID(); return result; });
  }

  private _request<TRes extends Protocol.WorkerToUiMsgType>(
    msg: Protocol.UiToWorkerMsgType,
    matches: (m: Protocol.WorkerToUiMsgType) => m is TRes,
    timeoutMs: number
  ): Promise<TRes> {
    return new Promise<TRes>((resolve, reject) => {
      let settled = false;
      // Placeholder so cleanup can close over it before its real value is assigned.
      let unsubscribe: () => void = () => { const result = undefined; return result; };

      const cleanup = (): void => {
        if (settled) {return;}
        settled = true;
        clearTimeout(timer);
        unsubscribe();
      };

      const handler = (m: Protocol.WorkerToUiMsgType): void => {
        const requestQueryId = 'queryId' in msg && typeof msg.queryId === 'string' ? msg.queryId : null;
        if (requestQueryId !== null && m.type === 'query:error' && m.queryId === requestQueryId) {
          cleanup();
          reject(new Error(`WorkerQueryClient: ${m.projection} query failed: ${m.message}`));
          return;
        }
        if (!matches(m)) {return;}
        cleanup();
        resolve(m);
      };

      // Set the timeout before registering the handler so that cleanup() always
      // has a valid (or undefined) timer reference, even when the transport
      // delivers the response synchronously inside send().
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`WorkerQueryClient: request timed out after ${timeoutMs} ms`));
      }, timeoutMs);

      // Register before send to avoid a race where the response arrives
      // before the handler is in place.
      unsubscribe = this._client.onMessage(handler);
      this._client.send(msg);
    });
  }

  query(
    args:
      | Omit<Protocol.DrilldownQueryMsgType, 'queryId' | 'type'>
      | Omit<Protocol.EvidenceQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.QueryResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.QueryMsgType = args.queryVariant === 'drilldown'
      ? {
        'drilldownConfig': args.drilldownConfig,
        'queryId': queryId,
        'queryVariant': 'drilldown',
        'scope': args.scope,
        'type': 'query'
      }
      : {
        'pocketId': args.pocketId,
        'queryId': queryId,
        'queryVariant': args.queryVariant,
        'type': 'query'
      };
    return this._request(
      msg,
      (m): m is Protocol.QueryResultMsgType =>
      {return m.type === 'query:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  semantic(
    args: Omit<Protocol.SemanticQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.SemanticResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.SemanticQueryMsgType = { ...args, 'queryId': queryId, 'type': 'semantic:query' };
    return this._request(
      msg,
      (m): m is Protocol.SemanticResultMsgType =>
      {return m.type === 'semantic:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  myrmIntent(
    args: Omit<Protocol.MyrmIntentQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.MyrmIntentResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.MyrmIntentQueryMsgType = { ...args, 'queryId': queryId, 'type': 'myrm:intent:query' };
    return this._request(
      msg,
      (m): m is Protocol.MyrmIntentResultMsgType =>
      {return m.type === 'myrm:intent:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  insight(
    args: Omit<Protocol.InsightQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.InsightResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.InsightQueryMsgType = { ...args, 'queryId': queryId, 'type': 'insight:query' };
    return this._request(
      msg,
      (m): m is Protocol.InsightResultMsgType =>
      {return m.type === 'insight:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  queryGraph(
    args: Omit<Protocol.QueryGraphQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.QueryGraphResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.QueryGraphQueryMsgType = { ...args, 'queryId': queryId, 'type': 'query-graph:query' };
    return this._request(
      msg,
      (m): m is Protocol.QueryGraphResultMsgType =>
      {return m.type === 'query-graph:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  /** Execute a Myrm-authored SPARQL SELECT query, guarded worker-side by ComposeSparqlHandler. */
  composeSparql(
    args: Omit<Protocol.ComposeSparqlQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.ComposeSparqlResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.ComposeSparqlQueryMsgType = { ...args, 'queryId': queryId, 'type': 'compose-sparql:query' };
    return this._request(
      msg,
      (m): m is Protocol.ComposeSparqlResultMsgType =>
      {return m.type === 'compose-sparql:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  insightList(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Protocol.InsightCatalogMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.InsightListMsgType = { 'queryId': queryId, 'type': 'insight:list' };
    return this._request(
      msg,
      (m): m is Protocol.InsightCatalogMsgType =>
      {return m.type === 'insight:catalog' && m.queryId === queryId;},
      timeoutMs
    );
  }

  lineage(
    args: Omit<Protocol.LineageQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.LineageResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.LineageQueryMsgType = { ...args, 'queryId': queryId, 'type': 'lineage:query' };
    return this._request(
      msg,
      (m): m is Protocol.LineageResultMsgType =>
      {return m.type === 'lineage:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  graph(
    args: Omit<Protocol.GraphQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.GraphResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.GraphQueryMsgType = { ...args, 'queryId': queryId, 'type': 'graph:query' };
    return this._request(
      msg,
      (m): m is Protocol.GraphResultMsgType =>
      {return m.type === 'graph:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  explainBadData(
    args: Omit<Protocol.ExplainBadDataQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.ExplainBadDataResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.ExplainBadDataQueryMsgType = { ...args, 'queryId': queryId, 'type': 'explain-bad-data:query' };
    return this._request(
      msg,
      (m): m is Protocol.ExplainBadDataResultMsgType =>
      {return m.type === 'explain-bad-data:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  /** Fetch individual records for the given pockets — the record-level LOD tier. */
  viewportRecords(
    args: Omit<Protocol.ViewportRecordsQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.ViewportRecordsResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.ViewportRecordsQueryMsgType = { ...args, 'queryId': queryId, 'type': 'records:viewport' };
    return this._request(
      msg,
      (m): m is Protocol.ViewportRecordsResultMsgType =>
      {return m.type === 'records:viewport:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  /** Fetch the current session's pocket-pair campaign-association arcs. */
  arcAssociations(
    args: Omit<Protocol.ArcAssociationsQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.ArcAssociationsResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.ArcAssociationsQueryMsgType = { ...args, 'queryId': queryId, 'type': 'arcs:associations' };
    return this._request(
      msg,
      (m): m is Protocol.ArcAssociationsResultMsgType =>
      {return m.type === 'arcs:associations:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  /** Fetch real-time windowed pocket density (count + centroid only, no tier/revenue) for an absolute [start,end] window. */
  windowedPockets(
    args: Omit<Protocol.WindowedPocketsQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.WindowedPocketsResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.WindowedPocketsQueryMsgType = { ...args, 'queryId': queryId, 'type': 'pockets:windowed' };
    return this._request(
      msg,
      (m): m is Protocol.WindowedPocketsResultMsgType =>
      {return m.type === 'pockets:windowed:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

  /** Fetch geohash cells at a caller-chosen precision, filtered to those whose centroid falls within a viewport bounding box. */
  geohashLod(
    args: Omit<Protocol.GeohashLodQueryMsgType, 'queryId' | 'type'>,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Protocol.GeohashLodResultMsgType> {
    const queryId = this._makeQueryId();
    const msg: Protocol.GeohashLodQueryMsgType = { ...args, 'queryId': queryId, 'type': 'pockets:geohash-lod' };
    return this._request(
      msg,
      (m): m is Protocol.GeohashLodResultMsgType =>
      {return m.type === 'pockets:geohash-lod:result' && m.queryId === queryId;},
      timeoutMs
    );
  }

}
