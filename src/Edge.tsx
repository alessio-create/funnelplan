import { createContext, memo, useContext, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent } from 'react';
import { EdgeLabelRenderer, EdgeText, EdgeToolbar, Position, useInternalNode, useViewportStore, type Edge, type EdgeProps } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { COLORS, answerOf, type AppEdge, type AppNode } from './model.ts';
import { plusSpot, sizeOf } from './flow.ts';
import { direct, makeRouter, trace, type Box, type Pt, type Route, type Side, type Spacing } from './routes.ts';
import './edges.css';

/*
 * The line between two cards. routes.ts says where it runs; this file draws it: a thick line in the colour of the card
 * it leaves, its corners cut at 45 degrees, a ring where it leaves and an arrowhead where it arrives.
 */

/** The line settings (Display, Lines), kept per browser. weight: how thick a line is, in px. gap: px between a card's edge and where its line starts and where its arrowhead ends. */
export type Lines = { weight: number; gap: number };
const LINES: Lines = { weight: 3, gap: 0 };
const LINES_KEY = 'sitemap-studio:lines';
const within = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
function loadLines(): Lines {
  try {
    const s = JSON.parse(localStorage.getItem(LINES_KEY) ?? '{}');
    return { weight: within(s.weight, 1, 6, LINES.weight), gap: within(s.gap, 0, 10, LINES.gap) };
  } catch { return LINES; }
}
let lines = loadLines();
const subs = new Set<() => void>();
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
function setLines(next: Lines) {
  lines = next;
  try { localStorage.setItem(LINES_KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
  subs.forEach((f) => f());
}
export const useLines = () => useSyncExternalStore(sub, () => lines);

/** The Lines section of the Display menu. */
export function LineSettings() {
  const set = useLines();
  const slider = (key: keyof Lines, label: string, min: number, max: number, step: number) => (
    <label className="pop-range">
      <b>{label}</b>
      <input type="range" min={min} max={max} step={step} value={set[key]} onChange={(e) => setLines({ ...set, [key]: Number(e.target.value) })} />
      <output className="mono">{set[key]}px</output>
    </label>
  );
  return (
    <div className="pop-section">
      <div className="pop-head">
        <div className="pop-label">Lines</div>
        <button className="pop-reset" disabled={set.weight === LINES.weight && set.gap === LINES.gap} onClick={() => setLines(LINES)}>Reset</button>
      </div>
      {slider('weight', 'Weight', 1, 6, 0.5)}
      {slider('gap', 'Gap from the card', 0, 10, 1)}
    </div>
  );
}

const FAR = 1.7; // under 50% zoom (.canvas.zoomed-out) the arrowheads grow by this much, so direction still reads
const CUT = 10; // how far before and after a corner the line leaves the straight
/**
 * Everything on a line follows from its weight w, so nothing collides at 6px and nothing vanishes at 1px. At 3px: an
 * arrowhead 12 long and 12 wide, a ring of 9px, dashes of 8 with 6 between, ports an arrowhead apart, lines side by
 * side 6px apart. The stub holds the gap, the arrowhead at its largest and 6px of line behind it: a corner is never in
 * the head or right behind it.
 */
function measures({ weight: w, gap }: Lines) {
  const half = w + 3; // half the arrowhead's width
  const len = 2 * half; // its length
  const [r, rim] = [2.1 + w / 2, 1.5 + w / 6]; // the ring: the radius of its stroke, and the stroke
  const spacing: Spacing = { port: 2 * half, pitch: w + 3, stub: Math.round(gap + FAR * len + 6) };
  return { half, len, r, rim, out: r + rim / 2, dash: 5 + w, space: 4.5 + w / 2, spacing };
}

const route = makeRouter();

/**
 * What an arrow of the map can start (set by the app; the site board sets none, so its lines have neither).
 * insert: the "+" at the arrow's middle opens the insert menu for a step between its two ends. adding: the arrow whose menu is open.
 */
export const EdgeActions = createContext<{ insert?: (id: string, opener: HTMLElement) => void; adding?: string | null }>({});

type Data = { dashed: boolean; tree?: boolean; full?: string; route?: Route; c?: string };
const SIDE: Record<Position, Side> = { [Position.Top]: 't', [Position.Right]: 'r', [Position.Bottom]: 'b', [Position.Left]: 'l' };
const side = (handle: string | null | undefined): Side => (handle === 'r' || handle === 'b' || handle === 'l' ? handle : 't'); // no handle named: React Flow takes the first, the top
const TONE = { yes: COLORS.green, no: COLORS.red } as const;

/**
 * The map's arrows and tree lines as React Flow draws them: each with its route (all worked out together, so they make
 * room for each other) and the colour of the card it leaves. An answer (Yes, No) takes its own colour.
 * The lines keep off every card, decision, note and lane of `nodes` that is not hidden.
 */
export function withRoutes(nodes: AppNode[], edges: (AppEdge & { data?: { full?: string } })[], set: Lines) {
  const boxes = new Map<string, Box & { color: string }>();
  const notes: Box[] = [];
  const lanes: Box[] = [];
  for (const n of nodes) {
    if (n.hidden) continue;
    const z = sizeOf(n);
    const box = { id: n.id, x: n.position.x, y: n.position.y, w: z.w, h: z.h };
    if (n.type === 'lane') lanes.push(box);
    else if (n.type === 'note') notes.push(box);
    else boxes.set(n.id, { ...box, diamond: n.type === 'decision' || undefined, color: n.type === 'step' ? COLORS[n.data.color] : COLORS.yellow });
  }
  const routes = route([...boxes.values(), ...notes], edges.map((e) => ({
    id: e.id, source: e.source, target: e.target, sourceSide: side(e.sourceHandle), targetSide: side(e.targetHandle),
    tree: e.className === 'tree' || undefined, label: typeof e.label === 'string' && e.label ? 14 + 6.4 * e.label.length : 0,
  })), lanes, measures(set).spacing);
  return edges.map((e) => {
    const answer = answerOf(e.data?.full);
    const data: Data = { dashed: !!e.data?.dashed, ...e.data, tree: e.className === 'tree' || undefined, route: routes.get(e.id), c: answer ? TONE[answer] : boxes.get(e.source)?.color };
    return { ...e, type: 'route', style: undefined, markerEnd: undefined, data };
  });
}

/** A card a pointed-at line joins, lit: a ring around it (around the diamond, for a decision). */
function Lit({ id }: { id: string }) {
  const n = useInternalNode(id);
  if (!n) return null;
  const { x, y } = n.internals.positionAbsolute;
  return <div className={`ed-lit${n.type === 'decision' ? ' on-decision' : ''}`} style={{ transform: `translate(${x}px, ${y}px)`, width: n.measured.width, height: n.measured.height }} />;
}

/** Nothing of it changed: the same route (the router hands back the same object), the same words, state and colours. */
const same = (a: object = {}, b: object = {}) => Object.keys({ ...a, ...b }).every((k) => k === 'data' || (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
const span = (p: Pt, q: Pt) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
const along = (p: Pt, u: Pt, by: number): Pt => ({ x: p.x + u.x * by, y: p.y + u.y * by });
const at = (p: Pt) => `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`;

const RouteEdge = memo(function RouteEdge({ id, source, target, data, label, selected, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, interactionWidth = 20 }: EdgeProps<Edge<Data>>) {
  const [hot, setHot] = useState(false);
  const act = useContext(EdgeActions);
  // The "+" floats over the line, outside its group: leaving the line for it must not put it out on the way.
  const cool = useRef(0);
  const point = (on: boolean) => { window.clearTimeout(cool.current); if (on) setHot(true); else cool.current = window.setTimeout(() => setHot(false), 160); };
  const set = useLines();
  const far = useViewportStore((s) => s.transform[2] < 0.5);
  const { tree, dashed, full, c = '#8b8b8b' } = data ?? { dashed: false };
  // A board that hands over no route (the site board) gets the plain one between its two handles.
  const r = useMemo(() => data?.route ?? direct({ x: sourceX, y: sourceY }, SIDE[sourcePosition], { x: targetX, y: targetY }, SIDE[targetPosition]),
    [data?.route, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition]);
  const pts = r.points;
  const n = pts.length;
  // A tree line follows the weight no further than its own width at rest (edges.css): it stays quieter than an arrow.
  if (tree) return <path className="react-flow__edge-path ed-tree" fill="none" style={{ '--w': `${set.weight}px` } as CSSProperties} d={trace(pts, (_i, before, after) => Math.min(CUT, before / 2, after / 2))} />;

  const m = measures(set);
  const [a, z] = [pts[0], pts[n - 1]];
  const unit = (p: Pt, q: Pt) => ({ x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y) });
  const [out, into] = [unit(a, pts[1]), unit(pts[n - 2], z)];
  /*
   * The first stretch holds the gap and the ring (its edge 0.9px from the gap), the last one the gap, the arrowhead and
   * 3px of straight line behind it; a line that is one straight stretch holds all of it. Where a stretch is too short
   * the gap gives way first, then the arrowhead shrinks: it never reaches back to a corner.
   */
  const [first, last, ringed] = [span(a, pts[1]), span(pts[n - 2], z), 0.9 + 2 * m.out];
  const gap = Math.max(0, Math.min(set.gap, n === 2 ? (last - ringed - m.len - 3) / 2 : Math.min(first - ringed, last - m.len - 3)));
  const k = Math.max(0, Math.min(far ? FAR : 1, (last - gap - 3 - (n === 2 ? gap + ringed : 0)) / m.len));
  const [len, half] = [m.len * k, Math.max(m.half * k, set.weight / 2 + 1.5)];
  const tip = along(z, into, -gap);
  const base = along(tip, into, -len);
  // The line runs from the middle of its ring to half a px inside its arrowhead.
  const ring = along(a, out, Math.min(gap + 0.9 + m.out, first));
  const shown = [ring, ...pts.slice(1, -1), along(base, into, 0.5)];
  let cuts = 0;
  // A corner starts no sooner than 1px after the ring, and leaves 3px of straight line behind the arrowhead.
  const d = trace(shown, (i, before, after) => {
    const by = Math.max(0, Math.min(CUT, i === 1 ? before - m.out - 1 : before / 2, i === n - 2 ? after - 3.5 : after / 2));
    cuts += by * (2 - Math.SQRT2);
    return by;
  });
  /*
   * A loop back is dashed. Its dashes are fitted to its length (pathLength: the line counted in whole dashes and
   * spaces, ending on a dash), so it leaves its ring and runs into its arrowhead on a dash, never on a space.
   */
  const length = shown.slice(1).reduce((sum, p, i) => sum + span(shown[i], p), 0) - cuts;
  const dashes = dashed ? { pathLength: Math.max(0, Math.round((length - m.dash) / (m.dash + m.space))) * (m.dash + m.space) + m.dash, style: { strokeDasharray: `${m.dash} ${m.space}` } } : null;
  const wing = { x: -into.y * half, y: into.x * half };
  const tone = answerOf(full ?? label);
  const words = hot && full ? full : label;
  return (
    <g className={`ed${hot ? ' hot' : ''}${dashed ? ' loop' : ''}${tone ? ` ${tone}` : ''}`} style={{ '--c': c, '--w': `${set.weight + (far ? 1 : 0)}px` } as CSSProperties}
      onMouseEnter={() => point(true)} onMouseLeave={() => point(false)}>
      {/* The halo: where two lines cross, the one drawn later clearly passes over the other. */}
      <path className="ed-halo" d={d} />
      <path className="react-flow__edge-path ed-line" d={d} {...dashes} />
      <path className="ed-head" d={`M${at(tip)} L${at({ x: base.x + wing.x, y: base.y + wing.y })} L${at({ x: base.x - wing.x, y: base.y - wing.y })} Z`} />
      <circle className="ed-ring" cx={ring.x} cy={ring.y} r={m.r} strokeWidth={m.rim} />
      {interactionWidth ? <path className="react-flow__edge-interaction" d={d} fill="none" strokeOpacity={0} strokeWidth={interactionWidth} /> : null}
      {words ? (
        <EdgeText x={r.label.x} y={r.label.y} label={words} labelBgPadding={[7, 4]} labelBgBorderRadius={6}
          labelStyle={tone ? { fill: TONE[tone] } : undefined}
          // Solid background: the line never shows through the text.
          labelBgStyle={tone ? { fill: 'var(--surface)', stroke: `${TONE[tone]}80` } : { fill: 'var(--surface)' }} />
      ) : null}
      {/* Pointing at a line lights the two cards it joins. */}
      {hot && <EdgeLabelRenderer><Lit id={source} /><Lit id={target} /></EdgeLabelRenderer>}
      {/* Pointed at or selected, the arrow offers a step between its two ends: a "+" at its middle, clear of its label, the same size at every zoom. */}
      {act.insert && (hot || selected || act.adding === id) && (
        <EdgePlus id={id} line={pts} label={words ? { ...r.label, w: 14 + 6.4 * String(words).length } : undefined} length={length} open={act.adding === id} onPress={act.insert} onPoint={point} />
      )}
      {/*
       * Selected, each end can be taken hold of and put on another card. React Flow has its own grip for that, at the
       * middle of the card's side; the line ends at its own port, so the press is handed over from there.
       * ponytail: this leans on React Flow's class name for its grip; if a version renames it, the ends stop moving and nothing else breaks.
       */}
      {act.insert && selected && ([['source', ring], ['target', along(tip, into, -len / 2)]] as const).map(([end, p]) => (
        <g key={end}>
          <circle className="ed-grip nodrag nopan" cx={p.x} cy={p.y} r={11} onMouseDown={(e) => grab(e, end)}><title>Drag to another card to move this end</title></circle>
          <circle className="ed-grip-dot" cx={p.x} cy={p.y} r={4.5} />
        </g>
      ))}
    </g>
  );
}, (a, b) => same(a, b) && same(a.data, b.data));

/** The "+" of an arrow. On a line that is short on screen (a 66px gap at 55% zoom) it shrinks, down to 16px, to stay clear of the line's two ends. */
function EdgePlus({ id, line, label, length, open, onPress, onPoint }: {
  id: string; line: Pt[]; label?: { x: number; y: number; w: number }; length: number; open: boolean; onPress: (id: string, opener: HTMLElement) => void; onPoint: (on: boolean) => void;
}) {
  const zoom = useViewportStore((s) => Math.max(0.05, Math.round(s.transform[2] * 20) / 20)); // in steps of 5%: it is not placed anew at every frame of a zoom
  const size = Math.round(Math.max(16, Math.min(24, length * zoom - 20)));
  const at = plusSpot(line, label, size / 2 / zoom);
  return (
    <EdgeToolbar edgeId={id} isVisible x={at.x} y={at.y} className="nodrag nopan" onMouseEnter={() => onPoint(true)} onMouseLeave={() => onPoint(false)}>
      <button className="ed-plus" style={{ width: size, height: size }} title="Add a step on this arrow" aria-label="Add a step on this arrow" aria-haspopup="dialog" aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); onPress(id, e.currentTarget); }}><Plus size={Math.round(size * 0.58)} /></button>
    </EdgeToolbar>
  );
}

/** A press on one of our grips, handed to React Flow's own grip for that end of the arrow: it starts moving the end. */
function grab(e: MouseEvent, end: 'source' | 'target') {
  e.stopPropagation();
  e.currentTarget.closest('.react-flow__edge')?.querySelector(`.react-flow__edgeupdater-${end}`)?.dispatchEvent(new window.MouseEvent('mousedown', e.nativeEvent));
}

export const edgeTypes = { route: RouteEdge };
