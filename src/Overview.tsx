import { useReactFlow } from '@xyflow/react';
import { Activity, Gauge, X } from 'lucide-react';
import { COLORS, stepText, takesContent, type AppEdge, type AppNode } from './model.ts';
import type { Health } from './health.ts';
import { KINDS, KindChip, pad } from './nodes.tsx';
import { platformOf } from './platforms.ts';

/** good / mid / bad. A map with a structural problem (a dead end, a decision missing a way…) is never "good". */
const grade = (h: Health) => {
  if (h.score === null) return null;
  const structural = h.issues.some((i) => !i.content && i.level !== 'low');
  return h.score < 60 ? 'bad' : h.score < 85 || structural ? 'mid' : 'good';
};
const SEVERITY = { high: 'Serious', medium: 'Structural', low: 'Small' } as const;
export const healthTone = (h: Health) => {
  const g = grade(h);
  return g === null ? 'var(--muted)' : g === 'good' ? COLORS.green : g === 'mid' ? COLORS.yellow : COLORS.red;
};
// "Ready to share" needs both: a sound structure and at least half the steps written.
export const verdict = (h: Health) =>
  h.score === null ? 'A board, not a journey'
    : grade(h) === 'bad' ? 'Needs work'
    : grade(h) === 'mid' ? 'Worth a pass'
    : h.content.total && h.content.written * 2 < h.content.total ? 'Well drawn, still to write'
    : 'Ready to share';

type Props = {
  name: string; description: string; goal: string; topic: string; health: Health; nodes: AppNode[]; simOn: boolean;
  onPick: (id: string) => void; onSim: () => void; onClose: () => void;
};

