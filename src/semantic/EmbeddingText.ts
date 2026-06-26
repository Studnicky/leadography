/**
 * EmbeddingText — deterministic one-line embedding surface form per canonical record.
 *
 * Renders a salient, human-readable summary of a canonical record for use as the
 * embedding input text (REQ-EMBED-2). Inferred fields are annotated with
 * "(inferred)" so the vector index reflects provenance — a centroid-placed
 * coordinate is never presented as a precisely-observed one.
 *
 * The function is pure and deterministic: the same record + provenanceKinds pair
 * always produces the same string, making it safe to use as the input to the
 * embedInputHash incremental guard (REQ-EMBED-4).
 *
 * @module
 */

export namespace EmbeddingText {

  // =========================================================================
  // Types
  // =========================================================================

  /**
   * Minimal structural record shape covering every field EmbeddingText reads
   * across all canonical entity types (spend_fact, lead_fact, click_fact,
   * postback_fact, quality_fact). All fields except recordKind are optional
   * nullable so the renderer accepts any entity subset.
   */
  export type CanonicalRecordType = {
    'campaignName'?: string | null;
    'city'?: string | null;
    'country'?: string | null;
    'device'?: string | null;
    'localHour'?: number | null;
    'payout'?: number | null;
    'platform'?: string | null;
    'qualityStatus'?: string | null;
    'recordKind': string;
    'region'?: string | null;
    'revenue'?: number | null;
    'spend'?: number | null;
    'status'?: string | null;
  };

  /** Provenance kind per field name — drives inferred-field annotation. */
  export type ProvenanceKindType = 'derived' | 'inferred' | 'provided';

  export type RenderArgsType = {
    /** Per-field provenance kinds. Fields absent from the map are treated as provided. */
    'provenanceKinds'?: Readonly<Record<string, ProvenanceKindType>>;
    'record': CanonicalRecordType;
  };

  // =========================================================================
  // Private dispatch maps
  // =========================================================================

  const PLATFORM_LABELS: Readonly<Record<string, string>> = {
    'cake': 'CAKE',
    'everflow': 'Everflow',
    'google': 'Google',
    'highlevel': 'HighLevel',
    'hubspot': 'HubSpot',
    'klaviyo': 'Klaviyo',
    'mailchimp': 'Mailchimp',
    'meta': 'Meta',
    'redtrack': 'RedTrack',
    'taboola': 'Taboola',
    'tiktok': 'TikTok',
    'tune': 'TUNE'
  };

  const RECORD_KIND_LABELS: Readonly<Record<string, string>> = {
    'click_fact': 'click',
    'lead_fact': 'lead',
    'postback_fact': 'postback',
    'quality_fact': 'quality',
    'spend_fact': 'spend'
  };

  // =========================================================================
  // Private helpers
  // =========================================================================

  function platformLabel(platform: string | null | undefined): string | null {
    if (platform === null || platform === undefined) {
      return null;
    }
    return PLATFORM_LABELS[platform] ?? platform;
  }

  function recordKindLabel(recordKind: string): string {
    return RECORD_KIND_LABELS[recordKind] ?? recordKind;
  }

  function localHourLabel(hour: number): string {
    if (hour === 0) { return '12am local'; }
    if (hour < 12) { return `${hour}am local`; }
    if (hour === 12) { return '12pm local'; }
    return `${hour - 12}pm local`;
  }

  function monetaryLabel(amount: number): string {
    const str = amount.toFixed(2);
    return str.endsWith('.00') ? `$${str.slice(0, -3)}` : `$${str}`;
  }

  function withInferredMark(
    value: string,
    fieldKey: string,
    provenanceKinds: Readonly<Record<string, ProvenanceKindType>> | undefined
  ): string {
    return provenanceKinds?.[fieldKey] === 'inferred' ? `${value} (inferred)` : value;
  }

  function geoSegment(
    record: CanonicalRecordType,
    provenanceKinds: Readonly<Record<string, ProvenanceKindType>> | undefined
  ): string | null {
    const city = record.city;
    const region = record.region;
    const country = record.country;

    if (city !== null && city !== undefined && region !== null && region !== undefined) {
      const raw = `${city} ${region}`;
      const anyInferred = provenanceKinds?.['city'] === 'inferred'
        || provenanceKinds?.['region'] === 'inferred';
      return anyInferred ? `${raw} (inferred)` : raw;
    }
    if (city !== null && city !== undefined) {
      return withInferredMark(city, 'city', provenanceKinds);
    }
    if (region !== null && region !== undefined) {
      return withInferredMark(region, 'region', provenanceKinds);
    }
    if (country !== null && country !== undefined) {
      return withInferredMark(country, 'country', provenanceKinds);
    }
    return null;
  }

  // =========================================================================
  // render — public API
  // =========================================================================

  /**
   * Render a deterministic one-line summary of a canonical record for embedding.
   *
   * Example output (provided fields):
   *   "Meta lead · Phoenix AZ · mobile · approved · $50 · 8pm local"
   *
   * Example output (city/region inferred from country centroid):
   *   "Meta lead · Phoenix AZ (inferred) · mobile · approved · $50 · 8pm local"
   */
  export function render(args: RenderArgsType): string {
    const { provenanceKinds, record } = args;
    const parts: string[] = [];

    // Platform + record kind (recordKind is required on all canonical entities)
    const plat = platformLabel(record.platform);
    const kind = recordKindLabel(record.recordKind);
    if (plat !== null) {
      parts.push(`${plat} ${kind}`);
    } else {
      parts.push(kind);
    }

    // Geo
    const geo = geoSegment(record, provenanceKinds);
    if (geo !== null) {
      parts.push(geo);
    }

    // Device
    const device = record.device;
    if (device !== null && device !== undefined) {
      parts.push(withInferredMark(device, 'device', provenanceKinds));
    }

    // Campaign name
    const campaignName = record.campaignName;
    if (campaignName !== null && campaignName !== undefined) {
      parts.push(campaignName);
    }

    // Lead / quality status — prefer status, fall back to qualityStatus
    const statusValue = record.status;
    const qualityStatusValue = record.qualityStatus;
    const effectiveStatus = statusValue ?? qualityStatusValue;

    if (effectiveStatus !== null && effectiveStatus !== undefined) {
      const statusField = statusValue !== null && statusValue !== undefined ? 'status' : 'qualityStatus';
      parts.push(withInferredMark(effectiveStatus, statusField, provenanceKinds));
    }

    // Monetary — prefer payout over spend over revenue
    const payoutValue = record.payout;
    const spendValue = record.spend;
    const revenueValue = record.revenue;

    let monetaryValue: number | null | undefined;
    let monetaryField: string;

    if (payoutValue !== null && payoutValue !== undefined) {
      monetaryValue = payoutValue;
      monetaryField = 'payout';
    } else if (spendValue !== null && spendValue !== undefined) {
      monetaryValue = spendValue;
      monetaryField = 'spend';
    } else {
      monetaryValue = revenueValue;
      monetaryField = 'revenue';
    }

    if (monetaryValue !== null && monetaryValue !== undefined) {
      parts.push(withInferredMark(monetaryLabel(monetaryValue), monetaryField, provenanceKinds));
    }

    // Local hour
    const localHour = record.localHour;
    if (localHour !== null && localHour !== undefined) {
      parts.push(withInferredMark(localHourLabel(localHour), 'localHour', provenanceKinds));
    }

    return parts.join(' · ');
  }
}
