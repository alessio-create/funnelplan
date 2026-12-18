// Which agent wrote it. An MCP client says who it is when it connects (initialize's clientInfo.name); agentOf turns that
// into one of the agents Funnelplan knows, and the MCP server (server/mcp.ts) puts it on every comment and sticky note it
// writes (`agent`; the server keeps its own record of them, server/store.ts, so the app's saves cannot claim one) and on
// the map it saves (Stored.agent).
// The app draws that agent's mark beside its name where a comment is listed, never on the map's cards. Tested in
// src/agents.test.ts.

export const AGENT_IDS = ['claude', 'codex', 'chatgpt', 'gemini', 'cursor', 'copilot', 'windsurf', 'other'] as const;
export type AgentId = typeof AGENT_IDS[number];
export const isAgent = (v: unknown): v is AgentId => AGENT_IDS.includes(v as AgentId);
/** What a saved `agent` may be: a short lowercase word. One this Funnelplan does not know (a newer one wrote it) is kept and reads as "other". */
export const AGENT_WORD = /^[a-z][a-z0-9-]{0,23}$/;

/** Each agent: its name as a comment shows it, who makes it, and the one letter a card shows for it (no logo on the map, and no two agents alike). */
export const AGENTS: Record<AgentId, { name: string; maker: string; letter: string }> = {
  claude: { name: 'Claude', maker: 'Anthropic', letter: 'C' },
  codex: { name: 'Codex', maker: 'OpenAI', letter: 'X' },
  chatgpt: { name: 'ChatGPT', maker: 'OpenAI', letter: 'O' },
  gemini: { name: 'Gemini', maker: 'Google', letter: 'G' },
  cursor: { name: 'Cursor', maker: 'Anysphere', letter: 'R' },
  copilot: { name: 'Copilot', maker: 'GitHub', letter: 'P' },
  windsurf: { name: 'Windsurf', maker: 'Windsurf', letter: 'W' },
  other: { name: 'Other agent', maker: '', letter: 'A' },
};

/**
 * The clientInfo.name each client sends, lowercased with every run of other characters made one "-". Verified by
 * running the client against a logging server: claude-code (Claude Code 2.1), codex-mcp-client (Codex CLI 0.154).
 * From the client's source: gemini-cli-mcp-client (Gemini CLI), "Visual Studio Code" (VS Code, its product name).
 * From the mcp-client-capabilities registry (apify), not run here: claude-ai (Claude.ai and Claude Desktop), ChatGPT,
 * Codex, cursor-vscode, github-copilot-developer (Copilot CLI, VS Code's Copilot harness), Windsurf, windsurf-client.
 */
const CLIENTS: [RegExp, AgentId][] = [
  [/^claude-(code|ai)$/, 'claude'],
  [/^(codex|codex-mcp-client)$/, 'codex'],
  [/^chatgpt$/, 'chatgpt'],
  [/^gemini-cli(-mcp-client)?$/, 'gemini'],
  [/^cursor(-vscode)?$/, 'cursor'],
  [/^(visual-studio-code(-insiders)?|github-copilot-developer)$/, 'copilot'],
  [/^windsurf(-client)?$/, 'windsurf'],
];

