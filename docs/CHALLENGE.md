# It's Today Media — Build Challenge

This document records the contest Leadography is built for, as published at
[itstoday.media](https://www.itstoday.media/). It is the source of truth for
scope, deadline, and judging. Everything else in `docs/` exists to win it.

Submission / status: <https://www.itstoday.media/status/0cbd02fd-6ea6-46b5-9e70-96d7c6778543>

## The organization

It's Today Media (ITM) is an affiliate-marketing company operating at scale
across Google, Meta, Taboola, and TikTok. Its work is marketing-strategy
execution, lead generation through landing pages, and data optimization across
advertising channels. This matters for problem selection: ITM is a media-buying
operator, not a SaaS vendor. The tool that wins is one its own buyers would open
on a Monday.

## The challenge

A **$5,000 Build Challenge** attached to a full-time **Marketing Development
Engineer** role. Build a real tool that delivers value to ITM's media-buying
team.

- **Prize:** Winner — $5,000 cash + full-time job offer. Finalists — $250
  honorarium + guaranteed interview.
- **Deadline:** July 4, 2026, 11:59 PM ET.
- **Eligibility:** US work authorization required; East Coast hours preferred.

## What to build

A real tool that delivers value to the media-buying team. ITM explicitly invites
breadth and names examples, none of them mandatory:

- creative-generation tools
- MCP connectors to ad platforms
- automation workflows
- performance dashboards
- landing-page builders
- "or something else entirely"

Stated constraint: **"AI tools encouraged. We care what you build, not how."**

## Ideal candidate (signals to demonstrate)

- Deep experience with marketing and agentic AI tools.
- Passion for marketing or AI development.
- Willingness to fail fast and ship.
- Ability to operate independently with incomplete direction.

## Judging criteria

Three areas, in the contest's own framing:

1. **Problem selection** — relevance to a real media-buying team.
2. **Functional execution** — *"Ugly and functional beats beautiful and
   broken."*
3. **Code quality** — clean, extensible architecture.

## Required submission materials

1. **Live demo** — hosted URL preferred.
2. **GitHub repository** — public or private.
3. **README** addressing three things:
   - what the tool does
   - why this problem was chosen
   - the next-stage vision

## How Leadography answers the brief

| Judging axis | Leadography's answer |
| --- | --- |
| Problem selection | ITM buys Google/Meta/Taboola/TikTok traffic into lead-gen funnels. Leadography is the truth layer for exactly that stack: it finds where reported performance and real downstream value diverge by geo and local time. |
| Functional execution | CSV-first, deterministic scoring, evidence behind every flag. It runs on real operator exports and surfaces non-obvious findings in minutes — functional over decorative. |
| Code quality / extensibility | Assembled from audited workspace substrate (Dagonizer orchestration + geo, json-tology schemas, graph backend, shortslop scoring math) with a clean canonical event model and a documented connector/alerting roadmap. |

Submission checklist mapped to deliverables: live demo → the hosted map-first web
app ([PRD](./PRD.md)); repository → this repo; README → [README.md](../README.md)
with the three required sections, backed by [PITCH.md](./PITCH.md) for "why this
problem."
