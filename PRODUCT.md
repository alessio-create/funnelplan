# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Builders and marketers mapping their own funnels and launches: solo builders, people who build with AI app builders ("vibe-coders"), and small marketing teams. They have a strategy in their head or in a whiteboard tool and need to see every touchpoint in order, write what each step says, and check that the journey holds together before they build pages or spend on ads.

## Product Purpose

Funnelplan turns a funnel, a page or a strategy into a map you can see, click, write in and share. Success means a person goes from an idea to a complete customer journey (every touchpoint, the decisions between them, the content of each step) in one sitting, and trusts it enough to build from it.

## Positioning

A free, open-source, local journey builder where Claude works as a collaborator through the person's own Claude subscription: Claude draws the map from a description, writes each step, comments, and edits the map live through an MCP server. No account and no cloud: it runs on the person's computer, and Claude runs through the Claude Code they already have. A map's health check and a journey simulation say whether the strategy holds up, not only how it looks.

## Operating Context

- Runs on the person's own computer (`npm run dev`); the open map autosaves in the browser and in `~/.funnelplan/map.json`, shared with Claude. Every map the person makes is kept, one file each, in `~/.funnelplan/maps/`; the map menu lists them and opens any of them (on the hosted copy they live in the browser's storage).
- Claude runs through Claude Code, signed in with the person's subscription; Claude Code sessions in the repo get the `funnelplan` MCP tools.
- Maps move as `.json` files, share links that carry the whole map in the URL, and PNG/SVG exports for decks and documents.
- Replaces maps drawn by hand in whiteboard tools (FigJam). A static copy of the editor (no Claude) is hosted on GitHub Pages: https://alessio-create.github.io/funnelplan/

## Capabilities and Constraints

- Four views of one map: **Plan** (the goal and the target, the window and its first day, the channels with their budgets and posts, the forecast, the strategy), **Map** (the canvas), **Feed** (every piece in the order people meet it, with its content), **Simulate** (a crowd moving through the journey).
- Pieces: touchpoints (start, ad, social, content, email, message, page, form, call, booking, payment, community, list, system, task, goal), yes/no decisions, lanes, sticky notes; arrows can loop back (dashed).
- A card is a channel: an ad, social or content step stands for the channel itself, named by its platform ("Instagram", "Meta") and read as paid (an ad) or organic (social, content), never for a vague set of posts. Posts belong to the organic channels: each has an editorial calendar, with every post on the day it goes out and its hook, format, status, caption and live address. A paid channel has a budget in the Plan, no posts and no calendar; posts a map saved on one are kept in the file and shown nowhere. On the map the organic channels and the paid ones each sit in a frame with a tab above it, as a website's pages do: the way into the calendar, or into the budget. The calendar is a month the card opens (Monday first, the plan's window tinted), for one organic channel or all of them at once; Claude writes a post or proposes a schedule for the window, and nothing lands until the person keeps it. It is a calendar to engineer the strategy, not an editorial plan: the posts dated inside the plan's window are the posts the forecast counts, unless the person types a number. They are also the channel's content: an organic channel counts as written as soon as one post is dated inside the window, on its card, in the Feed and in Health; a paid one when its ad copy is written.
- Each step can carry a description, its written content, comments (from the person or from Claude), a channel (the platform, named on the card), and simulation numbers: its rate and days, whether people leave their contact there, and for a step that brings people in its reach (budget, cost, posts, followers, people reached). Pages and forms also carry their sections, top to bottom.
- Copy as prompt: the pages of the map, in reading order with sections and copy, as a prompt for a vibe-coding tool (Lovable, v0, Bolt, Cursor). This carries over the core of the earlier hosted sitemap builder.
- One map: every page of a site is a card on the journey map, joined to the ads and emails around it; the site board is a view of those same cards, and standard pages (404, privacy, cookies, terms) stay on the site's home. Any step can list what fires when someone gets there (a pixel event, a conversion, a contact saved): a note for whoever builds it, never a simulation number.
- Leads: a person becomes a lead where they leave their contact (a form, a booking, a payment, a page with a form section, a thank-you page, or any step switched on). An email, a message or a call only reaches a lead, or the people of a list the person already owns (an email that opens the journey, or one with the people it reaches typed in). The simulation stops everyone else there, and the Plan and Simulate count the leads.
- Map health: a 0-100 score and a list of what to fix (no goal, unconnected pieces, dead ends, decisions without Yes/No, unreachable loops, an email, message or call that people reach without an opt-in, a thank-you page nothing leads to, missing descriptions or content).
- A number with no value of the person's own comes from a published benchmark where a verified one exists (`docs/benchmarks/research.json`), shown with its source; every other default rate and every default number of days is an example assumption. The app says which is which wherever a number appears, and a forecast is an estimate, never a promise.
- Interface language: English only.
- Undecided: importing a live page from its URL; benchmarks for YouTube and Google Display ads (the figures found are ranges with no stated method: too weak to start from).

## Brand Commitments

- Name: **Funnelplan**; the live copy is on GitHub Pages (no domain of its own yet).
- Design direction: black only (no theme switch), minimal, the look and speed of the floorplan code maps; no purple accents.
- License: AGPL-3.0-only (0.3.0 and earlier: MIT). Made by Alessio D'Aleo.

## Evidence on Hand

- Five starter maps drawn from the author's own FigJam work: acquisition system map, pre-launch growth engine, 3-phase launch plan, ad-to-booked-call journey, client delivery tracker (`src/templates.ts`).
- A real map drawn by Claude through the author's subscription (webinar funnel, 22 pieces, health 97) via `npm run try-map`.
- No users, testimonials or usage numbers exist yet: never invent them.
- Benchmarks are only the published figures marked verified in `docs/benchmarks/research.json`: never add one from memory.

## Product Principles

1. The journey comes first: every feature must help someone see, write or check the path a person takes, in order.
2. Claude is a collaborator inside the map: its chat sits in the panel beside the map, never in a separate window, and what Claude does lands on the cards, visibly and undoably.
3. Local and owned: no account, no cloud; the person's map is a file they keep.
4. Say what is assumed: example numbers and unverified claims are labelled, never dressed up as facts.
5. Free and open source: nothing on screen sells a paid plan.
