/**
 * EvidenceView — renders the evidence load state from machine state.
 *
 * Displays the top-level verdict (tier / score / sample / threshold) plus
 * a per-signal breakdown from `inputs` so the operator can see exactly why a
 * pocket was flagged. Dimension keys (platform, offer, device, day-part) are
 * rendered as context; metric keys are grouped below as signal values.
 *
 * @module
 */

import React from 'react';

import type { Protocol } from '../worker/protocol.js';

import { Pluralize } from '../lib/Pluralize.js';
import { ProfitGraphPaths } from '../ops/ProfitGraphPaths.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { ExperimentDeepLink } from './ExperimentDeepLink.js';

// ── Label + format tables ────────────────────────────────────────────────────

type MetricFormat = 'count' | 'currency' | 'percent';

const DIMENSION_LABELS: ReadonlyMap<string, string> = new Map([
  ['daypart', 'Day Part'],
  ['device', 'Device'],
  ['offerId', 'Offer'],
  ['platform', 'Platform']
]);

type MetricDescriptor = {
  readonly 'format': MetricFormat;
  readonly 'label': string;
};

const METRIC_DESCRIPTORS: ReadonlyMap<string, MetricDescriptor> = new Map([
  ['approvedLeadRate',  { 'format': 'percent',  'label': 'Approved Lead Rate' }],
  ['clickCount',        { 'format': 'count',    'label': 'Clicks' }],
  ['cpl',               { 'format': 'currency', 'label': 'Cost Per Lead' }],
  ['duplicateCount',    { 'format': 'count',    'label': 'Duplicates' }],
  ['leadCount',         { 'format': 'count',    'label': 'Leads' }],
  ['margin',            { 'format': 'percent',  'label': 'Margin' }],
  ['postbackCount',     { 'format': 'count',    'label': 'Postbacks' }],
  ['rejectedCount',     { 'format': 'count',    'label': 'Rejected' }],
  ['reportedConversions', { 'format': 'count',  'label': 'Reported Conversions' }],
  ['revenuePerLead',    { 'format': 'currency', 'label': 'Revenue Per Lead' }],
  ['spend',             { 'format': 'currency', 'label': 'Spend' }],
  ['truthGapRate',      { 'format': 'percent',  'label': 'Truth Gap' }]
]);

const KNOWN_KEYS: ReadonlySet<string> = new Set([
  ...DIMENSION_LABELS.keys(),
  ...METRIC_DESCRIPTORS.keys()
]);

// ── Value formatters ─────────────────────────────────────────────────────────

class Metric {
  static format(value: unknown, format: MetricFormat): string {
    if (typeof value !== 'number' || !isFinite(value)) { return '—'; }
    if (format === 'count') { return value.toLocaleString(); }
    if (format === 'currency') { return `$${value.toFixed(2)}`; }
    // percent
    return `${(value * 100).toFixed(1)}%`;
  }
}

function formatMoney(value: number | null): string {
  if (value === null) { return '—'; }
  const result = value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
    'style': 'currency'
  });
  return result;
}

// ── Threshold sentence ───────────────────────────────────────────────────────

/**
 * The tier whose floor bounds `tier`, per `scoreBandTier`'s banding: scale is
 * measured against its own floor, watchlist against its own floor, and both
 * uncertain and poison are measured against the poison floor (uncertain sits
 * at/above it, poison sits below it).
 */
const TIER_FLOOR_OWNER: ReadonlyMap<Protocol.LeadTierType, Protocol.LeadTierType> = new Map([
  ['poison', 'poison'],
  ['scale', 'scale'],
  ['uncertain', 'poison'],
  ['watchlist', 'watchlist']
]);

/** Builds the "Score X% — {direction} the {floor} floor of Y%" evidence sentence. */
class ThresholdSentence {
  /** 'below' for poison (score fell short of its floor); otherwise 'at or above'. */
  static direction(tier: Protocol.LeadTierType): string {
    return tier === 'poison' ? 'below' : 'at or above';
  }

  /** The tier whose floor is the relevant boundary for `tier`. */
  static floorOwner(tier: Protocol.LeadTierType): Protocol.LeadTierType {
    return TIER_FLOOR_OWNER.get(tier) ?? tier;
  }
}

