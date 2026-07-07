# Leadography — Myrm: On-Screen Appearance & Mood FSM

> Part of the Leadography doc set ([PRD](./PRD.md) · [FRONTEND](./FRONTEND.md)).
> This document is the canonical visual spec for
> **Myrm**, the in-app assistant that listens to the things your data only murmurs: its base shape, its mood finite-state machine,
> the per-state animations (each inspired by a catalogued uiverse component), and how its
> colors track the user-selected theme.
>
> **Stance:** Myrm's mood is a *derived view of `AppState`*, not a new store — a pure
> selector ([UI-1]). Its colors are CSS custom properties from the iridis palette
> ([RT-7]), so it recolors with every theme switch. The sprite-sheet mockup
> (`design/myrm-spritesheet.html`) renders every state in a labeled box; it is a design
> artifact, not part of the app build.

## 1. Base shape — an all-seeing apparition

Myrm is an **apparition**: a small floating translucent ghost-sphere with a single eye — a
beholder / Kirby-Waddle-Dee / Zelda-Poe sort of little dude. It hovers and bobs; it is
semi-transparent so the scene shows faintly through it; a soft aura and a wispy lower trail
sell the ghostliness. It is **not** a solid lava lamp. Two catalogued effects compose it:

1. **Body — translucent ghost-orb with an inner soul-glow.** A soft-edged, semi-transparent
   floating sphere (low-alpha fill + `--myrm-glow` halo + gentle float-bob and faint
   opacity flicker). Inside it, the lava-lamp metaball churn (from `tall-turkey-48`: inner
   `.blob` droplets through an inline-SVG goo filter, `feGaussianBlur stdDeviation=5` +
   `feColorMatrix … 0 0 0 22 -9`) is the **soul/flame seen through the translucent body** —
   dim, behind the eye, contained within the orb. The source `hue-rotate` is **removed**;
   color comes from theme variables (§2).
2. **Eye — flame-eyeball** (from `sweet-newt-90`). The single dominant feature, centered like
   a beholder's central eye: a radial-gradient `.eye` iris, a blinking `::before` pupil, and
   flame embers — `.particle`s that emit from the eye and drift upward, flickering and
   fading, each on its own random-ish timing so the flame never repeats cleanly.

Two small **antennae** rise from the head and gently sway — feelers attuned to what the
data murmurs — drawn from the eye's pseudo-elements so every state carries
them, theme-coloured like the rest. The eye also tracks the cursor (a gentle gaze bias on
top of the idle wander and blink), giving Myrm presence without feeling like a stare.

Combined: **Myrm is a floating all-seeing ghost-orb whose soul churns within and whose single
iris is a living flame.** The inner churn shares the flame's warm hue; the orb body is the
cool theme accent at low opacity. **The flame hue is state-dependent** — pulling from
different palette roles per mood (normal → accent-warm; eureka → `tier-scale`; alert →
`tier-poison`) — tying Myrm's expression to both the theme *and* the data tiers.

## 2. Color roles & recolor strategy (iridis taxonomy)

Every catalogued component ships hard-coded hex (newt `#FA95FB`/`#E220B8`; turkey
`#ffbf48`/`#be4a1d`; etc.). In Myrm **all of these are replaced by CSS custom properties**
so one theme switch recolors every state at once. Add a Myrm family to
`leadographyRoleSchema`, each a derived ladder:

| Variable / role | `derivedFrom` | Replaces (source hex) · Use |
|---|---|---|
| `--myrm-body-core` | `accent` / `primary` | newt head, turkey `--c1` · sphere center |
| `--myrm-body-edge` | `myrm-body-core` (darker) | turkey `--c2` · rim, droplet bodies |
| `--myrm-glow` | `accent` (lighter, low-α) | box-shadows, blur halos |
| `--myrm-iris-core` | warm seed · `tier-scale` (eureka) · `tier-poison` (alert) | newt pupil ring · flame base |
| `--myrm-iris-mid` | `myrm-iris-core` (lighter) | newt eye gradient · flame body |
| `--myrm-iris-tip` | `myrm-iris-core` (lightest) | flame tip |
| `--myrm-pupil` | `foreground` (inverted) | newt `::before` core · pupil |
| `--myrm-spark` | `foreground` (lightest) | specular highlight |
| `--myrm-scan` | `chart-1` / `accent` | radar/sonar sweep, scanline bloom |

On `SET_THEME` → `PALETTE_DERIVED` the variables change and Myrm recolors with no
component change ([RT-7]); the **Theme-shift** reaction (§3) plays a shimmer so the recolor
feels intentional. deck.gl is unaffected — Myrm is DOM/SVG.

## 3. Mood FSM — states, source effect, derivation, use

`myrmMood` is a pure function of `AppState` (data loaded? agent pending? action in flight?
backend resolved? last event?). Transient *reactions* are one-shot overlays driven by the
last event, then return to the resting mood. Each state adapts one catalogued effect,
recolored per §2.

### Resting states

