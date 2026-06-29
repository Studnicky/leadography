/**
 * WorkerQueryClient — promisified request/response over WorkerClient.
 *
 * Turns the worker's fire-and-forget message pairs into awaitable Promises,
 * correlated by queryId. No app or FSM coupling — pure transport-to-promise.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';
import type { WorkerClient } from './WorkerClient.js';

const DEFAULT_TIMEOUT_MS = 15_000;

export class WorkerQueryClient {

  private readonly _makeQueryId: () => string;

  constructor(
    private readonly _client: WorkerClient,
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
      // Placeholder so cleanup can close over it before the real value is assigned.
      let unsubscribe: () => void = () => { const result = undefined; return result; };

      const cleanup = (): void => {
        if (settled) {return;}
        settled = true;
        clearTimeout(timer);
        unsubscribe();
      };

      const handler = (m: Protocol.WorkerToUiMsgType): void => {
        if (!matches(m)) {return;}
        cleanup();
        resolve(m);
      };

      // Register before send to avoid a race where the response arrives
      // before the handler is in place.
      unsubscribe = this._client.onMessage(handler);
      this._client.send(msg);

      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`WorkerQueryClient: request timed out after ${timeoutMs} ms`));
      }, timeoutMs);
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
        'pocketId': args.pocketId,
        'queryId': queryId,
        'queryVariant': 'drilldown',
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

}
