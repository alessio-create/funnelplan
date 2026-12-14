# Security

Sitemap Studio runs a small local server next to the app (`npm run dev` or `npm run preview`). It starts the Claude Code installed on your computer and reads and writes `~/.sitemap-studio/map.json` (the open map) and `~/.sitemap-studio/maps/` (every map you have made, one file each).

How it is guarded:

- It answers only this computer (loopback addresses), even if the server is started with `--host`.
- Requests must come from the app's own page: same origin and a custom header, so other websites cannot call it.
- Vite refuses requests for host names it does not know, which blocks DNS rebinding.
- Claude Code is started without a shell, with no tools and no settings, and the prompt goes through standard input.
- Request bodies are capped at 1 MB.
- A map's file is named by its id. An id is 4 to 24 lowercase letters and digits and is checked before it becomes a path, so a request cannot read, write or delete a file outside the maps folder.

Share links carry the whole map, content included: anyone with a link can read that map.

## Reporting a problem

Please open a private security advisory on this repository (Security tab, "Report a vulnerability") rather than a public issue. Say what you found, how to reproduce it, and what it lets someone do.