// ── Sub-components ───────────────────────────────────────────────────────────

interface InputsBreakdownInterface {
  readonly 'inputs': Record<string, unknown>;
}

function InputsBreakdown({ inputs }: InputsBreakdownInterface): React.JSX.Element | null {
  const keys = Object.keys(inputs);
  if (keys.length === 0) { return null; }

  // Dimension context rows (string values)
  const dimensionRows = [...DIMENSION_LABELS.entries()].flatMap(([key, label]) => {
    if (!(key in inputs)) { return []; }
    const val = inputs[key];
    if (val === null || val === undefined || val === '') { return []; }
    return [
      <React.Fragment key={key}>
        <dt className='type-label'><TermHint term={key}>{label}</TermHint></dt>
        <dd className='type-value'>{String(val)}</dd>
      </React.Fragment>
    ];
  });

  // Known metric rows
  const metricRows = [...METRIC_DESCRIPTORS.entries()].flatMap(([key, desc]) => {
    if (!(key in inputs)) { return []; }
    const formatted = Metric.format(inputs[key], desc.format);
    return [
      <React.Fragment key={key}>
        <dt className='type-label'><TermHint term={key}>{desc.label}</TermHint></dt>
        <dd className='type-value'>{formatted}</dd>
      </React.Fragment>
    ];
  });

  // Unknown keys — render generically so future additions are visible
  const unknownRows = keys
    .filter(k => {return !KNOWN_KEYS.has(k);})
    .flatMap(k => {
      const val = inputs[k];
      if (val === null || val === undefined) { return []; }
      const display = typeof val === 'object' ? JSON.stringify(val) : String(val);
      return [
        <React.Fragment key={k}>
          <dt className='type-label'><TermHint term={k}>{Humanize.label(k)}</TermHint></dt>
          <dd className='type-value'>{display}</dd>
        </React.Fragment>
      ];
    });

  const hasDimensions = dimensionRows.length > 0;
  const hasMetrics = metricRows.length > 0 || unknownRows.length > 0;

  if (!hasDimensions && !hasMetrics) { return null; }

  return (
    <>
      {hasDimensions && (
        <section aria-label="Pocket context">
          <h5 className='type-section'>Context</h5>
          <dl>{dimensionRows}</dl>
        </section>
      )}
      {hasMetrics && (
        <section aria-label="Signal breakdown">
          <h5 className='type-section'>Signals</h5>
          <dl>{metricRows}{unknownRows}</dl>
        </section>
      )}
    </>
  );
}

type TruthDeltaViewPropsType = {
  readonly 'sampleIris': readonly string[];
  readonly 'sourceRows': readonly Protocol.SourceRowEvidenceType[];
  readonly 'truthDelta': Protocol.EvidenceTruthDeltaType;
};

