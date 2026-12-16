# Security

Funnelplan runs a small local server next to the app (`npm run dev` or `npm run preview`). It starts the Claude Code installed on your computer and reads and writes `~/.funnelplan/map.json` (the open map) and `~/.funnelplan/maps/` (every map you have made, one file each).

How it is guarded:

- It answers only this computer (loopback addresses), even if the server is started with `--host`.
- Requests must come from the app's own page: same origin and a custom header, so other websites cannot call it.
- Vite refuses requests for host names it does not know, which blocks DNS rebinding.
- Claude Code is started without a shell, with no tools and no settings, and the prompt goes through standard input.
- Request bodies are capped at 1 MB.
- A map's file is named by its id. An id is 4 to 24 lowercase letters and digits and is checked before it becomes a path, so a request cannot read, write or delete a file outside the maps folder.
- It fetches public web pages only when you start a website scan. Every address and every redirect is checked first, and an address on your own network is refused. Each request stops after 8 seconds and 2 MB, and follows 3 redirects at most.
- For a page that needs its scripts to show anything, the scan may start the Chrome or Edge on your computer, headless, with a temporary profile that is deleted after, and stops it after 20 seconds. `FUNNELPLAN_BROWSER` sets which browser it uses.

Don't expose the server through a tunnel (ngrok, cloudflared) added to Vite's `allowedHosts`: the tunnel's requests come from this computer, so the loopback check lets them through.

Share links carry the whole map, content included: anyone with a link can read that map.

## Reporting a problem

Please open a private security advisory on this repository (Security tab, "Report a vulnerability") rather than a public issue. Say what you found, how to reproduce it, and what it lets someone do.