| State | Source effect | Derived when | Used for |
|---|---|---|---|
| **Dormant** | base, settled — eye present with a calm pupil, slow blink | `variant === 'empty'` (no data) | empty state before first upload |
| **Idle / Awake** | base (`sweet-newt-90` + `tall-turkey-48`) | data ready, no activity | default resting; slow morph + blink |
| **Micro-busy** | `green-mayfly-76` (four-dot morph) | brief background work | small "working" fidget without full Thinking |
| **Listening** | `fast-vampirebat-53` — Speaking's cascade mirrored to the other side, reversed, cooler hue | composer focused / typing | "receiving" counterpart to Speaking |
| **Degraded** | asleep — eye shut + drifting "z z z" | `BackendMatrix` resolves no LLM | deterministic-only mode; Myrm is dozing (brain off) |

### Active states (agent ReAct loop)

| State | Source effect | Derived when | Used for |
|---|---|---|---|
| **Thinking** | `modern-termite-44` (three tilted orbits, hex-arranged, an orb flying around each; whole system precesses) | agent reasoning between steps | a few thoughts orbiting the eye |
| **Deep-thinking** | `modern-termite-44` (six tilted orbits, denser hex; whole system precesses) | long / multi-factor reasoning | the same idea, denser — visibly more orbits than Thinking |
| **Querying** | `stale-puma-26` (gold radar sweep) | `queryClient` call in flight | scanning the data |
| **Querying — got hits** | `happy-wolverine-36` (sonar + cardinal dots) | query returns results | positive scan with markers |
| **Processing** | `tame-fly-42` (ball down stairs) | stepwise ingest / multi-step task | progress through stages |
| **Indexing** | `light-fireant-56` (sphere wave-bands) | embedding / vector index build | data flowing around the sphere |
| **Speaking** | `fast-vampirebat-53` (cascading shimmer) | answer streaming | cascade synced to token cadence |
| **Generating** | `wicked-elephant-4` (scanline bloom) | LLM narration composing | "generating" bloom over text |

### Affective states & reactions

| State | Source effect | Trigger | Used for |
|---|---|---|---|
| **Insight / Eureka** | `cowardly-squid-50` (rings explode to fan) | notable positive finding (scale pocket, anomaly) | celebratory reveal; iris → `tier-scale` |
| **Alert** | `tough-zebra-63` (diamond Z-pulses) | poison pocket / rotten source surfaced | warning pulses; iris → `tier-poison` |
| **Ping** *(reaction)* | `bright-fox-47` (diamond ring rush) | new result / notification | one-shot attention ring |
| **Confused / Error** | base, destabilized | agent error / empty result | wobble + sputtering flame |
| **Theme-shift** *(reaction)* | shimmer sweep | `SET_THEME` / `PALETTE_DERIVED` | makes recolor feel intentional |
| **Glance** *(reaction)* | eye dart | `SELECT_POCKET` | look toward selection |
| **Nod** *(reaction)* | quick bob | command executed (`navigate`/`tune`) | acknowledge action |

## 4. How it wires (later, in-app)

- `myrmMood(state)` is a selector in `src/app/myrm/` returning `{ mood, irisRole, reaction }`.
- `MyrmPanel` renders the blob-sphere SVG, sets a `data-mood` attribute and the
  `--myrm-iris-*` override for the current `irisRole`; CSS keyframes keyed on `data-mood`
  do the animation. Mood is read from state, reactions from the last event — no callbacks
  ([UI-2]).
- All fills are `--myrm-*` CSS variables emitted by iridis ([RT-7]).

## 5. Sprite-sheet artifact

`design/myrm-spritesheet.html` — a single self-contained file (SVG + CSS only, no deps):
a labeled grid where each box shows Myrm in one state, captioned with the **state name**,
its **"Used for"** line, and the **source slug** for attribution. A theme switcher
using iridis seed choices recolors every box at once to prove theme responsiveness
([RT-7]); a control fires the one-shot reactions. It is the visual reference for this spec.

## 6. Source catalogue (attribution)

All effects are CSS/SVG components from uiverse.io (MIT), adapted and recolored. Authors:
`adamgiebl` (stale-puma-26), `mrhyddenn` (giant-lion-34), `carlosepcc` (sweet-newt-90),
`Valeron-T` (happy-wolverine-36), `necatimertmetin` (tidy-falcon-23), `david_7366`
(tall-turkey-48), `alexruix` (tame-fly-42), `andrew-manzyk` (light-fireant-56,
fast-vampirebat-53), `Nawsome` (cowardly-squid-50), `dexter-st` (wicked-elephant-4),
`elijahgummer` (polite-earwig-72), `bociKond` (green-mayfly-76), `20essentials`
(modern-termite-44, tough-zebra-63), `JaydipPrajapati1910` (bright-fox-47).

## 7. Deterministic map diagnostics

Myrm exposes `map-diagnostics` as a read-only query capability over current
`AppState` snapshots. The capability reports renderer mode and readiness,
record count, active Drilldown scope, grouping, selected pocket, layer toggles,
trip visibility, geohash LOD overlays, scoped tier counts, and the top scoped
pockets. It routes through the Myrm capability registry, no-LLM intent router,
and capability executor; it does not dispatch FSM events or read stale chat
history.

## 8. Map and Drilldown command routing

Myrm map and Drilldown commands use the same FSM event path as visual controls.
`MyrmActions.toEvents` maps command capabilities to `AppEventType` entries, and
`MyrmCapabilityExecutor` queues those events for `MyrmPanel` to dispatch
through the runtime. Myrm does not mutate map renderers, Drilldown state, panel
state, or worker state directly.