/** The agent behind an MCP client's name; "other" for a client Funnelplan does not know, or none said. */
export function agentOf(client?: string): AgentId {
  const n = (client ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return CLIENTS.find(([re]) => re.test(n))?.[1] ?? 'other';
}

/**
 * Who wrote a comment or a sticky note, the one place the app reads it: its own `agent` (one this Funnelplan does not
 * know reads as "other"), else the one legacy rule: before agents were told apart, `by: 'claude'` was the MCP server's
 * mark, and Claude the only agent. No `by` (or 'you') is the person: undefined.
 */
export function agentIn(x: { by?: string; agent?: string; imported?: boolean }): AgentId | undefined {
  if (x.imported) return undefined; // from elsewhere: named in words (authorName), never marked
  if (x.agent) return isAgent(x.agent) ? x.agent : 'other';
  return x.by === 'claude' ? 'claude' : undefined;
}

/**
 * Who it says wrote it, in words: the agent's name; "Imported · says Codex" for an agent's item on a map that came from
 * elsewhere (a share link, a file, a duplicate, another computer): its words were not checked on this computer, so it is
 * what the map says, never the agent speaking (shown muted, with no mark and no agent letter); else "You".
 */
export function authorName(x: { by?: string; agent?: string; imported?: boolean }): string {
  const a = agentIn({ by: x.by, agent: x.agent });
  return a ? (x.imported ? `Imported · says ${AGENTS[a].name}` : AGENTS[a].name) : 'You';
}
/** The one letter a card's avatar shows for it: the agent's, "·" for an imported item (no agent's letter), else "Y". */
export const authorLetter = (x: { by?: string; agent?: string; imported?: boolean }) => {
  const a = agentIn(x);
  return a ? AGENTS[a].letter : x.imported && agentIn({ by: x.by, agent: x.agent }) ? '·' : 'Y';
};

/** "Claude updated the map", "An agent updated the map": who made a save the app picks up. */
export const whoSaved = (agent?: string) => {
  const a = agentIn({ by: 'claude', agent });
  return a === 'other' ? 'An agent' : AGENTS[a!].name;
};

/** One MCP client that connected to this computer's Funnelplan, kept in ~/.funnelplan/agents.json (server/store.ts seeAgent). */
export interface AgentSeen { client: string; agent: AgentId; firstSeen: string; lastSeen: string }

/** How a person connects an agent to Funnelplan: the app it runs in, where the line goes, and the line. */
export interface ConnectHow { app: string; where: string; code: string }
const json = (servers: object) => JSON.stringify({ mcpServers: { funnelplan: servers } }, null, 2);
/**
 * Each agent's way to connect to the MCP server at `mcp` (this computer's path to server/mcp.ts), as its own docs say
 * (December 2026): Claude Code's and Codex CLI's from their `mcp add --help`; Gemini CLI geminicli.com/docs/tools/mcp-server;
 * Cursor cursor.com/docs/mcp; VS Code with Copilot code.visualstudio.com (MCP configuration reference, the portable
 * Copilot file); Windsurf docs.windsurf.com/windsurf/cascade/mcp. ChatGPT has none: it reaches only an MCP server on the
 * web (a URL or OpenAI's tunnel), and this one runs on this computer over stdio (the Agents panel says so).
 * `home`: the app's data folder when it was set (FUNNELPLAN_HOME), so the agent edits the same map: `-e` for Claude Code
 * and `--env` for Codex (their `mcp add --help`), an `env` key in the JSON forms.
 */
export function connectHow(agent: AgentId, mcp: string, home?: string): ConnectHow | null {
  const node = { command: 'node', args: [mcp], ...(home ? { env: { FUNNELPLAN_HOME: home } } : {}) };
  const set = (flag: string) => (home ? ` ${flag} "FUNNELPLAN_HOME=${home}"` : '');
  switch (agent) {
    case 'claude': return { app: 'Claude Code', where: 'Run once in a terminal: every Claude Code session gets it. The Funnelplan plugin adds the same server.', code: `claude mcp add funnelplan -s user${set('-e')} -- node "${mcp}"` };
    case 'codex': return { app: 'Codex CLI', where: 'Run once in a terminal: it goes in ~/.codex/config.toml.', code: `codex mcp add funnelplan${set('--env')} -- node "${mcp}"` };
    case 'gemini': return { app: 'Gemini CLI', where: 'Add to ~/.gemini/settings.json, keeping what is there.', code: json(node) };
    case 'cursor': return { app: 'Cursor', where: 'Add to ~/.cursor/mcp.json, keeping what is there.', code: json({ type: 'stdio', ...node }) };
    case 'copilot': return { app: 'VS Code with Copilot', where: 'Add to ~/.copilot/mcp-config.json (Copilot Global), keeping what is there.', code: json({ type: 'stdio', ...node, tools: ['*'] }) };
    case 'windsurf': return { app: 'Windsurf', where: 'Add to ~/.codeium/windsurf/mcp_config.json, keeping what is there.', code: json(node) };
    default: return null;
  }
}
