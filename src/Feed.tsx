import { useState } from 'react';
import { ArrowRight, Check, Map as MapIcon, X } from 'lucide-react';
import { COLORS, answerOf, type AppEdge, type AppNode, type LaneNode } from './model.ts';
import { KINDS, KindChip, pad } from './nodes.tsx';
import { platformOf } from './platforms.ts';
import { laneOf } from './flow.ts';
import { StepEditor } from './StepEditor.tsx';

type Props = {
  nodes: AppNode[];
  edges: AppEdge[];
  order: string[];
  header: React.ReactNode;
  /** One line that stands in for the header once it has scrolled away. */
  mini: React.ReactNode;
  onData: (id: string, patch: { label?: string }) => void;
  onOpenInMap: (id: string) => void;
};

const wayOf = (e: AppEdge) => answerOf(e.label) ?? 'other';

export default function Feed({ nodes, edges, order, header, mini, onData, onOpenInMap }: Props) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lanes = nodes.filter((n): n is LaneNode => n.type === 'lane');
  const label = (id: string) => { const n = byId.get(id); return n && (n.type === 'step' || n.type === 'decision') ? n.data.label : ''; };
  const jump = (id: string) => document.getElementById(`feed-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const place = (id: string) => pad(order.indexOf(id) + 1);
  const [scrolled, setScrolled] = useState(false);
  let lastLane: string | undefined;

  return (
    <div className="feed" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 140)}>
      <div className="feed-mini" aria-hidden={!scrolled}>{scrolled && <div className="feed-mini-bar">{mini}</div>}</div>
      <div className="feed-inner">
        {header}
        <ol className="feed-list">
          {order.map((id, i) => {
            const n = byId.get(id);
            if (!n || (n.type !== 'step' && n.type !== 'decision')) return null;
            const lane = laneOf(n, lanes)?.data.label;
            const laneHeader = lane && lane !== lastLane ? lane : null;
            lastLane = lane;
            const next = edges.filter((e) => e.source === id && byId.has(e.target));
            const color = n.type === 'step' ? COLORS[n.data.color] : COLORS.yellow;
            // Reached straight from a decision: say which answer leads here.
            const via = edges.find((e) => e.target === id && byId.has(e.source) && wayOf(e) !== 'other');
            const forks = next.some((e) => wayOf(e) !== 'other');
            const plain = next.filter((e) => !(n.type === 'decision' || forks) || wayOf(e) === 'other');
            const brand = n.type === 'step' ? platformOf(n.data)?.name : undefined;
            return (
              <li key={id} id={`feed-${id}`} style={{ '--a': color } as React.CSSProperties}>
                {laneHeader && <div className="feed-lane">{laneHeader.split('\n')[0]}</div>}
                <div className={`feed-item${n.type === 'decision' ? ' is-decision' : ''}`}>
                  <div className="feed-rail"><span className="feed-dot" title={`${pad(i + 1)} of ${order.length}`}>{pad(i + 1)}</span></div>
                  <div className="feed-card">
                    <div className="card-top">
                      {n.type === 'step' ? <KindChip kind={n.data.kind} emoji={n.data.emoji} /> : <span className="chip diamond-chip" />}
                      <span className="kind">{n.type === 'step' ? KINDS[n.data.kind].name : 'Decision'}{brand ? ` · ${brand}` : ''}</span>
                      {via && (
                        <button className={`branch ${wayOf(via)}`} onClick={() => jump(via.source)} title="Go to where this answer comes from">
                          If {wayOf(via)} · “{label(via.source)}”
                        </button>
                      )}
                      <button className="ghost small" onClick={() => onOpenInMap(id)} title="Show on the map, with its panel"><MapIcon size={13} /> Map</button>
                    </div>
                    {n.type === 'step'
                      ? <StepEditor node={n} mode="feed" />
                      : <input className="feed-title" value={n.data.label} onChange={(e) => onData(id, { label: e.target.value })} aria-label="Title" />}
                    {(n.type === 'decision' || forks) && (
                      <div className="fork">
                        {(['yes', 'no'] as const).map((w) => {
                          const ways = next.filter((e) => wayOf(e) === w);
                          return (
                            <div key={w} className={`fork-way ${w}`}>
                              <div className="fork-head">{w === 'yes' ? <Check size={13} /> : <X size={13} />} If {w}</div>
                              {ways.length
                                ? ways.map((e) => (
                                  <button key={e.id} className="fork-to" onClick={() => jump(e.target)}>
                                    <span className="num">{place(e.target)}</span> {label(e.target)}
                                  </button>
                                ))
                                : <div className="fork-none">No arrow yet: label one arrow “{w === 'yes' ? 'Yes' : 'No'}” on the map.</div>}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {plain.length > 0 && (
                      <div className="feed-next">
                        {plain.map((e) => (
                          <button key={e.id} className={`pill link${e.data?.dashed ? ' dashed' : ''}`} onClick={() => jump(e.target)}>
                            {typeof e.label === 'string' && e.label ? <b>{e.label}</b> : null}<ArrowRight size={11} /> {label(e.target)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** The live page, inside the app. Some sites refuse to be shown in another page: then "Open" is the way. */
export function PagePreview({ url }: { url: string }) {
  return (
    <div className="page-preview">
      <iframe src={url} title={`Preview of ${url}`} loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" referrerPolicy="no-referrer" />
      <p className="d-empty">Blank? That site refuses to be shown inside another page: use Open.</p>
    </div>
  );
}
