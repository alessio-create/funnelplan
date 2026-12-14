import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ExternalLink, Map as MapIcon, Maximize2, X } from 'lucide-react';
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

const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-forms';
const PAGE_W = 1280; // the desktop page the miniature is a picture of, laid out at 1280 x 800

/**
 * The live page, inside the app: a miniature of the whole desktop page (laid out at 1280 x 800, scaled to the width it
 * is given, never scrolled or clicked into), and "Bigger": the same page at real size in a dialog, as a desktop or as a
 * phone. Some sites refuse to be shown in another page: then "Open" is the way.
 */
export function PagePreview({ url }: { url: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [scale, setScale] = useState(0);
  const [big, setBig] = useState<'desktop' | 'phone' | null>(null);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / PAGE_W));
    ro.observe(frame.current!);
    return () => ro.disconnect();
  }, []);
  // A dialog of the browser's own: Escape closes it and the focus goes back to the button that opened it.
  const open = () => { setBig(innerWidth < 640 ? 'phone' : 'desktop'); dialog.current?.showModal(); };
  return (
    <div className="page-preview">
      <div className="pp-frame" ref={frame}>
        <iframe src={url} title={`Preview of ${url}`} loading="lazy" sandbox={SANDBOX} referrerPolicy="no-referrer" scrolling="no" tabIndex={-1}
          style={{ transform: `scale(${scale})` }} />
        <button type="button" className="pp-open" aria-label="Show the page bigger" title="Show it bigger" onClick={open} />
      </div>
      <div className="pp-foot">
        <p className="d-empty">Blank? That site refuses to be shown inside another page: use Open.</p>
        <button type="button" className="ghost small" onClick={open}><Maximize2 size={13} /> Bigger</button>
      </div>
      <dialog ref={dialog} className="pp-big" aria-label={`The page ${url}`} onClose={() => setBig(null)} onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
        {big && <>
          <div className="pp-bar">
            <span className="pp-url">{url}</span>
            <div className="tabs" role="tablist" aria-label="Screen">
              {(['desktop', 'phone'] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={big === m} className={big === m ? 'on' : ''} onClick={() => setBig(m)}>{m === 'desktop' ? 'Desktop' : 'Phone'}</button>
              ))}
            </div>
            <a className="ghost small" href={url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open in a new tab</a>
            <button type="button" className="ghost icon" aria-label="Close the page" autoFocus onClick={() => dialog.current?.close()}><X size={16} /></button>
          </div>
          <div className={`pp-stage ${big}`}>
            <iframe src={url} title={`${url}, ${big} size`} sandbox={SANDBOX} referrerPolicy="no-referrer" />
          </div>
        </>}
      </dialog>
    </div>
  );
}
