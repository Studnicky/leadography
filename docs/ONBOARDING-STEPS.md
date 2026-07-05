# Leadography — Onboarding Step-Log

> Historical cold-run notes plus the current Myrm onboarding contract. The observation
> log records the path from an empty app to a populated, usable state. The current app
> implements the guided onboarding path through `Onboarding`, `OnboardingScript`,
> `generate-demo`, `set-bottom-tab`, localStorage-backed memory, and FSM-dispatched UI
> commands. Real file upload and clear-data remain intentionally non-driveable.
>
> Companion to [AUDIT.md](./AUDIT.md) and [AUDIT-FINDINGS.md](./AUDIT-FINDINGS.md).
> Requirement refs: **R5** (Myrm drives non-destructive onboarding actions), **R6**
> (persistent onboarding memory).

## The arc: empty → usable

A first-time, non-industry user must complete these steps before the product
does anything. The guided path recommends demo data, runs the safe generation command,
opens the relevant bottom tabs, and stores returning-user state in durable local
storage.

### Step 0 — Landing (empty state)

- **State:** Empty map, all bottom tabs empty, `localStorage` empty. Myrm shows a
  one-shot greeting: *"Welcome. I'm Myrm — I listen to the things your data only
  murmurs. To begin, upload a vendor export — drop a CSV, JSON, or NDJSON onto the
  Upload panel, or pick a vendor under Demo Data and click Gen & Ingest."*
- **Friction:**
  - The greeting is one-shot (`greetedRef` useRef) and **not persisted** — it
    re-fires on every reload; there is no record the user has onboarded.
  - No statement of **what the product is for** (the PRD "truth layer — where
    reported performance diverges from real downstream value by geo and local
    time" framing is absent from first contact).
  - No visual pointer to *where* the Upload / Demo Data panels are.
- **Myrm should:** State the goal in one line, recommend the **demo path** for
  first-timers, and visually indicate the Demo Data panel. Persist that
  onboarding has started.

### Step 1 — Choose a data source (Demo Data)

- **Action:** Left rail → **Demo Data** → click **"Select platforms…"** → choose
  platforms. (Observed available: CAKE, Everflow, Google Ads, HighLevel, HubSpot,
  Klaviyo, Mailchimp, Meta Ads, RedTrack, Taboola, TikTok, TUNE.)
- **Friction:**
  - Platform names require **industry knowledge**; they are not grouped into
    *ad platforms* (spend/clicks) vs *affiliate/postback networks* (leads/
    postbacks) vs *CRM/ESP* — yet the distinction is what makes the demo work.
  - **The dropdown closes after each selection** → the user must reopen it once
    per platform (friction multiplied by the number of sources).
  - The dropdown **popover text overlaps the controls behind it** (z-index /
    opacity defect) — looks broken.
  - **Most important:** nothing tells the user they should pick **both an ad
    platform and an affiliate network** so spend↔click↔lead↔postback can join.
    Pick only one and the demo is thin — the core "truth layer" claim never
    shows. (For this run I chose **Google Ads + Everflow** to get joins.)
- **Myrm should:** Recommend a concrete starter set ("pick **Google Ads** +
  **Everflow**"), explain *why* a mix matters (the join is the whole point), and
  ideally **do it for the user** — which requires a Myrm capability that does not
  exist today (R5 gap: demo-generation is not Myrm-driveable).

### Step 2 — Configure generation (optional)

- **Action:** Per-platform **format** (csv/json/ndjson) and **weight %**; **Total
  rows** slider (default 10,000); **Target countries**; **Gzip**; **Blank fill**
  (located, confusingly, inside the *Signals & Blank Fill* scoring section).
- **Friction:** Weight "%" meaning is unclear (of total? must sum to 100?).
  Defaults are fine, but **nothing tells the user they can skip this and just
  generate**. "Blank fill" lives in the wrong section (it is a generator knob).
- **Myrm should:** Tell the user the defaults are good for a first run — "just
  click Gen & Ingest."

### Step 3 — Generate & ingest

- **Action:** Click **Gen & Ingest**.
- **Result (works well):** Streams immediately — pipeline shows *"Map ready —
  N records" → "Reifying…" → "Embedding…"*; the map fills with nodes; an anomaly
  toast fires ("41 traffic anomalies detected (24 critical)"); and **Myrm narrates
  progress reactively**: "Receiving data…" → "10 pockets mapped" → "500 pockets.
  You have deep traffic intelligence now." → "Data quality notice: N pockets have
  missing signals. Open the Data Gaps tab for details." This reactive narration is
  a genuine strength.
- **Friction:**
  - **Embedding is slow and opaque.** The button stays on **"Ingesting…"** and the
    pipeline on **"Reifying…/Embedding…"** for a long time (embedding thousands of
    vectors on CPU). There is **no progress bar, percentage, or ETA** for the
    embed phase, and **no signal that the map is already usable** while it
    finishes. (Observed still "Ingesting…" > 30s for 5,458 records; completion not
    yet confirmed — see F-RT-4.)
  - **Record-count confusion:** Memory cap defaults to **10,000**, but the
    footnote reads **"Adaptive default: 135,072 records."** A 10k × 2-platform
    generation retained only **5,458 / 10,000** — the capping behavior is opaque
    and the two numbers contradict (see F-L-2 / F-RT-5).
- **Myrm should:** Explain the phases in plain language (normalize → join → score
  → embed for search), tell the user **the map is usable now** while embedding
  finishes, and announce when **Ask / Insights** become available.

### Step 4 — First exploration (a ready map)

- **Action:** Read the map; click a pocket; open the bottom tabs.
- **Friction:**
  - **No legend** — colors (tier), node size (volume), arcs (proximity), heatmaps,
    trips, and the cyan drilldown scope are all unexplained.
  - The user **doesn't know clicking a node opens a drilldown** (no affordance),
    nor which tab to start with, nor what "pocket/tier/poison/scale" mean.
- **Myrm should:** Run a **guided tour** — "click a red pocket to see why it's
  poison," define each tier in outcome terms (Scale = increase spend, Poison =
  suppress), and explain each tab's purpose against the PRD goal.

### Step 5 — Completion & memory

- **State:** There is **no "onboarding complete" concept and nothing persists**.
  On reload the greeting re-fires, the generated data is gone, and the user starts
  over.
- **Myrm should:** Persist an `onboarding-complete` flag in `localStorage`; on
  return, greet differently ("welcome back — your last dataset isn't retained;
  regenerate or upload to continue") and **not** repeat the tour.

## Current Myrm drive status

To run onboarding end to end, Myrm uses these current capabilities:

1. **Trigger demo generation** — choose platforms (Google Ads + Everflow),
   accept defaults, and run Gen & Ingest through the sanctioned non-destructive
   `generate-demo` command.
2. **Open a specific bottom tab** — `set-bottom-tab` opens the tab the script or user
   question requires.
3. **Highlight/point at a control** — current guidance is scripted narration plus direct
   panel navigation; a formal visual pointer system is part of the UI remediation
   acceptance work.
4. **Persist onboarding state** — localStorage-backed onboarding memory branches
   first-run and returning-user behavior.

Browser acceptance still needs a fresh cold-run smoke that verifies this script against
the rendered app, including empty state, generated sample, map readiness, bottom tabs,
Myrm narration, reload memory, and responsive widths.
