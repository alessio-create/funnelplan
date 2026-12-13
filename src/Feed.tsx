import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ExternalLink, Eye, EyeOff, Map as MapIcon, PanelsTopLeft, Sparkles, Square, X } from 'lucide-react';
import { COLORS, answerOf, hasSections, rootSections, takesContent, type AppEdge, type AppNode, type LaneNode, type StepData } from './model.ts';
import { KINDS, KindChip, pad } from './nodes.tsx';
import { laneOf } from './flow.ts';

type Props = {
  nodes: AppNode[];
  edges: AppEdge[];
  order: string[];
  header: React.ReactNode;
  writing: string | null;
  onData: (id: string, patch: Partial<StepData> & { label?: string }) => void;
  onWrite: (id: string) => void;
  onStop: () => void;
  onOpenInMap: (id: string) => void;
  onOpenSite: (id: string) => void;
};

function AutoText({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [value]);
  return <textarea ref={ref} rows={1} className={className} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

const wayOf = (e: AppEdge) => answerOf(e.label) ?? 'other';

export default function Feed({ nodes, edges, order, header, writing, onData, onWrite, onStop, onOpenInMap, onOpenSite }: Props) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lanes = nodes.filter((n): n is LaneNode => n.type === 'lane');
  const label = (id: string) => { const n = byId.get(id); return n && (n.type === 'step' || n.type === 'decision') ? n.data.label : ''; };
  const jump = (id: string) => document.getElementById(`feed-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const place = (id: string) => pad(order.indexOf(id) + 1);
  const [shown, setShown] = useState<Set<string>>(() => new Set()); // pages opened inline
  const toggle = (id: string) => setShown((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  let lastLane: string | undefined;

  return (
    <div className="feed">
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
            return (
              <li key={id} id={`feed-${id}`} style={{ '--a': color } as React.CSSProperties}>
                {laneHeader && <div className="feed-lane">{laneHeader.split('\n')[0]}</div>}
                <div className={`feed-item${n.type === 'decision' ? ' is-decision' : ''}`}>
                  <div className="feed-rail"><span className="feed-dot">{pad(i + 1)}</span></div>
                  <div className="feed-card">
                    <div className="card-top">
                      {n.type === 'step' ? <KindChip kind={n.data.kind} emoji={n.data.emoji} /> : <span className="chip diamond-chip" />}
                      <span className="kind">{n.type === 'step' ? KINDS[n.data.kind].name : 'Decision'}</span>
                      {via && (
                        <button className={`branch ${wayOf(via)}`} onClick={() => jump(via.source)} title="Go to where this answer comes from">
                          If {wayOf(via)} · “{label(via.source)}”
                        </button>
                      )}
                      <button className="ghost small" onClick={() => onOpenInMap(id)} title="Show on the map"><MapIcon size={13} /> Map</button>
                    </div>
                    <input className="feed-title" value={n.data.label} onChange={(e) => onData(id, { label: e.target.value })} aria-label="Title" />
                    {n.type === 'step' && (
                      <>
                        {n.data.kind !== 'start' && <AutoText className="feed-desc" value={n.data.note ?? ''} placeholder="One line: what happens here"
                          onChange={(v) => onData(id, { note: v || undefined })} />}
                        {hasSections(n.data.kind) && (
                          <div className="feed-site">
                            {rootSections(n.data).length > 0 && <ol className="feed-sections" aria-label="Sections">{rootSections(n.data).map((s) => <li key={s.id}>{s.title}</li>)}</ol>}
                            <button className="ghost small" onClick={() => onOpenSite(id)}>
                              <PanelsTopLeft size={13} /> Open the site{(n.data.site?.pages.length ?? 0) > 1 ? <span className="num">{n.data.site!.pages.length} pages</span> : null}
                            </button>
                          </div>
                        )}
                        {hasSections(n.data.kind) && n.data.url ? (
                          <div className="feed-live">
                            <button className="ghost small" aria-expanded={shown.has(id)} onClick={() => toggle(id)}>
                              {shown.has(id) ? <EyeOff size={13} /> : <Eye size={13} />} {shown.has(id) ? 'Hide the page' : 'Show the page'}
                            </button>
                            <a className="ghost small" href={n.data.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open</a>
                            {shown.has(id) && <PagePreview url={n.data.url} />}
                          </div>
                        ) : null}
                        {n.data.todo?.some((x) => x.trim()) ? (
                          <div className="feed-todo">
                            <h4>How to do it</h4>
                            <ol>{n.data.todo.filter((x) => x.trim()).map((t, i) => <li key={i}>{t}</li>)}</ol>
                          </div>
                        ) : null}
                        {takesContent(n.data.kind) && <>
                        <div className={`feed-body${writing === id ? ' streaming' : ''}`}>
                          <AutoText value={n.data.body ?? ''} placeholder={`Write the ${KINDS[n.data.kind].name.toLowerCase()} itself here, or let Claude draft it.`}
                            onChange={(v) => onData(id, { body: v || undefined })} />
                        </div>
                        <div className="feed-actions">
                          {writing === id ? (
                            <button className="ghost small" onClick={onStop}><Square size={12} /> Stop</button>
                          ) : (
                            <button className="ghost small" disabled={!!writing} onClick={() => onWrite(id)}>
                              <Sparkles size={13} /> {n.data.body ? 'Improve with Claude' : 'Write with Claude'}
                            </button>
                          )}
                        </div>
                        </>}
                      </>
                    )}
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
