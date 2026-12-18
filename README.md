<div align="center">

<img src=".claude-plugin/icon.png" alt="Funnelplan icon" height="88">

# Funnelplan

**Map a funnel, write every step, and see where it breaks.**

Funnelplan turns a customer journey into a map you can plan, write, check and simulate, with Claude in the map. It runs on your computer, and the pages you plan go to your vibe-coding tool as one prompt.

[![Check](https://img.shields.io/github/actions/workflow/status/alessio-create/funnelplan/check.yml?branch=main&style=flat-square&label=check)](https://github.com/alessio-create/funnelplan/actions/workflows/check.yml)
[![Version](https://img.shields.io/github/package-json/v/alessio-create/funnelplan?style=flat-square&color=111)](CHANGELOG.md)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-111?style=flat-square)](LICENSE)
[![Node 22.18+](https://img.shields.io/badge/node-%E2%89%A522.18-111?style=flat-square)](https://nodejs.org)
[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-D97757?style=flat-square)](#install)

[Try it in your browser](https://alessio-create.github.io/funnelplan/) · [Install](#install) · [Quick start](#quick-start) · [Features](#features) · [See it in action](#see-it-in-action) · [How it works](#how-it-works) · [Docs](docs/README.md) · [FAQ](#faq)

<img src="docs/images/hero.png" alt="A customer journey mapped in Funnelplan" width="100%">

</div>

<p align="center">
  <img src="docs/images/demo.gif" alt="A short tour of Funnelplan: read calendly.com, Claude draws the funnel with Found and Proposed steps, a Google Ads budget in the Plan with its source, and Simulate" width="100%">
</p>
<p align="center"><sub>A short tour: read a website, let Claude draw the funnel, give a channel a budget, and simulate it.</sub></p>

## Why Funnelplan?

Marketers and builders usually draw acquisition systems, launch flows, ad-to-call journeys and delivery checklists by hand in a whiteboard tool. A whiteboard has no order, the boxes hold no real content, and nothing tells you where the journey breaks.

In Funnelplan the map has an order, every step holds its real words, and the app tells you what is missing.

- **Start from what is live:** read your own site or a competitor's, and the map starts from what its pages prove, each finding with its proof.
- **Plan first:** set the goal, the budget per channel and the posts, and see how many people should get there and what each one costs.
- **Write in place:** every email, ad, post and page section is written on its step, by you or by Claude.
- **Check it:** the Overview (`O`) scores the structure and finds dead ends, missing answers and emails that reach people who never opted in. Simulate shows where people drop out.
- **Build once:** Copy as prompt sends the pages, in order, with their sections and copy, to Lovable, v0, Bolt or Cursor.

## Features

<table>
<tr>
<td width="50%" valign="top">

**Plan**<br>
The goal, how many people should reach it in how many days, the topic, the audience and the niche. Under it, every channel with its budget, posts or list, and the views, clicks, leads and cost per result it brings, against your target.

</td>
<td width="50%" valign="top">

**Numbers with their source**<br>
Where you have no number of your own, the app starts from a published figure and names it: its period, its region and its source page. Every other default is an example and says so. Where nothing is published, the field stays empty.

</td>
</tr>
<tr>
<td valign="top">

**Map**<br>
A dark canvas with 16 touchpoint types, yes/no decisions, lanes, sticky notes and dashed loops back. Lines run like a metro map, around cards and lanes. Cards keep their size at every zoom.

</td>
<td valign="top">

**Build it by hand, fast**<br>
The "+" on a card adds the next step, already connected. Drag from a dot to draw an arrow, drop it on the empty canvas to add a step there, or use the "+" on an arrow to put a step between two cards.

</td>
</tr>
<tr>
<td valign="top">

**Channels and the editorial calendar**<br>
A card is the channel itself, paid or organic, each kind in its own frame. Every organic channel has a calendar of posts, and the posts inside the plan's window are what the forecast counts.

</td>
<td valign="top">

**Sites and pages**<br>
Every page of a site is a card on the journey. Open the site board to see the pages as a tree, each section as a small mockup, and start a site from a library of project types and industries.

</td>
</tr>
<tr>
<td valign="top">

**Feed**<br>
The same map as an outline, in the order a person meets each piece. Pick a row and the step opens beside it, shown as what it is and written in place. Drag a row and the map follows.

</td>
<td valign="top">

**Structure and leads**<br>
A structure score and a list of what to fix: no goal, pieces nobody reaches, dead ends, decisions missing a Yes or a No, and an email, message or call people reach without leaving their contact.

</td>
</tr>
<tr>
<td valign="top">

**Simulate**<br>
Send a crowd through the map: dots travel along the arrows, every card counts who reached it, and red puffs show where people drop out. Runs are kept, and a what-if changes one step for one run.

</td>
<td valign="top">

**Claude in the map**<br>
Describe a strategy and Claude draws the map. Ask a question, ask for a change (one undo step), or ask for the words of a step. Claude runs through the Claude Code already on your computer.

</td>
</tr>
<tr>
<td valign="top">

**Claude Code builds maps too**<br>
19 MCP tools let a Claude Code session read and build the map you have open, and the app shows each change within a second or two. The plugin adds four skills. Codex, Gemini CLI, Cursor, Copilot and Windsurf connect too: **Agents** in the map menu gives each one's line, and their notes carry their name and logo.

</td>
<td valign="top">

**Every map is kept**<br>
Every map you make is kept on your computer. Share a map as a link, copy its pages as a prompt, or export it as PNG (2x), SVG or `.json`.

</td>
</tr>
<tr>
<td colspan="2" valign="top">

**Start from a website**<br>
Type the address of your own site or a competitor's. Funnelplan reads its pages and lists what it finds (social profiles, ad tags, forms, booking links, chats, a shop), each with its proof. Tick what to keep and it builds the map, or ask Claude to draw a whole strategy from it. Its cards carry a **Found**, **Said** or **Proposed** tag, so you can tell what the site proves, what you confirmed, and what Claude added.

</td>
</tr>
</table>

Plus a keyboard for everything (press `?` in the app), "What fires here" on each step (pixel events, conversions, CRM contacts, email sequences), the live page inside the map, and automatic steps. Every view, button and shortcut is in [Using the map](docs/using-the-map.md).

## See it in action

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/images/scan.png" alt="Start from a website: what calendly.com proves, each finding with its link and the pages it was seen on">
<p><b>Start from a website.</b> What a site proves, each finding with its proof.</p>
</td>
<td width="50%" valign="top">
<img src="docs/images/found.png" alt="A map drawn from calendly.com: cards tagged Found where the site proves them and Proposed where Claude added them">
<p><b>Found and Proposed.</b> Each card says whether the site proves it or Claude added it.</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/map.png" alt="A journey map with channels, pages, emails and a goal joined by metro-style lines">
<p><b>Map.</b> Channels, pages, emails and decisions, in the order people meet them.</p>
</td>
<td width="50%" valign="top">
<img src="docs/images/panel.png" alt="The side panel of a step with its Content, Flow, Numbers and Style tabs">
<p><b>Side panel.</b> Every step's content, arrows, numbers and look, in one place.</p>
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/images/feed.png" alt="The Feed: an outline of the journey on the left and the open step written in place on the right">
<p><b>Feed.</b> The journey as an outline, with each step written where you read it.</p>
</td>
<td valign="top">
<img src="docs/images/plan.png" alt="The Plan view: the project, one row per channel with views, clicks and cost, and the totals">
<p><b>Plan.</b> Goal, channels, budgets and totals against the target.</p>
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/images/simulate.png" alt="Simulate: dots moving along the arrows and each card counting the people who reached it">
<p><b>Simulate.</b> A crowd moves through the map and shows where people leave.</p>
</td>
<td valign="top">
<img src="docs/images/site.png" alt="The site board: pages in a tree, each section drawn as a small mockup">
<p><b>Site board.</b> The pages of a site as a tree, each section as a mockup.</p>
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/images/calendar.png" alt="The editorial calendar of an organic channel: a month with posts on their days">
<p><b>Calendar.</b> The posts of an organic channel on their days.</p>
</td>
<td valign="top">
<img src="docs/images/chat.png" alt="The chat in the right panel, with a change Claude made to the map and its Undo">
<p><b>Chat.</b> Ask Claude about the map, change it, or get the words of a step.</p>
</td>
</tr>
</table>

## Install

You need [Node.js 22.18 or later](https://nodejs.org) (the MCP server and the tests run TypeScript directly) and npm. For the Claude features only, you also need [Claude Code](https://code.claude.com/docs/en/overview) installed and signed in: run `claude` once in a terminal. Everything else works without it.

### Run the app from a clone

```bash
git clone https://github.com/alessio-create/funnelplan.git
cd funnelplan
npm install
npm run dev        # http://localhost:5173
```

### Add it to Claude Code (optional)

The plugin gives Claude Code the map tools and four skills that guide the work. In a terminal:

```bash
claude plugin marketplace add alessio-create/funnelplan
claude plugin install funnelplan@funnelplan
```

Start a new Claude Code session afterwards. The skills work on the map the app has open, so keep the app running (`npm run dev`) to watch it change. More in [Getting started](docs/getting-started.md).

Other agents use the same MCP server. Open **Agents** in the map menu: it lists Claude Code, Codex CLI, Gemini CLI, Cursor, VS Code with Copilot and Windsurf, each with the line that connects it on this computer, and whether it has connected. ChatGPT cannot connect: it reaches only MCP servers on the web, and this one runs on your computer.

| Skill | Ask for it like this |
|---|---|
| `journey-map` | "Map the funnel of my webinar in Funnelplan" |
| `site-plan` | "Plan the pages of a law firm website for the landing page card" |
| `email-sequence` | "How many emails after the sign-up? Write the first three" |
| `map-review` | "Check my funnel: what is missing?" |

## Quick start

1. Run `npm run dev` in your clone and open http://localhost:5173.
2. The first screen offers four choices: **Open an example**, **Describe it to Claude** (Claude draws the map from a few sentences), **Start from a website** (the map starts from what a site proves), or **Start from scratch**.
3. Set the goal and the channels in **Plan** (`P`), build the steps on the **Map** (`M`), write them in the **Feed** (`F`), and run **Simulate** (`S`).
4. Open **Chat** (`/`) and ask, for example:
   > Where do people drop out, and what would you change first?
5. When the pages are ready, **Export → Copy as prompt** and paste it into your vibe-coding tool.

### Where it runs

| | A static build (`npm run build`) | On your computer (`npm run dev`) |
|---|---|---|
| Plan, Map, Feed, Simulate, Overview | yes | yes |
| Share links, Copy as prompt, PNG / SVG / JSON export | yes | yes |
| Claude draws, edits and writes | no | yes |
| Live sync with Claude Code (MCP) | no | yes |
| Where your maps are kept | that browser's storage | files in `~/.funnelplan/` |

`npm run build` makes a static site in `dist/` with everything in the left column. Claude needs the small local server that `npm run dev` (or `npm run preview`) starts. The copy at [alessio-create.github.io/funnelplan](https://alessio-create.github.io/funnelplan/) is that static site, rebuilt from `main` on every merge: try it there, and it is where share links open.

## How it works

```mermaid
flowchart LR
    app["The app<br/>in your browser"] <-- "/api/map, /api/maps" --> server["Local server<br/>(Vite, npm run dev)"]
    server <--> files["~/.funnelplan/<br/>map.json, maps/"]
    app -- "/api/claude" --> server
    server -- "claude -p, no tools" --> claude["Claude Code<br/>on your computer"]
    mcp["MCP server<br/>server/mcp.ts"] <--> files
    cc["A Claude Code session"] <--> mcp
```

- The app is a React page. A small server, mounted on the Vite dev and preview servers, saves the open map to `~/.funnelplan/map.json` and every map to `~/.funnelplan/maps/`.
- For Claude, the server starts the Claude Code CLI already on your computer (`claude -p`) with no tools, no settings and no MCP servers, and streams the answer into the map. It never sees your credentials: Claude Code uses whatever it is signed in with, and usage counts there.
- The MCP server (`server/mcp.ts`) lets a Claude Code session read and edit the same `map.json`. The open app checks the file every 1.5 seconds and shows Claude's changes.

Details, including where the default numbers come from, in [How it works](docs/how-it-works.md).

## Privacy

- The app, its server and your maps all live on your computer. The server only answers requests from this computer, and only from the app's own page.
- No analytics or tracking. The fonts and icons are bundled, so the page loads nothing from the internet on its own.
- Claude requests go through your own Claude Code, to Anthropic, on your account.
- The live page preview loads the address you type, from your browser.
- A share link carries the whole map, content included: anyone with the link can read it.

More in [Privacy and security](docs/privacy-and-security.md) and [Is it safe to install?](docs/is-it-safe.md).

## Documentation

| | |
|---|---|
| [Getting started](docs/getting-started.md) | Install, first map, Claude, the plugin, MCP setup, updating and removing |
| [Using the map](docs/using-the-map.md) | Every view, button and shortcut |
| [How it works](docs/how-it-works.md) | The local server, the map files, the MCP server, Claude, share links, the default numbers |
| [Privacy and security](docs/privacy-and-security.md) | What runs where, and what leaves your computer |
| [Is it safe to install?](docs/is-it-safe.md) | Everything Funnelplan does on your computer |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and fixes |
| [Developing Funnelplan](docs/development.md) | Repo layout, checks, making it yours, releases |

## FAQ

<details>
<summary><b>Do I need Claude to use it?</b></summary>

No. Plan, Map, Feed, Simulate, Overview, share links and every export work without it. Claude draws, edits and writes only when Claude Code is installed and signed in on the same computer.
</details>

<details>
<summary><b>Does it cost anything?</b></summary>

Funnelplan is free and open source under the GNU AGPL 3.0. Claude requests run through your own Claude Code, so they count against your Claude plan or your API key, like any other Claude Code use.
</details>

<details>
<summary><b>Where are my maps?</b></summary>

On your computer, one file per map in `~/.funnelplan/maps/`, with the open map in `~/.funnelplan/map.json`. Set `FUNNELPLAN_HOME` to keep them somewhere else. Maps are not synced between computers or browsers: move one with its `.json` file or a share link.
</details>

<details>
<summary><b>Where do the default numbers come from?</b></summary>

Every default number is copied from a published report, never estimated, and each one names its source in the app. They are averages and medians of other people's campaigns, most of them in US dollars, so type your own numbers as soon as you have them. The full list is in [How it works](docs/how-it-works.md#where-the-numbers-come-from).
</details>

<details>
<summary><b>Is the forecast a promise?</b></summary>

No. It is an estimate from published averages and your own numbers. A rate with no published figure is an example and is marked as one. Money is shown in the currency you pick, and nothing is converted.
</details>

<details>
<summary><b>Can I send a map to someone?</b></summary>

Yes: **Share** packs the whole map into a link, and opening one adds it to the other person's maps as a new map. Very long maps make long links, so use the `.json` file for those. See [Share links](docs/how-it-works.md#share-links) for where a link opens.
</details>

<details>
<summary><b>Does it work in Claude Desktop?</b></summary>

The MCP server can be added to Claude Desktop (see [Getting started](docs/getting-started.md#claude-desktop)). In Claude Desktop chat, the plugin's skills load but its local map tools do not: use Claude Code, or Cowork on the same computer.
</details>

<details>
<summary><b>What is not built yet?</b></summary>

One map is open at a time, and undo does not travel from one map to another. The interface is in English. **Start from a website** reads what a site proves, not the words on its pages: the page cards it makes have no sections or copy yet.
</details>

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and [Developing Funnelplan](docs/development.md). Before a pull request, `npx tsc` and `npm run check` pass, and the change keeps the look in `DESIGN.md`.

## License

[GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). Copyright (c) 2026 Alessio D'Aleo.

You may use, copy, change and share Funnelplan. If you share a changed version, or run one for other people over a network (a website, a hosted service), you must offer them its full source code under the same license. Version 0.3.0 and earlier were released under the MIT license, and those copies stay under it.

Built with [React Flow](https://github.com/xyflow/xyflow) (MIT), [dagre](https://github.com/dagrejs/dagre) (MIT), [Lucide](https://lucide.dev) icons (ISC), the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (Apache-2.0), [html-to-image](https://github.com/bubkoo/html-to-image) (MIT), and Inter and JetBrains Mono (SIL Open Font License). Platform names on cards belong to their owners. Agent logos come from [Simple Icons](https://simpleicons.org) (CC0) and are their owners' trademarks, shown only to name the agent.