function TruthDeltaView({ sampleIris, sourceRows, truthDelta }: TruthDeltaViewPropsType): React.JSX.Element {
  const chainRows = [
    ['Platform reported', truthDelta.platformReportedConversions],
    ['Clicks joined', truthDelta.clicks],
    ['Leads joined', truthDelta.leads],
    ['Postbacks joined', truthDelta.postbacks],
    ['Approved postbacks', truthDelta.approvedPostbacks],
    ['Rejected postbacks', truthDelta.rejectedPostbacks],
    ['CRM valid contacts', truthDelta.crmValidContacts],
    ['CRM duplicates', truthDelta.crmDuplicates],
    ['Unsubscribes', truthDelta.unsubscribes],
    ['Complaints', truthDelta.complaints]
  ] as const;
  const displayedIris = sampleIris.slice(0, 6);
  const displayedSourceRows = sourceRows.slice(0, 6);

  return (
    <section aria-label="Postback truth delta" className="mt-2">
      <h5 className='type-section'><TermHint term="truthgap">Postback Truth Delta</TermHint></h5>
      <dl>
        <dt className='type-label'>Truth gap</dt>
        <dd className='type-value'>
          {truthDelta.truthGap.toLocaleString()} unmatched
          {' '}({(truthDelta.truthGapRate * 100).toFixed(0)}%)
        </dd>
        <dt className='type-label'>Spend / Revenue / Payout</dt>
        <dd className='type-value'>
          {formatMoney(truthDelta.spend)} / {formatMoney(truthDelta.netRevenue)} / {formatMoney(truthDelta.payout)}
        </dd>
        <dt className='type-label'>Margin</dt>
        <dd className='type-value'>{formatMoney(truthDelta.margin)}</dd>
      </dl>
      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5">
        {chainRows.map(([label, value]) => {
          return (
            <React.Fragment key={label}>
              <span className='type-label'>{label}</span>
              <span className='type-value text-right'>{value.toLocaleString()}</span>
            </React.Fragment>
          );
        })}
      </div>
      {displayedIris.length > 0 && (
        <div className="mt-1">
          <span className='type-label'>Evidence IRIs</span>
          <ul className="mt-0.5 flex flex-col gap-0.5">
            {displayedIris.map((iri) => {
              return (
                <li key={iri} className="type-hint">
                  <HelpTooltip content={iri}>
                    <span aria-label={iri} className='block truncate'>{iri}</span>
                  </HelpTooltip>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {displayedSourceRows.length > 0 && (
        <div className="mt-1">
          <span className='type-label'>Source rows</span>
          <ul className="mt-0.5 flex flex-col gap-0.5">
            {displayedSourceRows.map((row) => {
              const label = `${row.sourceFileId}:${row.sourceRowNumber.toString()}`;
              return (
                <li key={label} className="type-hint">
                  <HelpTooltip content={label}>
                    <span aria-label={label} className='block truncate'>{label}</span>
                  </HelpTooltip>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

type ProfitEvidenceViewPropsType = {
  readonly 'campaignIds': readonly string[];
  readonly 'graphPaths': readonly string[];
  readonly 'profitAction': Protocol.ProfitActionType | null;
  readonly 'profitDiscovery': Protocol.ProfitDiscoveryType | null;
  readonly 'profitMetrics': Protocol.ProfitMetricsType | null;
};

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) { return '—'; }
  return `${(value * 100).toFixed(0)}%`;
}

function discoveryRows(discovery: Protocol.ProfitDiscoveryType | null): readonly Protocol.ProfitDiscoveryPeerType[] {
  if (discovery === null) { return []; }
  const result = [
    ...discovery.contaminationRadius,
    ...discovery.scaleLookalikes,
    ...discovery.poisonLookalikes
  ];
  return result;
}

function ProfitEvidenceView({ campaignIds, graphPaths, profitAction, profitDiscovery, profitMetrics }: ProfitEvidenceViewPropsType): React.JSX.Element | null {
  if (campaignIds.length === 0 && graphPaths.length === 0 && profitAction === null && profitDiscovery === null && profitMetrics === null) { return null; }
  const peers = discoveryRows(profitDiscovery).slice(0, 6);
  return (
    <section aria-label="Profit evidence" className="mt-2">
      <h5 className='type-section'><TermHint term="profitaction">Profit Evidence</TermHint></h5>
      <dl>
        {profitAction !== null && (
          <>
            <dt className='type-label'>Action</dt>
            <dd className='type-value'>{Humanize.label(profitAction.action)} · {formatMoney(profitAction.expectedImpact)} · {(profitAction.confidence * 100).toFixed(0)}%</dd>
          </>
        )}
        {profitMetrics !== null && (
          <>
            <dt className='type-label'>Quality drag</dt>
            <dd className='type-value'>
              Reject {formatPercent(profitMetrics.rejectionRate)}
              {' · '}Duplicate {formatPercent(profitMetrics.duplicateRate)}
              {' · '}Suppression {formatPercent(profitMetrics.suppressionRate)}
            </dd>
          </>
        )}
        {campaignIds.length > 0 && (
          <>
            <dt className='type-label'>Campaigns</dt>
            <dd className='type-value'>
              <HelpTooltip content={campaignIds.join(', ')}>
                <span aria-label={campaignIds.join(', ')} className='block truncate'>{campaignIds.slice(0, 6).join(', ')}</span>
              </HelpTooltip>
            </dd>
          </>
        )}
      </dl>
      {graphPaths.length > 0 && (
        <div className="mt-1">
          <span className='type-label'>Graph paths</span>
          <ul className="mt-0.5 flex flex-col gap-0.5">
            {graphPaths.slice(0, 7).map((path) => {
              const peer = peers.find((candidate) => { const result = path.startsWith(`${candidate.pocketId}:`);
                return result; });
              const title = peer === undefined ? path : `${peer.reason} ${peer.sharedDimensions.join(', ')}`;
              return (
                <li key={path} className="type-hint">
                  <HelpTooltip content={title}>
                    <span aria-label={title} className='block truncate'>{path}</span>
                  </HelpTooltip>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

// ── Public component ─────────────────────────────────────────────────────────

export function EvidenceView(): React.JSX.Element {
  const { drilldownConfig, 'evidence': ev, groupBy, narrative } = useAppSelector(
    (s) => {return { 'drilldownConfig': s.drilldownConfig, 'evidence': s.evidence, 'groupBy': s.groupBy, 'narrative': s.narrative };},
    shallowEqual
  );
  const dispatch = useDispatch();

  if (ev.status === 'idle') { return <></>; }

  return (
    <section aria-label="Evidence">
      <h4 className='type-section'>Evidence</h4>
      {ev.status === 'loading' && <Spinner />}
      {ev.status === 'error' && <p className='text-[var(--severity-critical)]'>Evidence failed: {ev.message}</p>}
      {ev.status === 'loaded' && (
        <>
          <dl>
            <dt className='type-label'><TermHint term='tier'>Tier</TermHint></dt>
            <dd>
              <TermHint term={ev.evidence.tier}>
                {TierVocab.get(ev.evidence.tier).label}
              </TermHint>
              {' — '}{TierVocab.get(ev.evidence.tier).action}
            </dd>
            <dt className='type-label'>Score vs floor</dt>
            <dd>
              Score {(ev.evidence.confidence * 100).toFixed(0)}%
              {' — '}{ThresholdSentence.direction(ev.evidence.tier)} the{' '}
              <TermHint term={ThresholdSentence.floorOwner(ev.evidence.tier)}>
                {TierVocab.get(ThresholdSentence.floorOwner(ev.evidence.tier)).label}
              </TermHint>
              {' '}floor of {(Number(ev.evidence.thresholdCrossed) * 100).toFixed(0)}%
            </dd>
            <dt className='type-label'>Sample</dt>
            <dd className='type-value'>{ev.evidence.sampleSize.toLocaleString()} {Pluralize.word(ev.evidence.sampleSize, 'record')}</dd>
            {ev.evidence.duplicateCount > 0 && (
              <>
                <dt className='type-label'>Duplicates</dt>
                <dd className='type-value'>
                  {ev.evidence.duplicateCount.toLocaleString()} possible duplicate{ev.evidence.duplicateCount === 1 ? '' : 's'}
                </dd>
              </>
            )}
          </dl>
          <ProfitEvidenceView
            campaignIds={ev.evidence.campaignIds}
            graphPaths={ProfitGraphPaths.forEvidence(ev.evidence)}
            profitAction={ev.evidence.profitAction}
            profitDiscovery={ev.evidence.profitDiscovery}
            profitMetrics={ev.evidence.profitMetrics}
          />
          <TruthDeltaView sampleIris={ev.evidence.sampleIris} sourceRows={ev.evidence.sourceRows} truthDelta={ev.evidence.truthDelta} />
          <div className='flex gap-2 my-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => { ExperimentDeepLink.open(dispatch, 'holdout', drilldownConfig, groupBy, ev.evidence.pocketId); }}
            >
              Refresh <TermHint term="holdout">holdout</TermHint> enrichment
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => { ExperimentDeepLink.open(dispatch, 'landing', drilldownConfig, groupBy, ev.evidence.pocketId); }}
            >
              Compare landing pages
            </Button>
          </div>
          <InputsBreakdown inputs={ev.evidence.inputs} />
          {narrative !== null && (
            <section aria-label="Narrative">
              <h5 className='type-section'>Narrative</h5>
              <p>{narrative}</p>
            </section>
          )}
          {narrative === null && (
            <section aria-label="Narrative">
              <h5 className='type-section'>Narrative</h5>
              <p>Composing…</p>
            </section>
          )}
        </>
      )}
    </section>
  );
}
