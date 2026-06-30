# Leadography — Executive Pitch

## The one-line

Media buyers optimize against the numbers the ad platforms hand them. Those
numbers are not where the money is. Leadography joins what actually happened
downstream back onto the buy and turns it into a **weather map of your traffic** —
read profitable and toxic conditions at a glance, in local time, and **ask the map**
in plain language where the money and the rot actually are.

## The problem

A performance buyer at an affiliate shop runs Google, Meta, Taboola, and TikTok
into lead-gen funnels. Every platform reports the same flattering story: clicks,
cost-per-lead, "conversions." The buyer scales what looks cheap and cuts what
looks expensive.

But the platform counts a lead the instant a form is submitted. The truth lands
later and somewhere else:

- the affiliate network's **postback** says the lead was approved or rejected,
  and what it paid out
- the **CRM** says whether the contact was valid, duplicated, or junk
- the **ESP** says whether they unsubscribed or filed a complaint the next morning
- real **revenue** shows up hours-to-days after the click, in a different system
  with a different ID

So the buyer is steering with the wrong gauge. Two failure modes follow, and both
are invisible on the platform dashboard:

- **Poison pockets** — traffic with an attractive CPL that collapses downstream:
  junk leads, validation failures, fraud bursts, high unsubscribe. The buyer
  scales it because it looks cheap.
- **Starved scale pockets** — traffic with an ugly CPL that monetizes beautifully
  downstream. The buyer cuts it because the platform never sees the back half.

The error is not only *which segment* — it is *where* and *when*. The same campaign
behaves differently by DMA, state, and country, and differently by local hour: a
2 a.m. spike in Arizona is not a 2 a.m. spike in London. Buyers can't see these
pockets because the truth is scattered across four or five exports that don't
share a clean join key.

## Why it isn't already solved

The data exists, but it's fragmented and mis-keyed. Joining a Taboola spend row to
an Everflow postback to a HubSpot lead status requires reconciling `gclid`,
`click_id`, `subid`, and `transaction_id` across systems that each preserve a
different subset. Attribution platforms try to own this end-to-end and demand
warehouse prep; reporting copilots summarize the platform's own (wrong) numbers
back at you. Neither closes the loop between the buy and the real downstream
outcome, and neither makes it **spatial and local-time-aware**, which is where the
non-obvious money hides.

## What Leadography is

An analyst workstation for media buyers. Drag in the messy bundle of exports.
Leadography:

1. **normalizes** every row into one canonical event model (spend, click, lead,
   postback, quality),
2. **joins** them on the strongest available key into downstream truth,
3. **enriches** each record with its local timezone and geo cell,
4. **aggregates** into geo × daypart × source × device × page × offer pockets,
5. **scores** each pocket — scale / watchlist / uncertain / poison — with
   deterministic math, not vibes,
6. **explains** every flag with the concrete evidence behind it,
7. **renders** it map-first: profitable vs toxic pockets in space, with local-time
   overlays and a drilldown to campaign, creative, page, and offer,
8. **reads like a weather map and answers questions** — every record and entity is
   embedded in real time, so you ask in plain language ("where is Taboola mobile
   poisoning us after midnight?") and the map flies to the answer and highlights it.

The truth is deterministic — scoring is the system of record. The AI never originates
a finding; it is how you *read and query* that truth: narrating the deterministic
evidence in operator language, and answering your questions by retrieving your own
data, never by inventing.

## What it is not

Not another creative generator, copy generator, AI landing-page builder, or
generic reporting copilot — those categories are crowded and they all still answer
to platform-reported metrics. Leadography takes the opposite position:
media-buyer intelligence grounded in real postback truth.

It *does* have an AI assistant — but a narrow one. It only **queries and narrates
your own ground truth**: semantic search and evidence retrieval over the data you
uploaded. It is not a generative copilot answering from the model's own "knowledge,"
and it never dresses up platform-reported metrics as insight. You ask your data; the
model fetches and phrases — it does not invent.

## Why it fits It's Today Media

ITM *is* the user. They run exactly this stack — Google/Meta/Taboola/TikTok into
lead funnels — and they live or die on downstream margin. The contest rewards
problem selection, functional execution ("ugly and functional beats beautiful and
broken"), and extensible code. Leadography is built CSV-first so it runs on real
exports in the demo, deterministic so every claim is traceable, and assembled on a
clean canonical model with a credible connector roadmap. See
[CHALLENGE.md](./CHALLENGE.md).

## What a judge sees in five minutes

Load the sample dataset. Within minutes the map flags at least three non-obvious
pockets — a cheap-looking source that's quietly poisoning a region, a
high-CPL daypart that's the most profitable on the board, a geo where reported
and real performance invert. Click any flag: the evidence pane shows the tier, sample size, confidence score,
and the threshold that triggered the flag. Per-signal detail (the individual inputs
behind each score component) is the planned next layer of the evidence view. It
reads as a working operator tool, not a mockup.

## The wedge beyond the contest

Even if it doesn't convert, the build leaves reusable assets: a canonical
ad-spend-to-lead-truth event schema, browser-safe timezone/geo resolution,
deterministic traffic-quality scoring, and map+drilldown interaction patterns.
The next stage is direct platform and postback connectors, anomaly alerting, and
holdout/retest suggestions — turning a contest demo into a standing margin-truth
layer for any media-buying team.
