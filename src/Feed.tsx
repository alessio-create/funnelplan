import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight, CircleDashed, CornerDownRight, ExternalLink, GripVertical, Map as MapIcon, Maximize2, PenLine, X } from 'lucide-react';
import { AiIcon } from './claudeMark.tsx';
import { COLORS, answerOf, stepState, takesContent, trafficOf, treeLinks, type AppEdge, type AppNode, type DecisionNode, type LaneNode, type Plan, type StepNode } from './model.ts';
import { KINDS, KindChip, StateChip, cardText, pad } from './nodes.tsx';
import { platformOf } from './platforms.ts';
import { laneOf } from './flow.ts';
import { EditorContext, StepEditor } from './StepEditor.tsx';

type Props = {
  nodes: AppNode[];
  edges: AppEdge[];
  order: string[];
  /** The open step: always one of `order`, null only on an empty map. */
  picked: string | null;
  onPick: (id: string) => void;
  /** The plan's window: an organic channel is written once a post goes out inside it. */
  plan: Pick<Plan, 'start' | 'days'>;
  /** The map's name (edited here too) and its goal and topic (read here, written in the Plan). */
  name: string; onName: (v: string) => void; goal: string; topic: string; onPlan: () => void;
  /** Steps with content written, of those that take content; steps and decisions on the map; steps "Write all" would write. */
  counts: { written: number; total: number; steps: number; decisions: number; todo: number };
  busy: boolean;
  onWriteAll: () => void;
  onOpenInMap: (id: string) => void;
  /** A row dropped in front of another (null: after the last): the map changes, or says why it cannot. */
  onMove: (id: string, beforeId: string | null) => void;
  /** Something lies over the Feed (the shortcuts, a calendar): its keys wait. */
  paused: boolean;
  /** An empty map: where to go to make its first steps. */
  onStart: (how: 'map' | 'claude' | 'example') => void;
};
type Piece = StepNode | DecisionNode;
type Filter = 'all' | 'todo' | 'written';

const isPiece = (n: AppNode | undefined): n is Piece => n?.type === 'step' || n?.type === 'decision';
const titleOf = (n: Piece) => n.data.label.replace(/\s+/g, ' ').trim() || 'Untitled';
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** Written, to write, or neither (a start, a goal, a decision have nothing to write): the same rule as the card's chip and the top bar's count. */
const stateOf = (n: Piece, plan: Props['plan']) => (n.type === 'step' && takesContent(n.data.kind) ? stepState(n.data, plan) : null);

/**
 * The Feed: the whole journey as an outline on the left, in the order people meet it, and the step picked there open on
 * the right, shown as the thing it stands for and written in place. Dragging a row changes the order on the map.
 * On a phone the outline is the screen and a row opens its step over it.
 */
