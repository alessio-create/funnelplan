# Getting started

## What you need

- **[Node.js](https://nodejs.org) 22.18 or later, and npm.** The MCP server and the tests run TypeScript directly, which needs this version. Check with `node --version`.
- **For the Claude features only: [Claude Code](https://code.claude.com/docs/en/overview)**, installed and signed in. Run `claude` once in a terminal and sign in. Plan, Map, Feed, Simulate, Overview, share links and every export work without it.

## Run the app

```bash
git clone https://github.com/alessio-create/funnelplan.git
cd funnelplan
npm install
npm run dev
```

Open http://localhost:5173. `npm run dev` starts the app and the small local server that saves your maps and talks to Claude Code. Keep it running while you work.

`npm run build` then `npm run preview` serves a built copy with the same local server.

## Make your first map

An empty map opens on four choices:

- **Open an example:** a journey from ad to booked call, 16 pieces to look at and change.
- **Describe it to Claude:** write a few sentences about the funnel and Claude draws the map. Needs Claude Code (see below).
- **Start from a website:** type an address (yours or a competitor's) and tick what its pages prove; that becomes the map. See [Start from a website](using-the-map.md#start-from-a-website).
- **Start from scratch:** adds the start card. The "+" on a card adds each next step.

From there:

1. In **Plan** (`P`), set the goal, how many people should reach it in how many days, the topic and the audience, then add the channels that bring people in.
2. On the **Map** (`M`), add the steps people meet, in order. Point at a card and click the "+" on its side, or press `A` with the card selected.
3. In the **Feed** (`F`), write each step: the email, the ad, the page's sections.
4. Open the **Overview** (`O`, the Structure score in the top bar) for what to fix, and run **Simulate** (`S`) to see where people drop out.

Every view and shortcut is in [Using the map](using-the-map.md).

## Connect Claude

Funnelplan uses the Claude Code installed on your computer. There is no API key to paste and no sign-in inside the app.

1. Install [Claude Code](https://code.claude.com/docs/en/overview) and run `claude` once to sign in.
2. Start the app with `npm run dev` and open **Chat** (`/`).
3. The switch next to Send shows **Claude** when Claude Code was found. **Not connected** means it was not: see [Troubleshooting](troubleshooting.md#the-chat-says-not-connected). **Claude off** means the switch is off.

On Windows, the app looks for `claude.exe` from the npm and native installers. Installed another way (pnpm, Volta, Scoop)? Set `CLAUDE_BIN` to the full path of `claude.exe` before `npm run dev`.

## Add the Claude Code plugin

The plugin gives a Claude Code session the map tools (the MCP server) and four skills that guide the work. In a terminal:

```bash
claude plugin marketplace add alessio-create/funnelplan
claude plugin install funnelplan@funnelplan
```

The first command adds this repository as a plugin source. The second installs the plugin. Start a new Claude Code session afterwards: plugins load when a session starts.

| Skill | Ask for it like this |
|---|---|
| `journey-map` | "Map the funnel of my webinar in Funnelplan" |
| `site-plan` | "Plan the pages of a law firm website for the landing page card" |
| `email-sequence` | "How many emails after the sign-up? Write the first three" |
| `map-review` | "Check my funnel: what is missing?" |

The skills work on the map the app has open. Keep the app running (`npm run dev`) to watch the map change. Claude Code installs the plugin's npm packages when it installs the plugin. If the map tools do not start on your computer, use the MCP setup below from your clone instead.

## Add the MCP server without the plugin

### Claude Code, in this folder

The repo ships a `.mcp.json`. Open Claude Code in your clone, approve the `funnelplan` server once, and ask:

> Draw the customer journey of my webinar funnel in Funnelplan.

### Claude Code, from anywhere

```bash
claude mcp add funnelplan -- node /absolute/path/to/funnelplan/server/mcp.ts
```

### Claude Desktop

In `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "funnelplan": { "command": "node", "args": ["/absolute/path/to/funnelplan/server/mcp.ts"] }
  }
}
```

In Claude Desktop chat, the plugin's skills load but its local map tools do not. Use Claude Code, or Cowork on the same computer.

The 19 tools are listed in [How it works](how-it-works.md#the-mcp-server).

## Update

In your clone:

```bash
git pull
npm install
```

Then restart `npm run dev`. To update the plugin:

```bash
claude plugin update funnelplan@funnelplan
```

Updates apply in your next Claude Code session. See the [changelog](../CHANGELOG.md) for what changed.

## Remove it

```bash
claude plugin uninstall funnelplan@funnelplan
```

Then delete your clone. Your maps stay in `~/.funnelplan/` (or in `FUNNELPLAN_HOME`, if you set it) until you delete that folder too. Download the maps you want to keep as `.json` first.
