import type { ColorIntentType } from './Color.ts';

export type ContrastAlgorithmType = 'wcag21' | 'apca';

export type RoleDefinitionInterfaceType = {
  'chromaRange'?:    [number, number];
  'derivedFrom'?:   string;
  'description'?:   string;
  'hueOffset'?:      number;
  /**
   * Canonical ontology hook for downstream semantic mapping. When set,
   * `ResolveRoles` propagates this value onto the resolved record's
   * `hints.intent`, and downstream readers consume it directly:
   *  - `EnforceApca`:             picks Lc 75 / 60 / 45 per WCAG 3 Bronze.
   *  - `wcagRequiredRatio`:       picks AA/AAA text-vs-UI ratios.
   *  - `EmitCapacitorTheme`:      picks StatusBar light/dark style.
   *  - `EmitCssVars.forcedColorsToken`: picks Windows High Contrast tokens.
   *
   * The schema-declared intent ALWAYS wins over any intake-supplied
   * `hints.intent` on the candidate color; the schema is the system's
   * ontology mapping. NO substring inference happens on role names; if
   * a role doesn't declare an intent, downstream readers fall back to
   * their documented defaults (typically the legibility-safe option).
   *
   * Users who need different semantics ship a custom JSON-tology
   * overlay with their own role schema; that overlay's `intent` value
   * flows through identically.
   */
  'intent'?:        ColorIntentType;
  'lightnessRange'?: [number, number];
  'name':           string;
  'required'?:      boolean;
};

export type ContrastPairInterfaceType = {
  'algorithm'?: ContrastAlgorithmType;
  'background': string;
  'foreground': string;
  'minRatio':   number;
};

export type RoleSchemaInterfaceType = {
  'contrastPairs'?: ContrastPairInterfaceType[];
  'description'?:   string;
  'name':           string;
  'roles':          RoleDefinitionInterfaceType[];
};
