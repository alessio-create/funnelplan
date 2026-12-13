# Sitemap Studio

Map a customer journey or a funnel, plan the pages it needs, write every step, check it and see how it converts. Then hand the pages to your vibe-coding tool. With Claude in the map.

![A customer journey in Sitemap Studio](docs/map.png)

Sitemap Studio is a free, open-source journey builder for the maps marketers and builders usually draw by hand in a whiteboard tool: acquisition systems, launch flows with yes/no branches, ad-to-call journeys, delivery checklists. Unlike a whiteboard, the map has an order, every step holds its real content, and the app tells you where the journey breaks.

**Try it:** [sitemapstudio.xyz](https://sitemapstudio.xyz) (map, Feed, Simulate, share, export) · **Run it on your computer** for Claude.

## What it does

- **Map.** A dark canvas with 16 touchpoint types (ad, page, email, call, payment…), yes/no decisions, lanes, sticky notes and dashed loops back. Select a piece and its path lights up. Cards keep their size at every zoom; text never spills out of them.
- **A brief for every map.** Set its goal (the outcome) and topic (what it is about, for whom) in the Map menu. Claude writes every step and every instruction from them.
- **How to do it.** Each step holds three short instructions for whoever carries it out, written by you or by Claude from the brief. They also travel in Copy as prompt.
- **The live page, inside the map.** Give a page or form its address and see the real page in the side panel, or inline as you scroll the Feed.
- **One map for the pages, the ads and the emails.** Every page of a site is a card on the journey map, so the thank-you page sits between the landing page and the first email, joined to both by arrows like any other step. A site of more than one page gets a quiet outline with its name; dotted lines show which page hangs from which; the home card lists its standard pages (404, privacy, cookies, terms) as chips. Arrange keeps each site together in a box of its own.
- **The site board.** Open the site (double-click any of its pages, or "Open site" on the outline) to see the same pages as a tree, each section drawn as a small mockup with its copy, visual notes and button, and the standard pages in a tray. It is a view of the map's own cards: a page added there is a card on the map, and undo covers both. Claude plans the pages and sections from a sentence.
- **Libraries of ready pages.** Start a site in one click from a project type (website, landing page, lead magnet, webinar, sales or VSL, quiz, booking funnel) and an industry (law firm, SaaS, coach, local business, e-commerce, agency): every page arrives with its sections, "+ Page" suggests what usually comes next, and each section says how to write it. A funnel arrives with its pages already joined by arrows in the order people meet them.
- **What fires here.** Each step can list what is tracked or triggered when someone gets there: a pixel event, a conversion, a contact saved in the CRM, an email sequence that starts. A thank-you page, a form, a payment and a booking suggest the usual ones in one tap. The card shows the first as a chip; it is a note for whoever builds it and changes no simulation number.
- **Copy as prompt.** Export the pages, in the order visitors reach them, with their sections and copy, where each one sits in its site and what fires on it, as a prompt to paste into Lovable, v0, Bolt or Cursor. Plan first, build once.
- **Feed.** The same map as a numbered list in the order a person meets each piece. A decision splits into its two ways, "If yes" and "If no". Write the real content of every step there: the email, the ad, the page.
- **Health.** A structure score and a list of what to fix: no goal, pieces nobody reaches, dead ends, decisions missing a Yes or a No. Content is counted on its own line ("0/14 written").
- **Simulate.** Send a crowd through the map: dots travel along the arrows, each step lets a share of people through, every card counts who reached it, red puffs show where people drop out. The rates are example assumptions, not benchmarks, and the app says so; set your own on each step.
- **Claude, on your computer.** Describe a strategy and Claude draws the map. Ask for a change and it edits it. Select a step and Claude writes it, streamed in place.
- **Claude Code builds maps too (MCP).** 18 tools let a Claude Code session read and build the map; the open app shows each change within a second or two.
- **Keyboard first.** 1 to 0 add touchpoints, D / L / N add a decision, lane or note, V / H switch between select and hand, "/" asks Claude, "." fits the whole map, Ctrl Z undoes, "?" lists every shortcut.
- **Share and export.** "Share" packs the whole map into a link (opening it asks before replacing your map). Export PNG (2x), SVG or the map as `.json`.

## Requirements

- **Node.js 22.18 or later** (the MCP server and the tests run TypeScript directly) and npm.
- **For the Claude features only:** [Claude Code](https://code.claude.com/docs/en/overview) installed and signed in. Run `claude` once in a terminal and sign in. Everything else works without it.

## Quick start

```bash
git clone https://github.com/alessio-create/sitemap-studio.git
cd sitemap-studio
npm install
npm run dev        # http://localhost:5173
```

The first screen offers an example map, a map drawn by Claude from your description, or an empty start.

| | Hosted (sitemapstudio.xyz) | On your computer (`npm run dev`) |
|---|---|---|
| Map, Feed, Simulate, Health | yes | yes |
| Share links, Copy as prompt, PNG / SVG / JSON export | yes | yes |
| Claude draws, edits and writes | no | yes |
| Live sync with Claude Code (MCP) | no | yes |

`npm run build` makes a static site in `dist/` with everything in the left column. Claude needs the small local server that `npm run dev` (or `npm run preview`) starts.

## How Claude runs

Sitemap Studio starts the Claude Code that is already on your computer (`claude -p`), with no tools and no settings, and streams its answer into the map. It never sees or stores your credentials: Claude Code uses whatever it is signed in with, your Claude plan or an API key (`ANTHROPIC_API_KEY`), and usage counts there.

- The switch in the Claude bar shows whether Claude Code was found. If it says "Not connected", install Claude Code and run `claude` once.
- Windows: the app looks for `claude.exe` from the npm and native installers. Installed another way (pnpm, Volta, Scoop)? Set `CLAUDE_BIN` to the full path of `claude.exe`.

## The Claude Code plugin

Install Sitemap Studio as a plugin and Claude Code gets the map tools plus four skills that guide the work:

```
/plugin install sitemap-studio --marketplace alessio-create/sitemap-studio
```

(or, from a terminal: `claude plugin marketplace add alessio-create/sitemap-studio`, then `claude plugin install sitemap-studio@sitemap-studio`)

| Skill | Ask for it like this |
|---|---|
| `journey-map` | "Map the funnel of my webinar in Sitemap Studio" |
| `site-plan` | "Plan the pages of a law firm website for the landing page card" |
| `email-sequence` | "How many emails after the sign-up? Write the first three" |
| `map-review` | "Check my funnel: what is missing?" |

The skills work on the map the app has open: keep Sitemap Studio running (`npm run dev`) to watch it change. Claude Code installs the plugin's npm packages itself; if that step fails on your machine, clone the repo and use the MCP setup below. In Claude Desktop chat the skills load but the local map tools do not: use Claude Code, or Cowork on the same computer.

## Claude Code and Claude Desktop (MCP)

The repo ships a `.mcp.json`: open Claude Code in this folder, approve the `sitemap-studio` server once, and ask "draw the customer journey of my webinar funnel in Sitemap Studio". From anywhere else:

```bash
claude mcp add sitemap-studio -- node /absolute/path/to/sitemap-studio/server/mcp.ts
```

Claude Desktop, in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "sitemap-studio": { "command": "node", "args": ["/absolute/path/to/sitemap-studio/server/mcp.ts"] }
  }
}
```

Tools: `get_map`, `new_map`, `set_brief`, `add_step`, `add_decision`, `update_step`, `write_content`, `add_comment`, `add_note`, `connect`, `disconnect`, `remove`, `arrange`, `check_map`, `get_site`, `plan_site`, `list_library`, `start_site`. Keep the app open (`npm run dev`) to watch the map change.

## Where your map lives

- In the browser (autosaved) and in `~/.sitemap-studio/map.json`, the one map the app and Claude share. Set `SITEMAP_STUDIO_HOME` to keep it somewhere else.
- One map at a time: opening a template or a shared link keeps the map you had as "Bring back the previous map" in the Map menu. Save maps you want to keep as `.json` files.
- A share link carries the whole map, content included: anyone with the link can read it.

## Security

The local server only answers this computer, even when started with `--host`: requests must come from the app's own page (same origin plus a custom header), and Vite refuses unknown host names. Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Limits, said plainly

- One map at a time (plus the previous one).
- Simulation rates are example assumptions until sourced benchmarks exist.
- Very long maps make long share links; use a `.json` file for those.
- English interface. Importing a live page from its URL is not built yet.

## Scripts

```bash
npm run dev                          # the app with Claude, http://localhost:5173
npm run check                        # tests
npm run build                        # type check + static build in dist/
npm run preview                      # serve the build, Claude included
npm run try-map -- "your strategy"   # draw a map with Claude from the terminal
```

## Make it yours

- Touchpoint icons and names: `src/nodes.tsx` (`KINDS`). Any piece can also take an emoji as its icon.
- Colors: `src/model.ts` (`COLORS`). Design rules: `DESIGN.md`.
- Templates: `src/templates.ts`. A template is a function that returns nodes and edges.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Before a pull request: `npm run check` and `npx tsc` pass, and the change keeps the look in `DESIGN.md` (black only, flat, no purple).

## Credits

[React Flow](https://github.com/xyflow/xyflow) (MIT), [dagre](https://github.com/dagrejs/dagre) (MIT), [Lucide](https://lucide.dev) icons (ISC), [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (Apache-2.0), [html-to-image](https://github.com/bubkoo/html-to-image) (MIT), Inter and JetBrains Mono (SIL Open Font License). Platform names on cards belong to their owners.

## License

MIT. Made by Alessio D'Aleo.
