# Is it safe to install?

An app you run from a clone, and a plugin for Claude Code, can run code on your computer, so it is worth asking. This page lists everything Funnelplan does, so you can check it against the code. The server side is five files in `server/`.

## What it has

- **npm dependencies.** The app needs 10 packages to run (React, React Flow, dagre, Lucide, the MCP TypeScript SDK, zod, html-to-image and two font packages) and 6 to build and check it (TypeScript, Vite and its React plugin, and type definitions). They are listed in `package.json` and pinned in `package-lock.json`. One package in the lockfile has an install script: `fsevents`, an optional build package that npm installs only on macOS.
- **One MCP server.** `server/mcp.ts`, started by Claude Code with `node` from your copy, either the plugin's folder or your clone. It is never downloaded at run time (no `npx`).
- **Four skills** in `skills/`: plain Markdown instructions for Claude.

## What it does not have

- **No hooks.** The plugin runs nothing automatically on Claude Code events.
- **No install scripts** of its own in `package.json`.
- **No `eval`** and no code loaded at run time.
- **No analytics, tracking or accounts.**

## The network

- **The local server** is the Vite server started by `npm run dev` or `npm run preview`. Its routes answer only requests from this computer that come from the app's own page. See [The local server](privacy-and-security.md#the-local-server).
- **The MCP server** talks to Claude Code over standard input and output. It opens no network port and sends nothing.
- **The app** loads nothing from the internet on its own: fonts and icons are bundled. It reaches the internet only when you act:
  - the live page preview loads the page address you typed;
  - links you click open in a new tab (source pages of the default numbers, the README on GitHub, your own page addresses);
  - share links point at `https://alessio-create.github.io/funnelplan/` (the copy on GitHub Pages) when you share from your computer. See [Share links](privacy-and-security.md#share-links).
  - **Start from a website** reads the public site you typed, from your computer. See [Start from a website](privacy-and-security.md#start-from-a-website).
- **Claude Code**, when the app starts it, talks to Anthropic as it always does, on your account.

## The programs it starts

| Program | When | Why |
|---|---|---|
| `claude --version` | when the app checks whether Claude Code is there | Showing **Claude** or **Not connected** next to Send |
| `claude -p …` | when you use Chat, Write or another Claude button | One Claude answer, with no tools, no settings, no MCP servers and no saved session |
| `node server/mcp.ts` | started by Claude Code, not by the app | The map tools |
| your Chrome or Edge, `--headless=new … --dump-dom <address>` | when **Start from a website** reads a page that is built in the browser | Reading the page as it shows. It runs headless, with a new empty profile in the temporary folder that is deleted after, and is stopped after 20 seconds. It is found at the usual install places, or at `FUNNELPLAN_BROWSER` |

Each program is started directly with its arguments, never through a shell. Which `claude` is used is described in [How it works](how-it-works.md#how-claude-runs-in-the-app).

## The files it writes

| File | Written by | When |
|---|---|---|
| `~/.funnelplan/map.json` | the local server and the MCP server | every save of the open map |
| `~/.funnelplan/maps/<id>.json` | the local server and the MCP server | every save of a map; deleted when you delete that map |
| `~/.funnelplan/agents.json` | the MCP server | each time an agent's client connects |
| `~/.funnelplan/agent-items.json` | the MCP server | each time an agent writes a comment or a sticky note: which one, where, and a hash of its words |
| a `.tmp` file next to each of them | the same | for a moment, while a file is written whole |
| `try-map.json` in the current folder | `npm run try-map` | only when you run it |
| a `funnelplan-render-…` folder in the temporary folder | the local server | while the browser reads a page for **Start from a website**; deleted when it ends |
| `src/benchmarks.ts` | `node scripts/pick-benchmarks.mjs` | only when you run it, to rebuild the default numbers |

A map file that is there but cannot be read for a moment is never saved over: the save is refused and the app sends it again. A map opened from a share link or a file never shows its comments and notes as an agent's own words: they read "Imported · says Codex", because nothing on this computer checked them.

Set `FUNNELPLAN_HOME` to put the map files somewhere other than `~/.funnelplan/`. The browser also keeps the open map, a few settings and each map's chat in its own storage (see [Privacy and security](privacy-and-security.md#what-is-kept-in-your-browser)).

Funnelplan never changes your code, your Claude Code settings or any file outside these.

## The honest limits

- The facts on this page are checked by reading the code. No test enforces them yet.
- An update brings whatever the newest version contains, for this app as for any other. Read the [changelog](../CHANGELOG.md) before you update, and the diff if you want to be sure.
- Claude requests go to Anthropic under your account, like any other Claude Code request. See [Privacy and security](privacy-and-security.md).

## Found something?

Please report it privately, as described in the [security policy](../SECURITY.md).
