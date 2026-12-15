# Funnelplan documentation

| Guide | What's in it |
|---|---|
| [Getting started](getting-started.md) | Installing, your first map, connecting Claude, the Claude Code plugin, MCP setup without the plugin, updating and removing |
| [Using the map](using-the-map.md) | Every view, button, panel and shortcut |
| [How it works](how-it-works.md) | The local server, where maps are kept, the MCP server, how Claude runs, share links, and where the default numbers come from |
| [Privacy and security](privacy-and-security.md) | What runs where, what leaves your computer, and how the local server is guarded |
| [Is it safe to install?](is-it-safe.md) | Everything Funnelplan does on your computer: the network, the programs it starts, the files it writes |
| [Troubleshooting](troubleshooting.md) | Common problems and how to fix them |
| [Developing Funnelplan](development.md) | Repo layout, checks, making it yours, releasing a new version |

New here? Start with [Getting started](getting-started.md).

The commands in these guides are written for a POSIX shell (macOS and Linux terminals, Git Bash or WSL on Windows). Most are plain `npm`, `node` or `claude` commands that work the same in Windows PowerShell. Where they differ, set a variable for the session with `$env:FUNNELPLAN_HOME = "D:\maps"` instead of `export FUNNELPLAN_HOME=/path/to/maps`.
