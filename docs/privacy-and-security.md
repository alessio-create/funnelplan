# Privacy and security

For everything Funnelplan does on your computer (the programs it starts, the files it writes, its dependencies), see [Is it safe to install?](is-it-safe.md).

## What runs where

| Part | Where it runs | What it sends |
|---|---|---|
| The app (Plan, Map, Feed, Simulate, Overview, exports) | your browser | nothing on its own |
| The local server (`server/bridge.ts`) | your computer, inside `npm run dev` or `npm run preview` | nothing on its own |
| Your maps | files in `~/.funnelplan/`, and the open map in the browser's storage | nothing |
| Claude in the app | a `claude -p` process on your computer, with your Claude Code sign-in | the request the app builds: your message, the app's instructions, and the parts of the map the request needs. It goes to Anthropic, like any other Claude Code request |
| The MCP server (`server/mcp.ts`) | your computer, started by Claude Code, talking over standard input and output | nothing. The Claude Code session that uses it talks to Anthropic as it always does |
| Live page preview | your browser | a request to the page address you typed, as any visit to that page |
| Start from a website | your computer: the local server, and for a page built in the browser, your Chrome or Edge, headless | requests to the public site you typed, as a visit. See [Start from a website](#start-from-a-website) |
| Share link | the link itself | nothing until someone opens it. See [Share links](#share-links) |
| Export | your browser saves a file | nothing. You decide who gets the file |

Funnelplan has no analytics, no telemetry and no accounts. The fonts (Inter and JetBrains Mono) and icons (Lucide) are bundled into the app, so the page loads nothing from the internet on its own. Links to source pages, to the README on GitHub and to your own page addresses open only when you click them.

## The local server

The server is a set of routes added to the Vite server that `npm run dev` and `npm run preview` start (see [How it works](how-it-works.md#the-local-server)).

- **Only this computer.** Every route checks that the request comes from a loopback address (`127.0.0.1` or `::1`). If you start the server with `--host`, other machines can load the page, but every route still refuses them.
  - A tunnel (ngrok, cloudflared) added to Vite's `allowedHosts` defeats this: its requests reach the server from this computer, so every route answers them. Don't expose the server that way.
- **Only the app's own page.** A request must carry the header `x-sitemap-studio: 1`, and its origin, if it has one, must be the server's own address. A web page elsewhere cannot send that header without a CORS preflight. Vite answers that preflight for pages on `localhost`, but the route then checks the origin of the real request and refuses any page but the app's own, so other websites cannot call it.
- **Known host names only.** Vite refuses requests for host names it does not know, which blocks DNS rebinding.
- **Small requests.** Request bodies are capped at 1 MB.
- **Map files stay in their folder.** A map's file is named by its id. An id is 4 to 24 lowercase letters and digits, and it is checked where it becomes a path, so a request cannot read, write or delete a file outside the maps folder.

## Claude

- Claude Code is started directly, never through a shell, so nothing in a prompt can be read as a command. The prompt goes in through standard input.
- It runs with **no tools** (`--tools ""`): it cannot read your files, run commands or browse. It only answers.
- It runs with **no settings and no MCP servers** (`--setting-sources ""`, `--strict-mcp-config`), in your system's temporary folder.
- **Nothing is saved** to your Claude Code history (`--no-session-persistence`).
- Funnelplan never sees or stores your credentials. Claude Code uses whatever it is signed in with.

The Chat switch turns Claude off for this browser. With it off, the app sends nothing to Claude.

## Start from a website

The local server reads the site you typed: its home page, its sitemap, up to five pages that matter and its Tag Manager containers.

- **One minute at most.** Each page gets 8 seconds, and the whole read 60. A slow site gives what was read by then, and the limits at the top of the list say the rest was left out.
- **Only public websites.** Every address, and every redirect, is checked first: an address on your own network (`localhost`, `192.168.…`, `10.…` and the like) is refused.
- **A page built in the browser** (little more than a script when it is fetched) is opened in the Chrome or Edge already on your computer: headless, with a new empty profile that is deleted after, for 20 seconds at most. Only an address that passed the check above is opened. That page's own scripts run in that browser as they do on any visit, so it can load what it loads (its analytics, its tags). The scan says which pages were opened this way. With no Chrome or Edge found, the page is read as it was fetched and the scan says so; set `FUNNELPLAN_BROWSER` to a browser's path to use one.
- **What the check covers.** The private-network check covers the server's own requests. The headless browser opens the page again like a normal visit, so the redirects and requests that page makes in the browser are not checked against it.
- **Draw a strategy with Claude** sends Claude what the scan found (the ticked findings with their proof, the page list with a short summary of each page read, the questions and the limits), like any other Claude request.

## Share links

A share link holds the whole map, content included, compressed after `#m=` in the link. No server stores it.

- **Anyone with the link can read the whole map.** Send it only to people who may see everything on it.
- The part after `#` is not sent to the website when the link is opened: the browser reads it. The website only serves the app.
- When the app runs on your computer, the link points at `https://alessio-create.github.io/funnelplan/`, a static copy of the app on GitHub Pages: it has no server of its own, so the map in the link is read by the browser and kept in that browser's storage. On any other address, it points at that address.

## What is kept in your browser

The browser's storage for the app's address holds the open map, the Display setting, whether Claude is on, and each map's chat. On a static copy with no local server, it also holds every map you made: those maps stay in that browser, so download the ones you care about as `.json`.

## Reporting a vulnerability

Please report security problems privately, as described in [SECURITY.md](../SECURITY.md), rather than in a public issue.
