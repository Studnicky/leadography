/**
 * PersonIdentity — shared person-identity derivation for CRM/ESP mock generators.
 * HubSpot, HighLevel, Klaviyo, and Mailchimp all derive the same synthetic person
 * (name/email/phone) from a click's personIdx, seeded with PERSON_SEED_OFFSET, so the
 * same click resolves to the same identity across platforms — enabling cross-platform
 * identity-resolution without a shared lookup table.
 *
 * @module
 */

import { Rng } from './Rng.js';

const EMAIL_DOMAINS = [
  'aol.com',
  'gmail.com',
  'hotmail.com',
  'icloud.com',
  'outlook.com',
  'yahoo.com'
] as const;

const FIRST_NAMES = [
  'Barbara', 'Christopher', 'David', 'James', 'Jennifer',
  'Jessica', 'John', 'Joseph', 'Karen', 'Linda',
  'Lisa', 'Mary', 'Michael', 'Patricia', 'Richard',
  'Robert', 'Sarah', 'Susan', 'Thomas', 'William'
] as const;

const LAST_NAMES = [
  'Anderson', 'Brown', 'Davis', 'Garcia', 'Gonzalez',
  'Hernandez', 'Jackson', 'Johnson', 'Jones', 'Lopez',
  'Martin', 'Martinez', 'Miller', 'Moore', 'Rodriguez',
  'Smith', 'Taylor', 'Thomas', 'Williams', 'Wilson'
] as const;

const PHONE_AREAS = ['206', '213', '305', '312', '404', '480', '602', '702', '718', '972'] as const;

export namespace PersonIdentity {

  export type PhoneFormatType = 'parens' | 'plus1';

  export type Type = {
    'areaCode': typeof PHONE_AREAS[number];
    'baseEmail': string;
    'firstName': typeof FIRST_NAMES[number];
    'lastName': typeof LAST_NAMES[number];
    'lineNum': number;
    'personIdx': number;
    'phone': string;
    'prng': Rng.ApiType;
  };

  // Shared person identity seed — identical across HubSpot, HighLevel, Klaviyo, Mailchimp.
  export const PERSON_SEED_OFFSET = 0x4C_45_41_44; // "LEAD"

  /**
   * Derives a deterministic person identity from a click's embedded personIdx.
   * CRITICAL: the PRNG draw order (firstName, lastName, domain, emailNum, areaCode,
   * lineNum) is load-bearing — every caller consumes exactly these six draws in this
   * order before making any further calls on the returned `prng`, so callers that
   * don't need the phone (e.g. Mailchimp) still derive it to stay seed-in-sync.
   */
  export const derive = (input: {
    readonly 'clickId': string;
    readonly 'phoneFormat'?: PhoneFormatType;
  }): Type => {
    const personIdx = parseInt(input.clickId.slice(4), 10);
    const prng = Rng.create({ 'seed': personIdx + PERSON_SEED_OFFSET });
    const firstName = prng.pick({ 'items': FIRST_NAMES });
    const lastName = prng.pick({ 'items': LAST_NAMES });
    const domain = prng.pick({ 'items': EMAIL_DOMAINS });
    const emailNum = prng.int({ 'max': 999, 'min': 1 });
    const baseEmail = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${String(emailNum)}@${domain}`;
    const areaCode = prng.pick({ 'items': PHONE_AREAS });
    const lineNum = prng.int({ 'max': 9999, 'min': 1000 });
    const phone = input.phoneFormat === 'plus1'
      ? `+1${areaCode}555${String(lineNum)}`
      : `(${areaCode}) 555-${String(lineNum)}`;

    return { 'areaCode': areaCode, 'baseEmail': baseEmail, 'firstName': firstName, 'lastName': lastName, 'lineNum': lineNum, 'personIdx': personIdx, 'phone': phone, 'prng': prng };
  };

}
