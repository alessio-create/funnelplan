# Sitemap Studio

Map a customer journey or a funnel, plan its budget, its content and the pages it needs, write every step, check it and see how it converts. Then hand the pages to your vibe-coding tool. With Claude in the map.

![A customer journey in Sitemap Studio](docs/map.png)

Sitemap Studio is a free, open-source journey builder for the maps marketers and builders usually draw by hand in a whiteboard tool: acquisition systems, launch flows with yes/no branches, ad-to-call journeys, delivery checklists. Unlike a whiteboard, the map has an order, every step holds its real content, and the app tells you where the journey breaks.

**Try it:** [sitemapstudio.xyz](https://sitemapstudio.xyz) (Plan, Map, Feed, Simulate, share, export) · **Run it on your computer** for Claude.

## What it does

- **Plan.** One page for what the project is and what it must reach: the goal and how many people should get there in how many days, the topic, the audience, the niche. Under it, every channel that brings people in: give an ad its budget, an organic channel your followers (its posts are the ones on its calendar inside the plan's window, unless you type a number: yours wins), a list the people it reaches, and the row shows its views, its clicks, how many of them become leads, how many reach the goal and what each one costs, with the totals against your target. Write the strategy there, or let Claude draft it from the plan's own numbers.
- **A card is a channel.** An ad, social or content card is the channel itself, not a vague set of posts: its title is the channel ("Instagram", "Meta"), its kind line says whether the traffic is paid or organic ("Organic · Social", "Paid · Ad"). Posts belong to the organic channels: on a social or content card one small line says how many posts it has and when the next one goes out. A paid channel has a budget instead: its card shows the budget you typed for the plan's window ("€1,500 over 30 days"), nothing until you type one, and a double-click or Enter opens its row in the Plan. A label of your own ("Instagram reels") is kept as the card's description.
- **Organic and Paid, each in its frame.** On the map the organic channels sit in a quiet frame with a tab above it ("Organic", how many channels, "Open calendar": every organic channel on one calendar), and the paid ones in another ("Paid", how many channels, "Open budget": the Plan, on their rows), the way a website's pages do. Cards stay where you put them: channels of the same traffic share a frame when they are neighbours and nothing else stands between them, so a paid card between two organic ones makes three frames. Arrange puts the channels that feed the same step side by side.
- **The editorial calendar.** Open an organic channel (double-click its card, press Enter on it, or click its posts line) and its posts sit on their days: a month, Monday first, today marked, the plan's window tinted. Drag a post to another day, double-click a day to add one, open a post to write its hook, format, status, caption and live address. "All organic" lays every organic channel's posts on the one calendar, each with its channel's colour and name; a paid channel is never there. Claude writes a post from the map's goal, topic and audience, or proposes a whole schedule for the window as dashed posts you keep or discard. The posts inside the window are what the forecast counts. Arrows move between days, N adds a post, Delete removes one (it asks first), Esc goes back.
- **Numbers with their source.** Where you have no number of your own, the app starts from a published figure and names it: the cost of 1,000 views on Meta, LinkedIn and TikTok, the cost of a search click, the click rate of an ad, the views of a post by follower bracket, the conversion of a landing page, the click rate of an email, by industry where the source has one. A tag under each number opens the figure with its period, its region and its source page. Every other default is an example and says so in amber. Where nothing is published the field stays empty.
- **Map.** A dark canvas with 16 touchpoint types (ad, page, email, call, payment…), yes/no decisions, lanes, sticky notes and dashed loops back. Select a piece and its path lights up. The lines are drawn like a metro map, each in the colour of the card it leaves; they pass behind no card or note and go around the lanes they do not belong to, and Display sets how heavy they are. Cards keep their size at every zoom; text never spills out of them.
- **Build it by hand, fast.** Point at a card and the dot on the side its arrows leave by is a "+": click it (or press A with the card selected), pick what comes next, and the new card lands beside it, already connected, its name ready to be typed. The same menu opens wherever a step is added: a search field with the cursor in it, what usually follows that kind of card first, then every kind with its number key. Drag from any dot onto another card, anywhere on it, to draw an arrow; let it go on the empty canvas and the menu opens there, for a card at that spot. Point at an arrow for the "+" that puts a step between its two ends (the cards after it move along to make room), or select it and drag one of its ends to another card.
- **A brief for every map.** Set its goal (the outcome) and topic (what it is about) in Plan, with the audience next to them. Claude writes every step and every instruction from them.
- **How to do it.** Each step holds three short instructions for whoever carries it out, written by you or by Claude from the brief. They also travel in Copy as prompt.
- **The live page, inside the map.** Give a page or form its address and see the real page in the side panel, or in the Feed under the page's sections: the whole page as a miniature, and at real size, as a desktop or a phone, in one click.
- **One map for the pages, the ads and the emails.** Every page of a site is a card on the journey map, so the thank-you page sits between the landing page and the first email, joined to both by arrows like any other step. A site of more than one page gets a quiet outline with its name; dotted lines show which page hangs from which; the home card lists the site's four standard pages (404, privacy, cookies, terms) as chips. Arrange keeps each site together in a box of its own. A big site need not flood the journey: "Main pages" on its outline folds it to its entry page, the pages an arrow touches and the ones you marked to stay ("3 of 9 pages"), "All pages" brings the rest back, and Display has one switch for every site at once. Nothing is deleted: the other pages stay on the site board, in the Feed and in the file.
- **The site board.** Open the site (double-click any of its pages, or "Open site" on the outline) to see the same pages as a tree, each section drawn as a small mockup with its copy, visual notes and button. Add a section from the foot of any page card, open one with its expand icon, drag one by its grip to reorder. Under the tree sit the four standard pages every site has (404, privacy, cookies, terms), each starting from a short outline you make yours. It zooms and pans exactly as the map does (wheel, pinch, keys, any mouse button, minimap). It is a view of the map's own cards: a page added there is a card on the map, and undo covers both. The same chat opens there: describe the site and Claude plans its pages and sections.
- **Libraries of ready pages.** Start a site in one click from a project type (website, landing page, lead magnet, webinar, sales or VSL, quiz, booking funnel) and an industry (law firm, SaaS, coach, local business, e-commerce, agency): every page arrives with its sections, "+ Page" suggests what usually comes next, and each section says how to write it. A funnel arrives with its pages already joined by arrows in the order people meet them.
- **What fires here.** Each step can list what is tracked or triggered when someone gets there: a pixel event, a conversion, a contact saved in the CRM, an email sequence that starts. A thank-you page, a form, a payment and a booking suggest the usual ones in one tap. The card shows the first as a chip; it is a note for whoever builds it and changes no simulation number.
- **Copy as prompt.** Export the pages, in the order visitors reach them, with their sections and copy, where each one sits in its site and what fires on it, as a prompt to paste into Lovable, v0, Bolt or Cursor. Plan first, build once.
- **Feed.** The same map as an outline, in the order a person meets each piece: one way to its end before the next, the whole "If yes" way before the "If no" way, ways side by side grouped as "3 ways in". Pick a row and the step opens beside it, shown as what it is (an email with its subject and preview line, an ad with its headline and button, a page as its sections) and written in place, with Claude's Write in reach. Drag a row and the map follows: siblings trade places, any other step is taken out of its chain and put where you dropped it, the arrows rewired, as one undo step. Filter the outline to what is still to write.
- **Leads.** An email, a message or a call can only reach someone who left their contact. People become leads where they do: a form, a booking, a payment, a page with a form section, a thank-you page (the card says "Leads in"), or any step you switch on in its Simulation tab. An email that opens the journey, or one with the people it reaches typed in, is a list you already own: its people are leads from the start.
- **Health.** A structure score and a list of what to fix: no goal, pieces nobody reaches, dead ends, decisions missing a Yes or a No, an email, a message or a call that people can get to without an opt-in (it names the step they come from), a thank-you page nothing leads to. Content is counted on its own line ("0/14 written").
- **Simulate.** Send a crowd through the map: dots travel along the arrows, each step lets a share of people through, every card counts who reached it, red puffs show where people drop out. With a budget or posts in the plan the crowd is the people who clicked; with none, a number you choose. Every rate is yours, a published figure or an example, and says which. Whoever is not a lead stops at an email, a message or a call, and the readout counts the leads next to the people who convert.
- **Claude, on your computer.** "Chat" (or "/") opens a chat in the right panel, next to the map. Describe a strategy and Claude draws the map. Ask a question about it and Claude answers without touching anything. Ask for a change and it lands as one undo step, with a card that says what changed and an Undo. Ask for the words of a step and the draft waits in the chat until you keep it. Click a card while you chat and it becomes what you are talking about. Each step also has its own Write button, streamed in place.
- **Claude Code builds maps too (MCP).** 19 tools let a Claude Code session read and build the map; the open app shows each change within a second or two.
- **Keyboard first.** P, M, F and S switch between Plan, Map, Feed and Simulate, 1 to 0 add touchpoints, A adds the next step after the selected card (or on the selected arrow), D / L / N add a decision, lane or note, V / H switch between select and hand, "/" opens the chat, "." fits the whole map, in the Feed J and K (or the arrows) move between steps, Enter writes in the open one and Alt with an arrow moves it, Ctrl Z undoes, "?" lists every shortcut.
- **Every map is kept.** The menu under the map's name lists every map you have made, the most recently edited first: open any of them, rename it where it stands, duplicate it, download it as `.json` or delete it. A new map, a template, a drawing by Claude, a `.json` file and a share link each open as a map of their own: nothing replaces the map you had.
- **Share and export.** "Share" packs the whole map into a link (opening one adds it to your maps as a new map). Export PNG (2x), SVG or the map as `.json`.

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
| Plan, Map, Feed, Simulate, Health | yes | yes |
| Share links, Copy as prompt, PNG / SVG / JSON export | yes | yes |
| Claude draws, edits and writes | no | yes |
| Live sync with Claude Code (MCP) | no | yes |

`npm run build` makes a static site in `dist/` with everything in the left column. Claude needs the small local server that `npm run dev` (or `npm run preview`) starts.

## How Claude runs

Sitemap Studio starts the Claude Code that is already on your computer (`claude -p`), with no tools and no settings, and streams its answer into the map. It never sees or stores your credentials: Claude Code uses whatever it is signed in with, your Claude plan or an API key (`ANTHROPIC_API_KEY`), and usage counts there.

- The switch next to Send, in the chat, shows whether Claude Code was found. If it says "Not connected", install Claude Code and run `claude` once.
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

Tools: `get_map`, `new_map`, `set_brief`, `add_step`, `add_decision`, `update_step`, `plan_posts`, `write_content`, `add_comment`, `add_note`, `connect`, `disconnect`, `remove`, `arrange`, `check_map`, `get_site`, `plan_site`, `list_library`, `start_site`. Keep the app open (`npm run dev`) to watch the map change.

## Where the numbers come from

Every default number is copied from a published report, never estimated.

| Number | Source |
|---|---|
| Cost per 1,000 views of Meta ads | [Superads Facebook Ads Insights](https://www.superads.ai/facebook-ads-costs/cpm-cost-per-mille) |
| Click rate of Meta ads, by industry | [LocaliQ / WordStream Facebook Advertising Benchmarks 2026](https://localiq.com/blog/facebook-advertising-benchmarks/) |
| Cost per 1,000 views and click rate of LinkedIn ads | [ZenABM LinkedIn Ads Benchmarks](https://zenabm.com/blog/linkedin-ads-benchmarks-2026) |
| Cost per 1,000 views and click rate of TikTok ads | [Lebesgue TikTok Ads Benchmarks](https://lebesgue.io/questions/categories/tiktok-ads) (e-commerce data, no sample size stated) |
| Cost per click and click rate of search ads, by industry | [LocaliQ / WordStream Search Advertising Benchmarks 2026](https://localiq.com/blog/search-advertising-benchmarks/) |
| Views per post by followers: Instagram, TikTok, Facebook | [Socialinsider Social Media Video Statistics 2026](https://www.socialinsider.io/social-media-benchmarks/social-media-video-statistics) |
| Views per post by followers: LinkedIn (text posts) | [Socialinsider LinkedIn Benchmarks 2026](https://www.socialinsider.io/social-media-benchmarks/linkedin) |
| Conversion of a landing page, by industry | [Unbounce Conversion Benchmark Report 2024](https://unbounce.com/landing-pages/whats-a-good-conversion-rate/) |
| Click rate and open rate of an email, by industry | [MailerLite Email Marketing Benchmarks 2025](https://www.mailerlite.com/blog/compare-your-email-performance-metrics-industry-benchmarks) |

- The research behind them is `docs/benchmarks/research.json`: 359 entries, each with its page, its period, its region and whether it could be verified. Only verified entries are used.
- `scripts/pick-benchmarks.mjs` picks the rows and writes the table in `src/benchmarks.ts`. `node scripts/pick-benchmarks.mjs --table` prints every number with its source, and `--check` fails if the table and the research disagree (the tests run it).
- These are averages and medians of other people's campaigns, most of them in US dollars, some from sources that do not state their region. They are a place to start: type your own numbers as soon as you have them.
- There is no default for YouTube or Google Display ads (the figures found are ranges with no stated method: too weak to start from), for accounts under 1,000 or over 1,000,000 followers, or for the share of viewers who click from an organic post. Those fields stay empty, or use an example and say so.

## Where your map lives

- Every map you make is kept, one file each, in `~/.sitemap-studio/maps/` (`<id>.json`: the map with its name, its number of pieces and when it was last edited). The map menu lists them and opens any of them.
- `~/.sitemap-studio/map.json` is the open map: the one on screen, and the one Claude reads and edits through the MCP server. Opening another map writes that one there. Set `SITEMAP_STUDIO_HOME` to keep both somewhere else.
- The browser also autosaves the open map. On the hosted copy (no local server) the maps live in that browser's storage instead of files: they stay on that browser, so download the ones you care about as `.json`.
- The first time you run this version, the map you had open and the one "previous" map the app used to keep become the first two maps in the list.
- A share link carries the whole map, content included: anyone with the link can read it.

## Security

The local server only answers this computer, even when started with `--host`: requests must come from the app's own page (same origin plus a custom header), and Vite refuses unknown host names. Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Limits, said plainly

- One map is open at a time; the others wait in the map menu. Undo does not travel from one map to another.
- Maps are not synced between computers or browsers: move one with its `.json` file or a share link.
- The forecast is an estimate from published averages and your own numbers, not a promise. A rate with no published figure is an example assumption and is marked as one.
- Money is shown in the currency you pick; published figures are in US dollars and nothing is converted.
- Very long maps make long share links; use a `.json` file for those.
- English interface. Importing a live page from its URL is not built yet.

## Scripts

```bash
npm run dev                          # the app with Claude, http://localhost:5173
npm run check                        # tests
npm run build                        # type check + static build in dist/
npm run preview                      # serve the build, Claude included
npm run try-map -- "your strategy"   # draw a map with Claude from the terminal
node scripts/pick-benchmarks.mjs --table   # every default number with its source
```

## Make it yours

- Touchpoint icons and names: `src/nodes.tsx` (`KINDS`). Any piece can also take an emoji as its icon.
- Colors: `src/model.ts` (`COLORS`). Design rules: `DESIGN.md`.
- Templates: `src/templates.ts`. A template is a function that returns nodes and edges.
- Default numbers: add verified entries to `docs/benchmarks/research.json`, pick them in `scripts/pick-benchmarks.mjs` and run it to rewrite the table in `src/benchmarks.ts`.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Before a pull request: `npm run check` and `npx tsc` pass, and the change keeps the look in `DESIGN.md` (black only, flat, no purple).

## Credits

[React Flow](https://github.com/xyflow/xyflow) (MIT), [dagre](https://github.com/dagrejs/dagre) (MIT), [Lucide](https://lucide.dev) icons (ISC), [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (Apache-2.0), [html-to-image](https://github.com/bubkoo/html-to-image) (MIT), Inter and JetBrains Mono (SIL Open Font License). Platform names on cards belong to their owners.

## License

MIT. Made by Alessio D'Aleo.