export default function Feed({ nodes, edges, order, picked, onPick, plan, name, onName, goal, topic, onPlan, counts, busy, onWriteAll, onOpenInMap, onMove, paused, onStart }: Props) {
  const x = useContext(EditorContext)!;
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const at = useMemo(() => new Map(order.map((id, i) => [id, i])), [order]);
  const list = useRef<HTMLOListElement>(null);
  const doc = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false); // phones: the step lies over the outline
  const [filter, setFilter] = useState<Filter>('all');
  const [confirm, setConfirm] = useState(false); // "Write all" asks here, never in a browser box

  // One row per step and decision, with what the outline says around it: its lane, the group it opens, how deep it
  // sits under the forks before it, and how it is reached.
  const rows = useMemo(() => {
    const lanes = nodes.filter((n): n is LaneNode => n.type === 'lane');
    const site = new Map(treeLinks(nodes).map((l) => [l.target, (byId.get(l.target) as StepNode).data.page!.site!]));
    const into = new Map<string, AppEdge[]>(); // solid arrows only: a dashed loop back is not how a step is reached
    const out = new Map<string, string[]>();
    const joined = new Set<string>();
    for (const e of edges) {
      if (!at.has(e.source) || !at.has(e.target) || e.source === e.target) continue;
      joined.add(e.source).add(e.target);
      if (e.data?.dashed) continue;
      into.set(e.target, [...(into.get(e.target) ?? []), e]);
      out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
    }
    const key = (id: string) => `${(into.get(id) ?? []).map((e) => e.source).sort().join(' ')}>${[...(out.get(id) ?? [])].sort().join(' ')}`;
    const level = new Map<string, number>();
    const pieces = order.flatMap((id) => { const n = byId.get(id); return isPiece(n) ? [n] : []; });
    let lastLane: LaneNode | undefined;
    return pieces.map((n, k) => {
      const { id } = n;
      const from = into.get(id) ?? [];
      // The arrow this row is reached by. One arrow in: that one. Several: the one from the decision right above its branch
      // (the least deep step that leads here, when that is a decision and its arrow an answer), so a No way that other
      // ways also join still reads "No", one step in, under its question. Any other meeting of ways has no such arrow.
      const depth = (e: AppEdge) => level.get(e.source) ?? Infinity;
      const top = [...from].sort((a, b) => depth(a) - depth(b) || at.get(a.source)! - at.get(b.source)!)[0];
      const lead = from.length === 1 || (top && byId.get(top.source)?.type === 'decision' && answerOf(top.label)) ? top : undefined;
      const up = lead && byId.get(lead.source);
      // Under a step that forks, one step in; where several ways meet again, one step back out.
      const lv = !from.length ? 0 : up
        ? (level.get(up.id) ?? 0) + (up.type === 'decision' || (out.get(up.id)?.length ?? 0) > 1 ? 1 : 0)
        : Math.max(0, Math.min(...from.map((e) => level.get(e.source) ?? 0)) - 1);
      level.set(id, Math.min(4, lv));
      // Steps side by side from the same step to the same step are alternatives: "3 ways in", not three steps in a row.
      const same = (other?: Piece) => !!other && !!out.get(id)?.length && key(other.id) === key(id);
      const first = same(pieces[k + 1]) && !same(pieces[k - 1]);
      const ways = first ? pieces.slice(k).findIndex((p) => !same(p) && p !== n) : 0;
      const target = byId.get(out.get(id)?.[0] ?? '');
      const group = !joined.has(id)
        // After the journey: the pages of a site no arrow reaches, then what is joined to nothing.
        ? (site.has(id) ? (site.get(id) !== site.get(pieces[k - 1]?.id ?? '') || joined.has(pieces[k - 1]?.id ?? '') ? `Other pages of ${titleOf(byId.get(site.get(id)!) as Piece)}` : null)
          : k > 0 && (joined.has(pieces[k - 1].id) || site.has(pieces[k - 1].id)) ? 'Not connected' : null)
        : first ? (up?.type === 'step' && up.data.kind === 'start' ? `${ways < 0 ? pieces.length - k : ways} ways in` : `${ways < 0 ? pieces.length - k : ways} ways to ${isPiece(target) ? titleOf(target) : 'the same step'}`) : null;
      const lane = joined.has(id) ? laneOf(n, lanes) : undefined;
      const laneHead = lane && lane !== lastLane ? lane : null;
      lastLane = lane;
      // "From 03": where the row above is not what leads here (a second branch after the first has run to its end).
      const edge = up ? lead : undefined;
      const answer = edge && up?.type === 'decision' ? answerOf(edge.label) : null;
      const said = edge && !answer && typeof edge.label === 'string' ? edge.label : '';
      const back = edge && !answer && !first && edge.source !== pieces[k - 1]?.id && !same(pieces[k - 1]) ? at.get(edge.source)! : null; // also beside the arrow's own words: "No" from which step, when it is not the row above
      return { id, n, i: at.get(id)!, lv: level.get(id)!, lane: laneHead, group, alt: same(pieces[k - 1]) || same(pieces[k + 1]), answer, said, back, state: stateOf(n, plan)?.is ?? null };
    });
  }, [nodes, edges, order, byId, at, plan.start, plan.days]);
  const shown = filter === 'all' ? rows : rows.filter((r) => r.state === filter);
  const steps = shown.map((r) => r.id);

  // The pick stays in view, and keeps the keyboard when the outline had it.
  useEffect(() => {
    const row = picked ? list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(picked)}"]`) : null;
    if (!row) return;
    row.scrollIntoView({ block: 'nearest' });
    if (list.current?.contains(document.activeElement) && document.activeElement !== row) row.focus({ preventScroll: true });
  }, [picked, order, filter]);
  useEffect(() => { doc.current?.scrollTo({ top: 0 }); }, [picked]);
  // Asked to take the cursor (Enter, a next email, back from the site board): on a phone that step opens. A decision has no editor of its own: its question takes the cursor here.
  useEffect(() => {
    if (!x.focusReq || x.focusReq.id !== picked) return;
    setOpen(true);
    if (byId.get(picked)?.type === 'decision') { doc.current?.querySelector<HTMLElement>('[data-first]')?.focus(); x.focused(); }
  }, [x.focusReq, picked]);

  // Keys, when no field has the cursor: J and K or the arrows move the pick along the rows shown, Enter writes in the open step.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const el = e.target as HTMLElement;
    if (paused || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, select, [contenteditable="true"], dialog, .detail')) return;
    const by = e.key === 'ArrowDown' || e.key.toLowerCase() === 'j' ? 1 : e.key === 'ArrowUp' || e.key.toLowerCase() === 'k' ? -1 : 0;
    const i = picked ? steps.indexOf(picked) : -1;
    const to = by ? steps[i < 0 ? 0 : i + by] : undefined;
    if (to) { e.preventDefault(); onPick(to); }
    else if (e.key === 'Enter' && picked && !el.closest('a, button:not(.ol-row)')) { e.preventDefault(); x.go(picked); }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // ---------- Dragging a row ----------
  const press = useRef<{ id: string; x: number; y: number } | null>(null);
  const dragged = useRef(false); // the click that ends a drag picks nothing
  const pointer = useRef(0);
  const [drag, setDrag] = useState<{ id: string; to: number; top: number; x: number; y: number } | null>(null);
  /** Where a drop at this height lands: in front of which row, and where its line is drawn. */
  const dropAt = (y: number) => {
    const els = [...(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    let to = els.findIndex((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2; });
    if (to < 0) to = els.length;
    const last = els[els.length - 1];
    return { to, top: to < els.length ? els[to].offsetTop : last ? last.offsetTop + last.offsetHeight : 0 };
  };
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    // Near the top or the bottom of the outline it scrolls, so a row can travel the whole journey.
    const scroll = setInterval(() => {
      const el = list.current;
      if (!el) return;
      const box = el.getBoundingClientRect();
      const by = pointer.current < box.top + 40 ? -9 : pointer.current > box.bottom - 40 ? 9 : 0;
      if (!by) return;
      el.scrollTop += by;
      setDrag((d) => d && { ...d, ...dropAt(pointer.current) });
    }, 16);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); press.current = null; setDrag(null); } };
    window.addEventListener('keydown', esc, true);
    return () => { clearInterval(scroll); window.removeEventListener('keydown', esc, true); };
  }, [dragging]);
  const canDrag = filter === 'all' && order.length > 1; // a filtered list has rows missing: a drop there would not say where it lands
  const rowEvents = (id: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      // A finger scrolls the outline: on a phone a row moves with Move up and Move down, in its open step.
      if (e.button !== 0 || e.pointerType === 'touch' || !canDrag) return;
      press.current = { id, x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = press.current;
      if (!p || (!drag && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5)) return;
      pointer.current = e.clientY;
      setDrag({ id: p.id, x: e.clientX, y: e.clientY, ...dropAt(e.clientY) });
    },
    onPointerUp: () => {
      press.current = null;
      if (!drag) return;
      dragged.current = true;
      setTimeout(() => { dragged.current = false; });
      const from = at.get(drag.id)!;
      if (drag.to !== from && drag.to !== from + 1) onMove(drag.id, order[drag.to] ?? null);
      setDrag(null);
    },
    onPointerCancel: () => { press.current = null; setDrag(null); },
  });
  const lands = drag && drag.to !== at.get(drag.id) && drag.to !== at.get(drag.id)! + 1;
  const step = (id: string, by: 1 | -1) => { const i = at.get(id)!; onMove(id, by < 0 ? order[i - 1] : order[i + 2] ?? null); };

  const n = picked ? byId.get(picked) : undefined;
  const label = (id: string) => { const p = byId.get(id); return isPiece(p) ? titleOf(p) : ''; };
  const place = (id: string) => pad((at.get(id) ?? 0) + 1);
  const pick = (id: string) => { onPick(id); setOpen(true); };

  if (!rows.length) {
    return (
      <div className="feed-empty">
        <h2>Nothing to read yet</h2>
        <p>The Feed is the journey in the order people meet it: an outline of every step, and the one you pick open beside it, to write. It fills as soon as the map has steps.</p>
        <div>
          <button className="primary" onClick={() => onStart('map')}><MapIcon size={15} /> Add steps on the Map</button>
          <button className="ghost" onClick={() => onStart('claude')}><AiIcon size={15} /> Describe it to Claude</button>
          <button className="ghost" onClick={() => onStart('example')}>Open an example</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`feed${open && n ? ' is-open' : ''}${drag ? ' dragging' : ''}`}>
      <nav className="ol" aria-label="Outline of the journey">
        <div className="ol-head">
          <h2 className="ol-h">Outline of {name || 'the journey'}</h2>
          <div className="ol-top">
            <textarea className="ol-name" rows={1} value={name} onChange={(e) => onName(e.target.value.replace(/\n/g, ' '))} aria-label="Map name" />
            <button className="ghost small" disabled={busy || confirm || !!x.claudeOff} onClick={() => (counts.todo ? setConfirm(true) : onWriteAll())} title={x.claudeOff ?? 'Claude writes every step that has no content yet, one after another'}><AiIcon size={13} /> Write all</button>
          </div>
          <button className="ol-goal" onClick={onPlan} title={`${topic ? `Topic: ${topic}. ` : ''}The goal and the topic are written in the Plan: open it`}>
            {goal || 'Set the goal in the Plan'}
          </button>
          <p className="ol-count num" title={`${counts.written} of ${counts.total} steps with words are written`}>{counts.written}/{counts.total} written · {many(counts.steps, 'step')}{counts.decisions ? ` · ${many(counts.decisions, 'decision')}` : ''}</p>
          {confirm ? (
            <div className="chat-confirm" role="alertdialog" aria-label="Write all with Claude">
              <span>Let Claude write {counts.todo === 1 ? '1 step' : `${counts.todo} steps, one after another`}? It uses your Claude subscription.</span>
              <button type="button" className="primary small" autoFocus onClick={() => { setConfirm(false); onWriteAll(); }}>Write them</button>
              <button type="button" className="ghost small" onClick={() => setConfirm(false)}>Cancel</button>
            </div>
          ) : (
            <div className="tabs ol-filter" role="tablist" aria-label="Which steps show">
              {([['all', 'All', rows.length], ['todo', 'To write', counts.total - counts.written], ['written', 'Written', counts.written]] as const).map(([f, word, count]) => (
                <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{word}<span className="num">{count}</span></button>
              ))}
            </div>
          )}
        </div>
        <ol className="ol-list" ref={list}>
          {shown.map(({ id, n: p, i, lv, lane, group, alt, answer, said, back, state }) => {
            const d = p.type === 'step' ? p.data : null;
            const writing = x.writing === id;
            return (
              <li key={id}>
                {filter === 'all' && lane && <div className="ol-lane" style={{ '--a': COLORS[lane.data.color] } as React.CSSProperties}>{lane.data.label.split('\n')[0]}</div>}
                {filter === 'all' && group && <div className="ol-group">{group}</div>}
                <button type="button" data-row={id} className={`ol-row${id === picked ? ' on' : ''}${drag?.id === id ? ' held' : ''}${alt && filter === 'all' ? ' alt' : ''}`} tabIndex={id === picked || (!steps.includes(picked ?? '') && id === steps[0]) ? 0 : -1} aria-current={id === picked || undefined}
                  aria-label={`${pad(i + 1)}, ${titleOf(p)}${answer ? `, if ${answer}` : ''}${writing ? ', Claude is writing' : state === 'written' ? ', written' : state === 'todo' ? ', to write' : ''}`}
                  style={{ '--a': d ? COLORS[d.color] : COLORS.yellow, '--lv': filter === 'all' ? lv : 0 } as React.CSSProperties}
                  onClick={() => { if (!dragged.current) pick(id); }} {...rowEvents(id)}>
                  {canDrag && <span className="ol-grip" aria-hidden="true" title="Drag to change the order on the map"><GripVertical size={12} /></span>}
                  <span className="num">{pad(i + 1)}</span>
                  {d ? <KindChip kind={d.kind} emoji={d.emoji} size={12} /> : <span className="chip diamond-chip" />}
                  {/* The name in full (two lines at most); how the row is reached (the answer, the arrow's words, the step it comes back from) on a line of its own under it. */}
                  <span className="ol-text">
                    <span className="ol-title">{titleOf(p)}</span>
                    {(answer || (filter === 'all' && (said || back !== null))) && (
                      <span className="ol-via">
                        {answer && <span className={`ol-way ${answer}`}>{answer === 'yes' ? 'Yes' : 'No'}</span>}
                        {said && filter === 'all' && <span className="ol-way" title={`The arrow that leads here says "${said}"`}>{said}</span>}
                        {back !== null && filter === 'all' && <span className="ol-from" title={`Reached from ${pad(back + 1)} ${label(order[back])}`}><CornerDownRight size={11} />{pad(back + 1)}</span>}
                      </span>
                    )}
                  </span>
                  {/* What the row is, read at a glance as a file's type is in a code editor: its kind, in its kind's colour. A decision has its diamond. */}
                  {d && <span className="ol-kind" aria-hidden="true">{KINDS[d.kind].name.toLowerCase()}</span>}
                  {writing ? <span className="ol-state writing" title="Claude is writing" />
                    : state === 'written' ? <span className="ol-state written" title="Written"><PenLine size={11} /></span>
                    : state === 'todo' ? <span className="ol-state todo" title="To write"><CircleDashed size={11} /></span> : null}
                </button>
              </li>
            );
          })}
          {lands && <li className="ol-drop" aria-hidden="true" style={{ top: drag.top }} />}
          {!shown.length && <li className="ol-none">{filter === 'todo' ? 'Nothing left to write: every step has its content.' : 'Nothing written yet.'}</li>}
        </ol>
        {drag && <div className="ol-ghost" aria-hidden="true" style={{ left: drag.x + 14, top: drag.y + 10 }}>{label(drag.id)}</div>}
      </nav>

      <section className="feed-doc" ref={doc} aria-label="The open step">
        {isPiece(n) && (() => {
          const id = n.id;
          const i = at.get(id) ?? 0;
          const d = n.type === 'step' ? n.data : null;
          const next = edges.filter((e) => e.source === id && isPiece(byId.get(e.target)));
          const before = edges.filter((e) => e.target === id && isPiece(byId.get(e.source)));
          // Only a decision asks a question: its Yes and No show as two ways. A plain step's arrows keep their own words.
          const asks = n.type === 'decision';
          const plain = next.filter((e) => !asks || !answerOf(e.label));
          const brand = d && trafficOf(d.kind) ? platformOf(d)?.name : undefined;
          const to = (e: AppEdge, end: 'source' | 'target') => {
            const answer = byId.get(e.source)?.type === 'decision' ? answerOf(e.label) : null;
            return (
              <button key={e.id} className={`flow-to${e.data?.dashed ? ' dashed' : ''}`} onClick={() => onPick(e[end])} title={e.data?.dashed ? 'A loop back' : undefined}>
                <span className="num">{place(e[end])}</span>
                {typeof e.label === 'string' && e.label && <b className={answer ?? undefined}>{answer ? `If ${answer}` : e.label}</b>}
                <span>{label(e[end])}</span>
              </button>
            );
          };
          const state = stateOf(n, plan);
          return (
            <article className={`doc${d ? '' : ' is-decision'}`} style={{ '--a': d ? COLORS[d.color] : COLORS.yellow } as React.CSSProperties}>
              <h2 className="ol-h">{pad(i + 1)} {titleOf(n)}</h2>
              <header className="doc-head">
                <button className="ghost small doc-back" onClick={() => setOpen(false)}><ArrowLeft size={14} /> Outline</button>
                {d ? <KindChip kind={d.kind} emoji={d.emoji} /> : <span className="chip diamond-chip" />}
                <span className="kind">{d ? `${cardText(d).kind}${brand ? ` · ${brand}` : ''}` : 'Decision'}</span>
                {state && <StateChip state={state} />}
                <span className="spacer" />
                <span className="doc-move">
                  <i>Move</i>
                  <button className="ghost small" disabled={i === 0} onClick={() => step(id, -1)} aria-label="Move up" title="Move this step one place up (Alt ↑)"><ArrowUp size={13} /><span>Move up</span></button>
                  <button className="ghost small" disabled={i === order.length - 1} onClick={() => step(id, 1)} aria-label="Move down" title="Move this step one place down (Alt ↓)"><ArrowDown size={13} /><span>Move down</span></button>
                </span>
                <span className="d-nav">
                  <button className="ghost icon small" aria-label="Previous step" title="Previous step (K or ↑)" disabled={i === 0} onClick={() => onPick(order[i - 1])}><ChevronLeft size={14} /></button>
                  <span className="num" title="Its place in the order people meet the pieces">{i + 1} of {order.length}</span>
                  <button className="ghost icon small" aria-label="Next step" title="Next step (J or ↓)" disabled={i === order.length - 1} onClick={() => onPick(order[i + 1])}><ChevronRight size={14} /></button>
                </span>
              </header>
              {n.type === 'step'
                ? <StepEditor key={id} node={n} mode="feed" />
                : <textarea key={id} className="feed-title" rows={1} value={n.data.label} onChange={(e) => x.onData(id, { label: e.target.value })} aria-label="The question" data-first />}
              {asks && (
                <div className="fork">
                  {(['yes', 'no'] as const).map((w) => {
                    const ways = next.filter((e) => answerOf(e.label) === w);
                    return (
                      <div key={w} className={`fork-way ${w}`}>
                        <div className="fork-head">{w === 'yes' ? <Check size={13} /> : <X size={13} />} If {w}</div>
                        {ways.length
                          ? ways.map((e) => <button key={e.id} className="flow-to" onClick={() => onPick(e.target)}><span className="num">{place(e.target)}</span><span>{label(e.target)}</span></button>)
                          : <div className="fork-none">No arrow yet: label one arrow “{w === 'yes' ? 'Yes' : 'No'}” on the map.</div>}
                      </div>
                    );
                  })}
                </div>
              )}
              <footer className="doc-flow">
                {plain.length > 0 && <div className="doc-flow-row"><span className="doc-flow-name"><ArrowRight size={12} /> Leads to</span>{plain.map((e) => to(e, 'target'))}</div>}
                {!next.length && d?.kind !== 'goal' && <p className="d-empty">Leads nowhere yet: draw its arrow on the map.</p>}
                {before.length > 0 && <div className="doc-flow-row"><span className="doc-flow-name"><ArrowLeft size={12} /> Comes from</span>{before.map((e) => to(e, 'source'))}</div>}
                {!before.length && d?.kind !== 'start' && <p className="d-empty">Nothing leads here yet.</p>}
                <button className="ghost small" onClick={() => onOpenInMap(id)}><MapIcon size={13} /> Show on the map</button>
              </footer>
            </article>
          );
        })()}
      </section>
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
        {/* A site that refuses to be framed cannot be told from one that loaded (the browser shows this page neither): so the hint stays, as one quiet line. */}
        <p className="pp-hint">Blank? Some sites refuse a preview: use Open.</p>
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
