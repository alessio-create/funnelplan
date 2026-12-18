# Developing Funnelplan

## Repo layout

```
.claude-plugin/
  plugin.json        the plugin: name, version, author, where its MCP server is
  marketplace.json   this repo as its own one-plugin marketplace
  mcp.json           the plugin's MCP server: node server/mcp.ts
  icon.png
.mcp.json            the MCP server for a Claude Code session opened in this folder
skills/              the four plugin skills: journey-map, site-plan, email-sequence, map-review
server/
  bridge.ts          the local server's routes, mounted on Vite (/api/map, /api/maps, /api/claude, /api/scan)
  claude.ts          finds and runs the Claude Code CLI
  store.ts           map.json and the maps/ folder in ~/.funnelplan; agents.json and agent-items.json (what agents wrote: vouch)
  mcp.ts             the MCP server and its 19 tools
  scan.ts            Start from a website: fetches a public site, or opens it in a local headless browser
src/
  App.tsx            the editor: top bar, canvas, floating bar, side panel, chat, keyboard
  Bar.tsx            the floating bar, its buttons, popovers and zoom tools
  nodes.tsx          the cards, frames and site outlines
  Edge.tsx           the lines between cards
  Plan.tsx, Feed.tsx, Sim.tsx, Site.tsx, Calendar.tsx, Overview.tsx, Chat.tsx
                     the other views and panels
  StepEditor.tsx     a step's content, brief, fires and notes
  SiteScan.tsx       the Start from a website dialog
  model.ts           the map format and its rules
  flow.ts            reading order, layout, frames, inserting and moving steps
  health.ts          the Structure check (the Overview)
  sim.ts             the simulation
  studio.ts          every request to Claude and how its answers are read
  scan.ts            what a website's pages prove: its channels, tags, forms, pages and questions
  fromSite.ts        a map, or the request for a strategy, from a website scan
  benchmarks.ts      the default numbers (written by scripts/pick-benchmarks.mjs)
  library.ts         the library of page kinds, project types and industries
  templates.ts       the example maps
  share.ts           share links
  agents.ts          which agent an MCP client is, who wrote a comment or note, the connect lines
  agentMarks.tsx     the agents' logos (Simple Icons, CC0), the one place they live
  AgentsPanel.tsx    the Agents panel, from the map menu
  mapLibrary.ts      every map you made: files through the server, or browser storage
  *.test.ts          the tests, next to the code they check
scripts/pick-benchmarks.mjs   picks the default numbers from docs/benchmarks/research.json
tools/try-map.ts              draws a map with Claude from the terminal
docs/                         these guides; docs/benchmarks/research.json, the research behind the numbers
DESIGN.md                     the design system
PRODUCT.md                    who it is for and what it is
```

## Run it

```bash
npm install
npm run dev        # the app with Claude, http://localhost:5173
```

Node 22.18 or later. Claude Code is only needed to try the Claude features.

## Checks

```bash
npx tsc            # types
npm run check      # tests
```

Both must pass before a pull request. GitHub runs them on every push and pull request (`.github/workflows/check.yml`, Node 24), followed by `npx vite build`.

- The tests use Node's built-in test runner (`node --test "src/**/*.test.ts"`), so there is nothing extra to install. They run the TypeScript files directly.
- `src/release.test.ts` checks that `package.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, the MCP server in `server/mcp.ts` and the top release heading in `CHANGELOG.md` name the same version.
- `src/benchmarks.test.ts` runs `node scripts/pick-benchmarks.mjs --check`, which fails if `src/benchmarks.ts` and the research disagree.
- Logic with a branch or a loop gets a test next to it.

## Try your working copy in Claude Code

Point Claude Code at your clone instead of GitHub:

```bash
claude plugin marketplace add /path/to/funnelplan
claude plugin install funnelplan@funnelplan
```

Or skip the plugin and open Claude Code in your clone: the repo's `.mcp.json` starts `server/mcp.ts` from there. Keep `npm run dev` running to watch the map change.

## Other scripts

```bash
npm run build                              # type check + static build in dist/
npm run preview                            # serve the build, Claude included
npm run try-map -- "your strategy"         # draw a map with Claude from the terminal
node scripts/pick-benchmarks.mjs --table   # every default number with its source
node scripts/pick-benchmarks.mjs --check   # the table matches the research
```

## Make it yours

- Touchpoint icons and names: `src/nodes.tsx` (`KINDS`). Any piece can also take an emoji as its icon.
- Colours: `src/model.ts` (`COLORS`). Design rules: `DESIGN.md`.
- Templates: `src/templates.ts`. A template is a function that returns nodes and edges.
- Default numbers: add verified entries to `docs/benchmarks/research.json`, pick them in `scripts/pick-benchmarks.mjs` and run it to rewrite the table in `src/benchmarks.ts`.

## Guidelines

- **Never add a dependency** for what a few lines can do. A new dependency needs a reason in its pull request.
- **The look follows `DESIGN.md`:** black only, flat surfaces, hairline borders, no purple, cards that keep their size at every zoom.
- **Plain words in the interface.** Short sentences, and no em dash in any text the app shows.
- **Numbers come from a source.** A default number is a published figure with its source, or an example that says so. Never an estimate.
- **One change per pull request**, with a line on why.

## Maintaining

### Versions and the changelog

- Versions follow [semantic versioning](https://semver.org). Before 1.0:
  - a patch (0.2.x) for fixes and small improvements;
  - a minor version (0.x.0) for new features, or anything that changes what people install or run.
- Plugin users only receive an update when the version changes.
- Every change people will notice adds a line under `## Unreleased` at the top of `CHANGELOG.md`, in plain language, starting with a bold summary and ending with its pull request number.

### Releasing

1. On an up-to-date `main`, run the checks and validate the plugin:
   ```bash
   npx tsc
   npm run check
   claude plugin validate .
   ```
2. Bump `version` in `package.json` (and `package-lock.json`), `.claude-plugin/plugin.json`, the plugin's entry in `.claude-plugin/marketplace.json` and the `McpServer` in `server/mcp.ts`.
3. Rename `## Unreleased` in `CHANGELOG.md` to `## X.Y.Z (YYYY-MM-DD)`, and add a new empty `## Unreleased` above it.
4. Run `npm run check` again: `src/release.test.ts` fails if any of the versions disagree.
5. Commit as `Funnelplan X.Y.Z: <one-line headline>` and push `main`.
6. Tag the release and push the tag:
   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
7. On GitHub, publish a release from the tag, titled `Funnelplan X.Y.Z`, with that version's changelog section as its notes.
8. Reply on every issue and pull request the release fixes: what changed, the version, and how to get it (`claude plugin update funnelplan@funnelplan`, or `git pull` in a clone).

### Issues and pull requests

- Label each issue (`bug`, `enhancement`, `question`).
- Ask for the shape of a problem, never for private maps or client content.
- Security reports go through [SECURITY.md](../SECURITY.md), privately. Don't discuss them in public issues until a fix is released.
