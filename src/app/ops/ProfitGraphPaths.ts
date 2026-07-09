/**
 * ProfitGraphPaths — deterministic graph evidence strings for pocket actions.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

function addDimension(parts: string[], key: string, value: string | null | undefined): void {
  if (value === null || value === undefined || value.length === 0) { return; }
  parts.push(`${key}=${value}`);
}

function inputDimension(inputs: Record<string, unknown>, key: string): string | null {
  const value = inputs[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function primaryPartsFromPocket(pocket: Protocol.GeoSegmentMetricsType): string[] {
  const parts: string[] = [];
  addDimension(parts, 'source', pocket.source);
  addDimension(parts, 'country', pocket.country);
  addDimension(parts, 'device', pocket.device);
  addDimension(parts, 'daypart', pocket.daypart);
  addDimension(parts, 'page', pocket.page);
  addDimension(parts, 'offer', pocket.offer);
  for (const campaignId of pocket.campaignIds.slice(0, 8)) {
    addDimension(parts, 'campaign', campaignId);
  }
  return parts;
}

function primaryPartsFromEvidence(evidence: Protocol.EvidencePayloadType): string[] {
  const parts: string[] = [];
  addDimension(parts, 'source', inputDimension(evidence.inputs, 'platform'));
  addDimension(parts, 'device', inputDimension(evidence.inputs, 'device'));
  addDimension(parts, 'daypart', inputDimension(evidence.inputs, 'daypart'));
  addDimension(parts, 'offer', inputDimension(evidence.inputs, 'offerId'));
  for (const campaignId of evidence.campaignIds.slice(0, 8)) {
    addDimension(parts, 'campaign', campaignId);
  }
  return parts;
}

function discoveryPaths(discovery: Protocol.ProfitDiscoveryType | null | undefined): string[] {
  if (discovery === null || discovery === undefined) { return []; }
  return [
    ...discovery.contaminationRadius,
    ...discovery.poisonLookalikes,
    ...discovery.scaleLookalikes
  ].map((peer) => { const result = `${peer.pocketId}:${peer.graphPath}`;
    return result; });
}

function unique(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const path of paths) {
    if (seen.has(path)) { continue; }
    seen.add(path);
    result.push(path);
  }
  return result;
}

function primaryPath(pocketId: string, parts: readonly string[]): string {
  const body = parts.length === 0 ? 'evidence-row' : parts.slice(0, 10).join(' -> ');
  return `pocket:${pocketId} -> ${body} -> recommendation`;
}

export class ProfitGraphPaths {
  static primary(pocket: Protocol.GeoSegmentMetricsType): string {
    const result = primaryPath(pocket.pocketId, primaryPartsFromPocket(pocket));
    return result;
  }

  static forPocket(pocket: Protocol.GeoSegmentMetricsType): readonly string[] {
    const result = unique([
      ProfitGraphPaths.primary(pocket),
      ...discoveryPaths(pocket.profitDiscovery)
    ]);
    return result;
  }

  static forEvidence(evidence: Protocol.EvidencePayloadType): readonly string[] {
    const result = unique([
      primaryPath(evidence.pocketId, primaryPartsFromEvidence(evidence)),
      ...discoveryPaths(evidence.profitDiscovery)
    ]);
    return result;
  }

  static serialize(pocket: Protocol.GeoSegmentMetricsType): string {
    const result = ProfitGraphPaths.forPocket(pocket).join('|');
    return result;
  }
}
