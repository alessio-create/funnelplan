# Troubleshooting

### Something fails on an older Node
Funnelplan needs Node.js 22.18 or later, because the MCP server and the tests run TypeScript directly. Check with `node --version` and update from [nodejs.org](https://nodejs.org).

### The chat says "Not connected"
The app could not find Claude Code on this computer.
1. Install [Claude Code](https://code.claude.com/docs/en/overview).
2. Run `claude` once in a terminal and sign in.
3. Reload the app.

On Windows, the app looks for `claude.exe` from the npm and native installers. If you installed Claude Code another way (pnpm, Volta, Scoop), set `CLAUDE_BIN` to the full path of `claude.exe`, then start the app again:

```powershell
$env:CLAUDE_BIN = "C:\path\to\claude.exe"; npm run dev
```

On macOS or Linux:

```bash
CLAUDE_BIN=/path/to/claude npm run dev
```

### The chat says "Claude off"
The switch next to Send is off. Turn it on. The setting is kept per browser.

### "Claude works when you run Funnelplan on your computer"
You opened a static copy (a `dist/` build, or a hosted copy) with no local server. Claude needs the server that `npm run dev` or `npm run preview` starts. See [Getting started](getting-started.md#run-the-app).

### "The request to Claude did not go through"
The local server stopped. Start `npm run dev` again and reload the page.

### Claude answers with an error
The message comes from Claude Code. The usual causes are a sign-in that expired (run `claude` and sign in again) or a usage limit on your plan. Run `claude -p "hello"` in a terminal to see the same error outside the app.

### Changes from Claude Code do not show in the app
- Keep the app open with `npm run dev`. The app checks the map file every 1.5 seconds.
- The MCP server and the app must use the same folder. If you set `FUNNELPLAN_HOME` for one, set it for the other.
- Check that the server is connected: run `/mcp` in your Claude Code session and look for `funnelplan`.

### The plugin's map tools do not start
Claude Code installs the plugin's npm packages when it installs the plugin. If that failed on your computer, clone the repo, run `npm install`, and add the MCP server from your clone (see [Getting started](getting-started.md#add-the-mcp-server-without-the-plugin)).

### The skills do not show up
Plugins load when a session starts, so start a new one after installing. Check that it is installed and enabled:

```bash
claude plugin list
```

In Claude Desktop chat, the skills load but the local map tools do not. Use Claude Code, or Cowork on the same computer.

### A share link opens an older app
Share links built on your computer point at `https://sitemapstudio.xyz/`, which still serves an older version of the app. Send the map's `.json` file instead (**Export → Map file**), and open it with **New map → Open a .json**.

### "This share link is broken"
The link was cut short, often by a chat app or an email client. Very long maps make long links: send the `.json` file instead.

### The live page preview is blank
Many sites refuse to be shown inside another page. Use **Open in a new tab** instead. The preview is only a view: nothing on the map depends on it.

### My maps are gone
- On your computer, every map is a file in `~/.funnelplan/maps/` (or in `FUNNELPLAN_HOME`, if you set it). Check that the app was started with the same setting.
- On a static copy with no local server, maps live in that browser's storage. Another browser, a private window or cleared site data will not have them.

### Port 5173 is in use
Vite moves to the next free port and prints the address it uses. Open that one.

### Still stuck?
[Open an issue](https://github.com/alessio-create/funnelplan/issues/new/choose) with what you did, what happened, your Node version and your operating system. Please leave out anything private from your maps.
