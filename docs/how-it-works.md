# How it works

```mermaid
flowchart LR
    app["The app<br/>in your browser"] <-- "/api/map, /api/maps" --> server["Local server<br/>(Vite, npm run dev)"]
    server <--> files["~/.funnelplan/<br/>map.json, maps/"]
    app -- "/api/claude" --> server
    server -- "claude -p, no tools" --> claude["Claude Code<br/>on your computer"]
    app -- "/api/scan" --> server
    server -- "public pages only" --> web["The website<br/>you typed"]
    mcp["MCP server<br/>server/mcp.ts"] <--> files
    cc["A Claude Code session"] <--> mcp
```

Funnelplan has three parts: the app in your browser, a small local server next to it, and an MCP server that Claude Code can start. They share one folder of map files.

## The app

A React page (React Flow for the canvas, dagre for Arrange). Everything you see, the Plan, the Structure check, the simulation and the exports, is worked out in your browser. Fonts and icons are bundled into the app.

## The local server

`npm run dev` (or `npm run preview`) starts Vite, which serves the app on http://localhost:5173. `server/bridge.ts` adds a few routes to that same server:

| Route | What it does |
|---|---|
| `GET`, `PUT /api/map` | Reads and saves the open map (`map.json`) |
| `GET /api/maps` | Lists every map you made |
| `GET`, `PUT`, `DELETE /api/maps/<id>` | Reads, saves or deletes one map |
| `GET /api/claude/status` | Whether Claude Code was found, and its version |
| `GET /api/agents` | The agents that connected to the MCP server, this computer's path to it, and the data folder when `FUNNELPLAN_HOME` is set (the Agents panel) |
| `POST /api/claude` | Runs one Claude turn and streams the answer back |
| `POST /api/scan` | Reads a public website for **Start from a website** and answers what its pages prove (see [Start from a website](privacy-and-security.md#start-from-a-website)) |

Each route answers only requests from this computer that come from the app's own page. See [The local server](privacy-and-security.md#the-local-server) for how.

`npm run build` makes a static copy in `dist/` with no server. That copy works without Claude, and keeps its maps in the browser's storage instead of files.

## Where your maps are kept

| Path | What it holds |
|---|---|
| `~/.funnelplan/maps/<id>.json` | Every map you made, one file each: the map with its name, its number of pieces and when it was last edited |
| `~/.funnelplan/map.json` | The open map: the one on screen, and the one Claude reads and edits through the MCP server. Opening another map writes that one here |
| `~/.funnelplan/agents.json` | Each MCP client that connected: its name, the agent it is, when it was first and last seen (the 50 most recent). Only a record: a missing or broken file reads as none |
| `~/.funnelplan/agent-items.json` | What each agent wrote through the MCP server: each comment and sticky note's id, its map, its card, the agent and a hash of its words. Only the MCP server writes it, and it never leaves this computer |

- Set `FUNNELPLAN_HOME` to keep both somewhere else.
- Before the name Funnelplan the folder was `~/.sitemap-studio`. A computer that has it, and no `~/.funnelplan`, keeps using it.
- A map's file is named by its id: 4 to 24 lowercase letters and digits, checked before it becomes a path.
- Each save writes the whole file to a temporary file first, then renames it, so a half-written file is never read.
- The app and Claude take turns: each read, check and save of `map.json` holds a lock (`map.lock` beside it), so a change made by one while the other is saving waits a few milliseconds instead of being lost. A lock left by a process that stopped mid-save is taken after 10 seconds.
- The browser also keeps a copy of the open map, the Display setting, the Claude switch and each map's chat in its own storage.
- The first time you run 0.2.0, the map you had open and the one "previous" map the app used to keep become the first two maps in the list.

## The MCP server

`server/mcp.ts` is a Model Context Protocol server that runs over standard input and output. Claude Code starts it with `node`, from the plugin or from your clone (see [Getting started](getting-started.md#add-the-mcp-server-without-the-plugin)). It reads and writes the same `map.json`, and every save records whether the app or Claude made it.

The open app checks `map.json` every 1.5 seconds and shows Claude's changes ("Claude updated the map"). If you and Claude change the map at the same moment, Claude's version wins and the app reloads it. Keep the app open (`npm run dev`) to watch the map change.

### Which agent wrote it

Any MCP client can start the server: Claude Code, Codex CLI, Gemini CLI, Cursor, VS Code with Copilot, Windsurf. A client says its name when it connects (`clientInfo.name`), and `src/agents.ts` turns it into an agent:

| Client name | Agent |
|---|---|
| `claude-code`, `claude-ai` | Claude |
| `codex-mcp-client`, `Codex` | Codex |
| `ChatGPT` | ChatGPT |
| `gemini-cli-mcp-client` | Gemini |
| `cursor-vscode` | Cursor |
| `Visual Studio Code`, `github-copilot-developer` | Copilot |
| `Windsurf`, `windsurf-client` | Windsurf |
| anything else | Other agent |

- Each save says which agent made it (`map.json`'s `agent`), and the app's message names it: "Codex updated the map".
- A comment or a sticky note an agent leaves carries `by: "claude"` (the MCP server's mark from before agents were told apart) and `agent`, and the MCP server notes it in `agent-items.json`: its map, its card (a note: the note itself), the agent and a SHA-256 hash of its words as the map keeps them (2000 characters at most, the limit the MCP tools take). The map itself carries no proof.
- When the app saves a map (`PUT /api/map` or `/api/maps/<id>`), it is checked, under the map's lock, against one map: the one on this computer with that id (`map.json`, or its file in `maps/`). The map is new to this computer (a share link, a file, a duplicate, your own share opened again, another computer): every claim on it is imported, whatever the record says. Otherwise a comment or note that claims an agent stays as it is when the map on disk holds it on that card with those words (a save already checked it: the agent's own, an imported one, or one from before the record); else it is the agent's when the record has it on that map, on that card, with those words, so one deleted and brought back with Undo is the agent's again; else it is yours (moved, copied, rewritten, or a claim the app makes). `PUT /api/map` answers with the map as saved, so the screen shows who each comment is by without a reload, and the undo steps take the same names (only where the words are the ones saved).
- A map file that is there but cannot be read (another program holding it for a moment, as Windows does while the MCP server replaces it) is never taken for "no map": the save is refused with an error and the app sends it again two seconds later. Only a file that does not exist is new.
- A rewritten sticky note is yours, not "edited by you": once its words are yours, a name on it would say the agent wrote words it did not. Moved or recoloured, a note keeps its agent.
- An imported comment or note reads "Imported · says Codex", in muted words, with no logo and no agent letter ("·" on a card): its words were not checked on this computer, so it is what the map says, never the agent speaking. A map opened from a share link or a `.json` file is marked so as it opens, in the app on the web too, where no server checks anything. Deleted and brought back with Undo after a save, it comes back as yours (there is no record to bring it back from).
- This guards against the app posing as an agent. A program that can write to `~/.funnelplan` (an agent with file access included) can still write `map.json` or `agent-items.json` directly: the data folder is yours, and what runs as you can change it.
- A comment or note from before carries `by: "claude"` and nothing else: it reads as Claude's. An agent this version does not know (a newer Funnelplan wrote it) is kept as written and reads as "Other agent".
- A share link carries each comment's and note's author (`by`, `agent`) as the map shows it, never `agent-items.json` or `agents.json`: opened (on another computer or this one), its agents' items read as imported.
- Each client is noted in `agents.json` as it connects. The Agents panel (map menu) reads it: an agent shows as connected once it has started the server, with when it was last seen.

A client could give another client's name: the name is what the client says it is.

The 19 tools:

| Tool | What it does |
|---|---|
| `get_map` | Reads the open map: every piece in reading order with its id, type, platform, description and whether its content is written, plus every arrow |
| `new_map` | Starts a new, empty map and opens it. The map that was open stays in your maps |
| `set_brief` | Sets the brief and the plan: goal, topic, audience, niche, window, target and strategy |
| `add_step` | Adds a card |
| `add_decision` | Adds a yes/no decision |
| `update_step` | Changes a card: title, description, type, platform, colour, sections, what fires, whether it makes leads, its reach, or its whole calendar |
| `plan_posts` | Lays posts on the calendar of an organic channel |
| `write_content` | Writes a card's content: the email, ad copy, script or post |
| `add_comment` | Leaves a comment on a card, signed as Claude |
| `add_note` | Puts a sticky note on the canvas, signed as Claude |
| `connect` | Draws an arrow from one piece to another |
| `disconnect` | Removes the arrow between two pieces |
| `remove` | Deletes a piece and its arrows |
| `arrange` | Lays the whole map out again, left to right or top to bottom |
| `check_map` | Runs the Structure check (the Overview) |
| `get_site` | Reads the website a page or form card belongs to |
| `plan_site` | Plans that website's pages and sections |
| `list_library` | Lists the library of project types, industries and page kinds |
| `start_site` | Starts a website from the library |

The plugin also adds four skills (`journey-map`, `site-plan`, `email-sequence`, `map-review`) in `skills/`. They tell Claude how to use these tools for a journey, a site, an email sequence or a review.

## How Claude runs in the app

When you use Chat, Write, or any other Claude button, the app sends the request to `POST /api/claude`. The server then starts the Claude Code CLI on your computer (`server/claude.ts`):

```
claude -p --output-format stream-json --verbose --include-partial-messages
       --tools "" --system-prompt <the app's prompt> --setting-sources ""
       --strict-mcp-config --no-session-persistence
```

- **No tools:** Claude cannot read files, run commands or browse. It only answers.
- **No settings and no MCP servers:** your Claude Code settings and MCP servers are not loaded for these requests.
- **No saved session:** nothing is added to your Claude Code history.
- It runs in your system's temporary folder, started directly (never through a shell), and the request goes in through standard input.
- The answer streams back into the app as it is written. Stopping a request stops the process.

Funnelplan never sees or stores your credentials. Claude Code uses whatever it is signed in with, your Claude plan or an API key (`ANTHROPIC_API_KEY`), and usage counts there.

To find Claude Code, the server tries, in order: `CLAUDE_BIN`, the npm install on Windows (`%APPDATA%\npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe`), `~/.local/bin/claude`, `~/.claude/local/claude`, and then `claude` on your PATH.

`npm run try-map -- "your strategy"` draws a map with Claude from the terminal, the same way the app does, checks it and saves it to `try-map.json`.

## Share links

**Share** packs the whole map, content included, into the link itself: the map is compressed and put after `#m=`. No server stores it. Opening a link adds the map to your maps as a new map. Nothing is replaced.

- When the app runs on your computer (`localhost`), the link is built on `https://alessio-create.github.io/funnelplan/`, the copy of the app on GitHub Pages, so the person you send it to does not need to install anything. That copy is rebuilt from `main` on every merge.
- On any other address, such as your own static copy, the link is built on that address.
- Anyone with the link can read the whole map.
- Very long maps make long links. Use the `.json` file for those.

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

## Limits

- One map is open at a time; the others wait in the map menu. Undo does not travel from one map to another.
- Maps are not synced between computers or browsers: move one with its `.json` file or a share link.
- The forecast is an estimate from published averages and your own numbers, not a promise. A rate with no published figure is an example and is marked as one.
- Money is shown in the currency you pick. Published figures are in US dollars, and nothing is converted.
- The interface is in English.
- **Start from a website** reads what a site proves (channels, tags, forms, pages), not the words on its pages: a page card it makes has no sections or copy yet.
