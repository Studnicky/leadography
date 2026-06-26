/**
 * LeadographySources — fixed `prov:Agent` declarations for the 12 platforms.
 *
 * REQ-PLAT-2: every supported platform is represented in the ontology as a
 * `prov:Agent` / source. These quads declare each platform-source IRI (from
 * `LeadographyIris`) as an `rdf:type prov:Agent` individual carrying an
 * `rdfs:label`. They are loaded into the TBox named graph
 * (`urn:leadography:graph:tbox`) at startup alongside `LeadographyTbox`, so
 * provenance edges that attribute a record to its source platform
 * (`prov:wasAttributedTo`) resolve against a declared agent and cross-platform
 * graphs stay joinable.
 *
 * @module
 */

import type { Quad } from 'n3';

import { DataFactory } from 'n3';

import { LeadographyIris } from './LeadographyIris.js';

const { literal, namedNode, quad } = DataFactory;

const PLATFORM_SOURCES: readonly { readonly 'iri': string; readonly 'label': string }[] = [
  { 'iri': LeadographyIris.metaSource, 'label': 'Meta Ads' },
  { 'iri': LeadographyIris.googleSource, 'label': 'Google Ads' },
  { 'iri': LeadographyIris.tiktokSource, 'label': 'TikTok Ads' },
  { 'iri': LeadographyIris.taboolaSource, 'label': 'Taboola' },
  { 'iri': LeadographyIris.everflowSource, 'label': 'Everflow' },
  { 'iri': LeadographyIris.tuneSource, 'label': 'TUNE' },
  { 'iri': LeadographyIris.cakeSource, 'label': 'CAKE' },
  { 'iri': LeadographyIris.redtrackSource, 'label': 'RedTrack' },
  { 'iri': LeadographyIris.hubspotSource, 'label': 'HubSpot' },
  { 'iri': LeadographyIris.highlevelSource, 'label': 'HighLevel' },
  { 'iri': LeadographyIris.klaviyoSource, 'label': 'Klaviyo' },
  { 'iri': LeadographyIris.mailchimpSource, 'label': 'Mailchimp' }
];

export const LeadographySources: readonly Quad[] = PLATFORM_SOURCES.flatMap((source) => {
  return [
    quad(namedNode(source.iri), namedNode(LeadographyIris.rdfType), namedNode(LeadographyIris.provAgent)),
    quad(namedNode(source.iri), namedNode(LeadographyIris.rdfsLabel), literal(source.label))
  ];
});
