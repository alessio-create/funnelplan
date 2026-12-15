# Contributing

Thanks for helping. Funnelplan is small on purpose: a journey map, its Feed, its health check and its simulation, with Claude inside.

## Set up

```bash
npm install
npm run dev     # http://localhost:5173
```

Node 22.18 or later. Claude Code is only needed to try the Claude features.

## Before a pull request

- `npm run check` (tests) and `npx tsc` (types) pass.
- One change per pull request, with a line on why.
- The look follows `DESIGN.md`: black only, flat surfaces, hairline borders, no purple, cards that keep their size at every zoom.
- Logic with a branch or a loop gets a test next to it (`src/*.test.ts`, Node's built-in test runner).
- Never add a dependency for what a few lines can do.

## Where things are

The full layout, the checks and the release steps are in [Developing Funnelplan](docs/development.md).

- `src/App.tsx`: the editor (top bar, canvas, side panel, Claude bar).
- `src/nodes.tsx`: the cards. `src/Feed.tsx`, `src/Overview.tsx`, `src/Sim.tsx`: the other views.
- `src/flow.ts` (order, layout), `src/health.ts` (the health check), `src/sim.ts` (the simulation), `src/model.ts` (the map format).
- `server/`: the local bridge to Claude Code (`bridge.ts`, `claude.ts`), the shared map file (`store.ts`) and the MCP server (`mcp.ts`).
