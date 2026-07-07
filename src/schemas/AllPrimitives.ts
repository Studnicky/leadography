import { AccountIdPrimitive } from './AccountIdPrimitive.js';
import { AdIdPrimitive } from './AdIdPrimitive.js';
import { AdsetIdPrimitive } from './AdsetIdPrimitive.js';
import { AffiliateIdPrimitive } from './AffiliateIdPrimitive.js';
import { BooleanFlagPrimitive } from './BooleanFlagPrimitive.js';
import { CampaignIdPrimitive } from './CampaignIdPrimitive.js';
import { CampaignNamePrimitive } from './CampaignNamePrimitive.js';
import { CityPrimitive } from './CityPrimitive.js';
import { ClickIdPrimitive } from './ClickIdPrimitive.js';
import { ClicksPrimitive } from './ClicksPrimitive.js';
import { ConversionIdPrimitive } from './ConversionIdPrimitive.js';
import { ConversionsPrimitive } from './ConversionsPrimitive.js';
import { CountPrimitive } from './CountPrimitive.js';
import { CountryPrimitive } from './CountryPrimitive.js';
import { CurrencyPrimitive } from './CurrencyPrimitive.js';
import { DatePrimitive } from './DatePrimitive.js';
import { DevicePrimitive } from './DevicePrimitive.js';
import { EmailPrimitive } from './EmailPrimitive.js';
import { EpochMsPrimitive } from './EpochMsPrimitive.js';
import { EventNamePrimitive } from './EventNamePrimitive.js';
import { FbclidPrimitive } from './FbclidPrimitive.js';
import { GclidPrimitive } from './GclidPrimitive.js';
import { IdPrimitive } from './IdPrimitive.js';
import { ImpressionsPrimitive } from './ImpressionsPrimitive.js';
import { IpAddressPrimitive } from './IpAddressPrimitive.js';
import { IriPrimitive } from './IriPrimitive.js';
import { LabelPrimitive } from './LabelPrimitive.js';
import { LatitudePrimitive } from './LatitudePrimitive.js';
import { LeadIdPrimitive } from './LeadIdPrimitive.js';
import { LifecycleStagePrimitive } from './LifecycleStagePrimitive.js';
import { LocalHourPrimitive } from './LocalHourPrimitive.js';
import { LongitudePrimitive } from './LongitudePrimitive.js';
import { MarginPrimitive } from './MarginPrimitive.js';
import { MsclkidPrimitive } from './MsclkidPrimitive.js';
import { NormalizedScorePrimitive } from './NormalizedScorePrimitive.js';
import { NotesPrimitive } from './NotesPrimitive.js';
import { OfferIdPrimitive } from './OfferIdPrimitive.js';
import { PayoutPrimitive } from './PayoutPrimitive.js';
import { PhonePrimitive } from './PhonePrimitive.js';
import { PlacementPrimitive } from './PlacementPrimitive.js';
import { PlatformPrimitive } from './PlatformPrimitive.js';
import { PostalCodePrimitive } from './PostalCodePrimitive.js';
import { ProvenanceTypePrimitive } from './ProvenanceTypePrimitive.js';
import { PublisherPrimitive } from './PublisherPrimitive.js';
import { RecordTypePrimitive } from './RecordTypePrimitive.js';
import { RefundValuePrimitive } from './RefundValuePrimitive.js';
import { RegionPrimitive } from './RegionPrimitive.js';
import { RevenuePrimitive } from './RevenuePrimitive.js';
import { SaleValuePrimitive } from './SaleValuePrimitive.js';
import { SourceFileIdPrimitive } from './SourceFileIdPrimitive.js';
import { SourceRowNumberPrimitive } from './SourceRowNumberPrimitive.js';
import { SourceSystemPrimitive } from './SourceSystemPrimitive.js';
import { SpendPrimitive } from './SpendPrimitive.js';
import { StatusPrimitive } from './StatusPrimitive.js';
import { SubidPrimitive } from './SubidPrimitive.js';
import { TimestampPrimitive } from './TimestampPrimitive.js';
import { TimezonePrimitive } from './TimezonePrimitive.js';
import { TransactionIdPrimitive } from './TransactionIdPrimitive.js';
import { TtclidPrimitive } from './TtclidPrimitive.js';
import { UrlPrimitive } from './UrlPrimitive.js';
import { UserAgentPrimitive } from './UserAgentPrimitive.js';
import { UtcTimestampPrimitive } from './UtcTimestampPrimitive.js';
import { WeekdayPrimitive } from './WeekdayPrimitive.js';

export const AllPrimitives = [
  // Enums
  RecordTypePrimitive,
  PlatformPrimitive,
  StatusPrimitive,
  DevicePrimitive,
  CurrencyPrimitive,
  ProvenanceTypePrimitive,
  // Geo scalars
  LatitudePrimitive,
  LongitudePrimitive,
  CountryPrimitive,
  RegionPrimitive,
  CityPrimitive,
  PostalCodePrimitive,
  TimezonePrimitive,
  // Temporal
  TimestampPrimitive,
  UtcTimestampPrimitive,
  EpochMsPrimitive,
  DatePrimitive,
  LocalHourPrimitive,
  WeekdayPrimitive,
  // Money / metrics
  SpendPrimitive,
  RevenuePrimitive,
  PayoutPrimitive,
  MarginPrimitive,
  SaleValuePrimitive,
  RefundValuePrimitive,
  ImpressionsPrimitive,
  ClicksPrimitive,
  ConversionsPrimitive,
  // Identifiers
  IdPrimitive,
  CampaignIdPrimitive,
  ClickIdPrimitive,
  TransactionIdPrimitive,
  SubidPrimitive,
  GclidPrimitive,
  FbclidPrimitive,
  TtclidPrimitive,
  MsclkidPrimitive,
  LeadIdPrimitive,
  OfferIdPrimitive,
  AdsetIdPrimitive,
  AdIdPrimitive,
  AccountIdPrimitive,
  AffiliateIdPrimitive,
  ConversionIdPrimitive,
  SourceFileIdPrimitive,
  SourceSystemPrimitive,
  // Contact / web
  EmailPrimitive,
  PhonePrimitive,
  IpAddressPrimitive,
  UserAgentPrimitive,
  UrlPrimitive,
  // Flags / text
  BooleanFlagPrimitive,
  NotesPrimitive,
  CampaignNamePrimitive,
  EventNamePrimitive,
  PlacementPrimitive,
  PublisherPrimitive,
  LifecycleStagePrimitive,
  SourceRowNumberPrimitive,
  // Confidence / correlation
  NormalizedScorePrimitive,
  CountPrimitive,
  LabelPrimitive,
  IriPrimitive
] as const;