/** The strategy at a glance: what is on the map, how sound it is, and what to fix first. */
export default function Overview({ name, description, goal, topic, health, nodes, simOn, onPick, onSim, onClose }: Props) {
  const { score, content, issues, stats } = health;
  const share = content.total ? Math.round((content.written / content.total) * 100) : 100;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const label = (id: string) => { const n = byId.get(id); return n && (n.type === 'step' || n.type === 'decision') ? n.data.label : id; };
  const tone = healthTone(health);
  const cells: [string, string | number][] = [
    ['Pieces', stats.pieces], ['Decisions', stats.decisions], ['Loops back', stats.loops],
    ['Lanes', stats.lanes], ['Touchpoint types', stats.kinds], ['Written', `${health.content.written} / ${health.content.total}`],
  ];
  return (
    <aside className="detail overview-panel" aria-label="Overview">
      <div className="d-head">
        <span className="d-kind"><span className="chip ov-chip"><Gauge size={16} /></span><span className="kind">Overview</span></span>
        <span className="spacer" />
        <button className="ghost icon" onClick={onClose} aria-label="Close overview"><X size={16} /></button>
      </div>
      <div className="d-body-scroll">
        <div>
          <h2 className="ov-name">{name}</h2>
          <p className="d-empty">{description || 'No description yet: add one from the map menu, top left.'}</p>
          {(goal || topic) && (
            <dl className="brief">
              {goal && <div><dt>Goal</dt><dd>{goal}</dd></div>}
              {topic && <div><dt>Topic</dt><dd>{topic}</dd></div>}
            </dl>
          )}
        </div>

        <div className="score" style={{ '--a': tone } as React.CSSProperties}>
          <div className="score-line">
            <span className="score-num">{score ?? '–'}</span>
            <span className="score-verdict">{verdict(health)}</span>
          </div>
          <div className="score-rows">
            <div className="score-row">
              <span>Structure</span><b>{score ?? '–'}<small> / 100</small></b>
              <div className="score-bar"><span style={{ width: `${score ?? 0}%` }} /></div>
            </div>
            {content.total > 0 && <div className="score-row" style={{ '--a': share >= 50 ? COLORS.green : 'var(--muted)' } as React.CSSProperties}>
              <span>Content</span><b>{content.written}<small> / {content.total} written</small></b>
              <div className="score-bar"><span style={{ width: `${share}%` }} /></div>
            </div>}
          </div>
        </div>

        <section>
          <h3>What to fix</h3>
          {!issues.length && <p className="d-empty">Nothing to fix. The journey holds together.</p>}
          {issues.map((i) => (
            <div key={`${i.title} ${i.ids[0] ?? ''}`} className={`issue ${i.level}`}>
              <div className="issue-title"><span className="dot" />{i.title}<span className="sev">{i.content ? 'Content' : SEVERITY[i.level]}</span></div>
              <p>{i.why}</p>
              {i.ids.length > 0 && (
                <div className="issue-pieces">
                  {i.ids.slice(0, 6).map((id) => <button key={id} className="pill link" onClick={() => onPick(id)}>{label(id)}</button>)}
                  {i.ids.length > 6 && <span className="muted">+{i.ids.length - 6} more</span>}
                </div>
              )}
            </div>
          ))}
        </section>

        <dl className="facts">
          {cells.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <details className="how">
          <summary>How is this scored?</summary>
          <p className="d-empty">Structure starts at 100. Each issue costs points: a serious one 20, a structural one 8, a small one 3. Content is counted apart: the steps whose email, ad or page is written.</p>
        </details>

        {!simOn && health.path && <button className="claude-btn sim-cta" onClick={onSim}><Activity size={14} /> See how it converts: run the simulation</button>}
      </div>
    </aside>
  );
}

export const PEEK_NEAR = 0.6; // from this zoom up a card can be read where it stands

/**
 * Hover preview of a piece. On a map too small to read (under 60% zoom) it is the whole piece: what it is, what it
 * holds, where it sits in the journey. On a readable map it adds only what the card does not show: a name or a
 * description the card cuts or leaves out, the first lines of its content, where it comes from and where it leads.
 * up: it stands above the point it is given (y is then measured from the bottom of the window).
 */
export function Peek({ node, num, total, nodes, edges, x, y, up }: {
  node: AppNode; num?: number; total: number; nodes: AppNode[]; edges: AppEdge[]; x: number; y: number; up?: boolean;
}) {
  const near = useReactFlow().getZoom() >= PEEK_NEAR;
  if (node.type !== 'step' && node.type !== 'decision') return null;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const name = (id: string) => { const n = byId.get(id); return n && (n.type === 'step' || n.type === 'decision') ? n.data.label : null; };
  const from = edges.filter((e) => e.target === node.id).map((e) => name(e.source)).filter(Boolean);
  const to = edges.filter((e) => e.source === node.id).map((e) => `${e.label ? `${e.label}: ` : ''}${name(e.target) ?? ''}`);
  const color = node.type === 'step' ? COLORS[node.data.color] : COLORS.yellow;
  const body = node.type === 'step' ? stepText(node.data) : undefined;
  const note = node.type === 'step' ? node.data.note : undefined;
  /** The card on the board shows these words whole: the same text, on screen, with no line cut. */
  const onCard = (part: string, text: string) => {
    const el = near ? document.querySelector(`.canvas .react-flow__node[data-id="${CSS.escape(node.id)}"] ${part}`) : null;
    return !!el && el.clientHeight > 0 && el.scrollHeight <= el.clientHeight + 1 && el.textContent?.trim() === text.trim();
  };
  const title = !onCard(node.type === 'step' ? '.card-title > span:first-child' : '.decision-text', node.data.label);
  const desc = !!note && !onCard('.card-desc', note);
  if (near && !title && !desc && !body && !from.length && !to.length) return null;
  return (
    <div className={`peek${near ? ' near' : ''}`} style={{ left: x, [up ? 'bottom' : 'top']: y, '--a': color } as React.CSSProperties} role="tooltip">
      {!near && (
        <div className="card-top">
          {node.type === 'step' ? <KindChip kind={node.data.kind} emoji={node.data.emoji} /> : <span className="chip"><span className="diamond-chip" /></span>}
          <span className="kind">{node.type === 'step' ? KINDS[node.data.kind].name : 'Decision'}{node.type === 'step' && platformOf(node.data) ? ` · ${platformOf(node.data)!.name}` : ''}</span>
          {num !== undefined && <span className="num">{pad(num)} / {pad(total)}</span>}
        </div>
      )}
      {title && <div className="peek-title">{node.data.label}</div>}
      {desc && <p className="peek-desc">{note}</p>}
      {!near && node.type === 'step' && node.data.comments?.length ? <div className="peek-comment">“{node.data.comments[node.data.comments.length - 1].text}” <span>· {node.data.comments.length} comment{node.data.comments.length > 1 ? 's' : ''}</span></div> : null}
      {node.type === 'step' && (body
        ? <div className="peek-body">{body.length > 260 ? `${body.slice(0, 260)}…` : body}</div>
        : !near && takesContent(node.data.kind) && <div className="peek-empty">No content yet. Click the card to write it.</div>)}
      {(from.length > 0 || to.length > 0) && (
        <div className="peek-flow">
          {from.length > 0 && <div><span>From</span>{from.join(', ')}</div>}
          {to.length > 0 && <div><span>To</span>{to.join(', ')}</div>}
        </div>
      )}
    </div>
  );
}
