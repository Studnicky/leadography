import type {
  ColorRecordInterfaceType,
  OklchInterfaceType,
  PaletteStateInterface,
  PipelineContextInterface,
  TaskInterface,
  TaskManifestInterfaceType
} from '../../types/index.ts';

import { colorRecordFactory } from '../../math/ColorRecordFactory.ts';

type OklchInput = OklchInterfaceType & {
  'a'?: number;
};

function isOklchInput(v: unknown): v is OklchInput {
  if (typeof v !== 'object' || v === null) {return false;}
  const o = v as Record<string, unknown>;
  return typeof o['l'] === 'number'
    && typeof o['c'] === 'number'
    && typeof o['h'] === 'number'
    && typeof o['r'] !== 'number'
    && typeof o['s'] !== 'number';
}

/**
 * Attempts to parse a single color record, returning `null` on failure.
 * Extracted so the run() loop contains no try/catch (V8 optimization).
 */
function tryParseOklchEntry(task: IntakeOklch, raw: unknown): ColorRecordInterfaceType | null {
  try {
    return task.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Intake task that consumes `{l, c, h, a?}` OKLCH literals where `l` is
 * 0..1, `c` is 0..0.5, and `h` is degrees. This is the lossless intake:
 * every other format eventually round-trips through OKLCH, so passing
 * iridis-native coordinates skips a conversion step. Non-OKLCH input
 * throws when using the strict `intake:oklch` task. Use `intake:any`
 * for tolerant dispatch.
 */
class IntakeOklch implements TaskInterface {
  readonly 'name' = 'intake:oklch';

  readonly 'manifest': TaskManifestInterfaceType = {
    'description': 'Parses {l,c,h,a?} OKLCH (l: 0..1, c: 0..0.5, h: 0..360) into ColorRecord entries. Throws on non-OKLCH input.',
    'name':        'intake:oklch',
    'reads':       ['input.colors'],
    'writes':      ['colors']
  };

  /**
   * Parses a single value as an OKLCH object. Throws when the input is not a
   * valid `{l,c,h}` object or carries keys from a different format (r/s).
   * Used by IntakeAny for format dispatch (via try/catch).
   */
  parse(raw: unknown): ColorRecordInterfaceType {
    if (!isOklchInput(raw)) {
      throw new Error(`intake:oklch — expected {l,c,h} object, got ${typeof raw}`);
    }

    const { c, h, l } = raw;
    const a = typeof raw.a === 'number' ? raw.a : 1;
    return colorRecordFactory.fromOklch(l, c, h, { 'alpha': a });
  }

  run(state: PaletteStateInterface, ctx: PipelineContextInterface): void {
    for (let i = 0; i < state.input.colors.length; i++) {
      const raw = state.input.colors[i];
      const record = tryParseOklchEntry(this, raw);
      if (record === null) {
        throw new Error(
          `intake:oklch — entry at index ${i} is not an OKLCH object. ` +
          'Expected {l, c, h, a?} with l: 0..1, c: 0..0.5, h: 0..360. ' +
          `Got: ${JSON.stringify(raw)}`
        );
      }
      const typed = raw as { 'c': number; 'h': number; 'l': number; };
      state.colors.push(record);
      ctx.logger.debug('IntakeOklch', 'run', 'Parsed oklch value', {
        'c': typed.c, 'h': typed.h, 'hex': record.hex, 'l': typed.l
      });
    }
  }
}

/** Singleton instance registered as the `intake:oklch` pipeline task. */
export const intakeOklch = new IntakeOklch();
