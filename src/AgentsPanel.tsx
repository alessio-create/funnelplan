// The Agents panel, opened from the map menu: every agent Funnelplan knows with its mark, whether it has connected to
// this computer's MCP server (~/.funnelplan/agents.json, written by server/mcp.ts as a client connects) and the line that
// connects it, with this computer's real path to server/mcp.ts (GET /api/agents, server/bridge.ts). Nothing here changes
// any agent's settings: the person copies the line and runs it.
import { useEffect, useState } from 'react';
import { Bot, ChevronRight, X } from 'lucide-react';
import { asModal } from './Bar.tsx';
import { CopyButton } from './Chat.tsx';
import { AgentMark } from './agentMarks.tsx';
import { AGENTS, connectHow, type AgentId, type AgentSeen } from './agents.ts';
import { ago } from './mapLibrary.ts';
import './agents.css';

/** The order of the rows: the agents most people have, then the one that cannot connect. */
const ROWS: AgentId[] = ['claude', 'codex', 'gemini', 'cursor', 'copilot', 'windsurf', 'chatgpt'];

/** What /api/agents answers: the clients that connected, the MCP server's path, the data folder when it was set. */
type Known = { agents: AgentSeen[]; mcp: string; home?: string };

export async function readAgentsApi(): Promise<Known> {
  const r = await fetch('/api/agents', { headers: { 'x-sitemap-studio': '1' } });
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error('no server');
  return r.json();
}

function Status({ seen }: { seen: AgentSeen[] }) {
  const last = seen[0];
  if (!last) return <span className="ag-status">Not connected</span>;
  // Green while it was seen in the last hour (DESIGN.md: green is connected now); before that a grey dot, the time says when.
  const at = Date.parse(last.lastSeen);
  return (
    <span className={`ag-status on${Date.now() - at < 3_600_000 ? ' now' : ''}`} title={seen.map((s) => `${s.client}: first seen ${new Date(s.firstSeen).toLocaleString('en-GB')}`).join('\n')}>
      <i aria-hidden="true" />Connected · {ago(at)}
    </span>
  );
}

/** The map menu's way in: the marks of the agents that connected, and how many. */
export function AgentsEntry({ onOpen }: { onOpen: () => void }) {
  const [seen, setSeen] = useState<AgentId[]>([]);
  // The agents Funnelplan knows first, "other" last: its bot is the row's own icon.
  useEffect(() => { readAgentsApi().then((k) => setSeen([...new Set(k.agents.map((a) => a.agent))].sort((a, b) => Number(a === 'other') - Number(b === 'other'))), () => {}); }, []);
  return (
    <button className="pop-item agents-open" aria-haspopup="dialog" onClick={onOpen}>
      <span className="pop-icon"><Bot size={16} /></span>
      <span className="pop-text"><b>Agents</b><small>{seen.length ? `${seen.length} connected to this computer` : 'Connect Claude Code, Codex, Gemini…'}</small></span>
      {seen.length > 0 && <span className="ag-marks" aria-hidden="true">{seen.slice(0, 3).map((a) => <AgentMark key={a} agent={a} size={13} />)}{seen.length > 3 && <i>+{seen.length - 3}</i>}</span>}
      <ChevronRight size={15} aria-hidden="true" />
    </button>
  );
}

export default function AgentsPanel({ onClose }: { onClose: () => void }) {
  const [known, setKnown] = useState<Known | null | 'off'>(null);
  useEffect(() => { readAgentsApi().then(setKnown, () => setKnown('off')); }, []);
  const on = known && known !== 'off' ? known : null;
  const seen = on?.agents ?? [];
  const mcp = on?.mcp ?? '<path to funnelplan>/server/mcp.ts';
  const others = seen.filter((s) => s.agent === 'other');

  return (
    <dialog ref={asModal} className="modal-back" aria-labelledby="agents-title" onClose={onClose} onClick={onClose}>
      <div className="modal agents" onClick={(e) => e.stopPropagation()}>
        <h2 id="agents-title">Agents<span className="spacer" /><button className="ghost icon small" aria-label="Close" onClick={onClose}><X size={15} /></button></h2>
        <p>Agents read and change the open map through Funnelplan's MCP server on this computer. Their comments and notes carry their name, and in a step's notes their mark. Connect one with its line below: it shows as connected once it has started the server.</p>
        {known === 'off' && <p className="ag-off">Funnelplan on this computer did not answer, so who connected is not known. Start it with npm run dev.</p>}
        <ul className="ag-list" aria-busy={known === null}>
          {ROWS.map((id) => {
            const how = connectHow(id, mcp, on?.home);
            const mine = seen.filter((s) => s.agent === id);
            return (
              <li key={id} className="ag-row" data-agent={id}>
                <span className="ag-mark"><AgentMark agent={id} size={18} /></span>
                <span className="ag-who"><b>{how?.app ?? AGENTS[id].name}</b><small>{AGENTS[id].maker}</small></span>
                {id === 'chatgpt' && !mine.length ? <span className="ag-status">Needs a server on the web</span> : <Status seen={mine} />}
                {how ? (
                  <details className="ag-how">
                    <summary><ChevronRight size={14} aria-hidden="true" />How to connect</summary>
                    <p>{how.where}</p>
                    <div className="ag-code"><pre><code>{how.code}</code></pre><CopyButton text={how.code} /></div>
                  </details>
                ) : (
                  <p className="ag-note">ChatGPT connects only to an MCP server on the web (an https address, or OpenAI's tunnel to one). Funnelplan's runs on this computer, so ChatGPT cannot reach it. For OpenAI's models here, connect Codex.</p>
                )}
              </li>
            );
          })}
          {others.map((s) => (
            <li key={s.client} className="ag-row" data-agent="other">
              <span className="ag-mark"><AgentMark agent="other" size={18} /></span>
              <span className="ag-who"><b>{s.client}</b><small>Other agent</small></span>
              <Status seen={[s]} />
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
