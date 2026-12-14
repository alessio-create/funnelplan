import { memo, useMemo, useState, type CSSProperties } from 'react';
import { EdgeLabelRenderer, EdgeText, Position, useInternalNode, type Edge, type EdgeProps } from '@xyflow/react';
import { COLORS, answerOf, type AppEdge, type AppNode } from './model.ts';
import { sizeOf } from './flow.ts';
import { direct, makeRouter, reach, trace, type Box, type Pt, type Route, type Side } from './routes.ts';
import './edges.css';

/*
 * The line between two cards. routes.ts says where it runs; this file draws it, in one of three looks to choose from:
 * ?lines=wires (the default), ?lines=curves or ?lines=metro. Once one is picked, the other two go.
 *   port, pitch: px between arrows on one side of a card, and between lines that run side by side.
 *   head: the arrowhead's length and half its width. path: how the line takes its corners.
 */
const corner = (r: number) => (_i: number, before: number, after: number): [number, number] => { const by = Math.min(r, before / 2, after / 2); return [by, by]; };
const LOOKS = {
  // Right angles with rounded corners, thin and grey at rest.
  wires: { port: 16, pitch: 8, head: [10, 4.5], path: (_r: Route, pts: Pt[]) => trace(pts, corner(14), true) },
  // Smooth bends that take as much of each corner as the cards around leave free. No bend is more than three times as
  // long as it is deep: lines that run side by side then bend alike, and stay side by side.
  curves: {
    port: 16, pitch: 8, head: [10, 5],
    path: (r: Route, pts: Pt[]) => trace(pts, (i, before, after) => { const [a, b] = reach(pts, i, before, after); const k = r.soft[i - 1] ?? 1; return [Math.min(a, 3 * b) * k, Math.min(b, 3 * a) * k]; }, true),
  },
  // Thick lines with 45 degree corners, close together where they share a stretch.
  metro: { port: 10, pitch: 6, head: [12, 6], path: (_r: Route, pts: Pt[]) => trace(pts, corner(10), false) },
} as const;
type Look = keyof typeof LOOKS;
const asked = new URLSearchParams(location.search).get('lines') ?? '';
const LOOK: Look = asked in LOOKS ? (asked as Look) : 'wires';
document.documentElement.dataset.lines = LOOK; // edges.css styles each look from here
const route = makeRouter(LOOKS[LOOK]);

type Data = { dashed: boolean; tree?: boolean; full?: string; route?: Route; c1?: string; c2?: string };
const SIDE: Record<Position, Side> = { [Position.Top]: 't', [Position.Right]: 'r', [Position.Bottom]: 'b', [Position.Left]: 'l' };
const side = (handle: string | null | undefined): Side => (handle === 'r' || handle === 'b' || handle === 'l' ? handle : 't'); // no handle named: React Flow takes the first, the top
const TONE = { yes: COLORS.green, no: COLORS.red } as const;

/**
 * The map's arrows and tree lines as React Flow draws them: each with its route (all worked out together, so they make
 * room for each other) and the colours of the two cards it joins. An answer (Yes, No) takes its own colour.
 */
export function withRoutes(nodes: AppNode[], edges: (AppEdge & { data?: { full?: string } })[]) {
  const boxes = new Map<string, Box & { color: string }>();
  for (const n of nodes) {
    if (n.type !== 'step' && n.type !== 'decision') continue;
    const z = sizeOf(n);
    boxes.set(n.id, { id: n.id, x: n.position.x, y: n.position.y, w: z.w, h: z.h, diamond: n.type === 'decision' || undefined, color: n.type === 'step' ? COLORS[n.data.color] : COLORS.yellow });
  }
  const routes = route([...boxes.values()], edges.map((e) => ({
    id: e.id, source: e.source, target: e.target, sourceSide: side(e.sourceHandle), targetSide: side(e.targetHandle),
    tree: e.className === 'tree' || undefined, label: typeof e.label === 'string' && e.label ? 14 + 6.4 * e.label.length : 0,
  })));
  return edges.map((e) => {
    const [from, to] = [boxes.get(e.source), boxes.get(e.target)];
    const answer = answerOf(e.data?.full);
    const tone = answer ? TONE[answer] : undefined;
    const data: Data = { dashed: !!e.data?.dashed, ...e.data, tree: e.className === 'tree' || undefined, route: routes.get(e.id), c1: tone ?? from?.color, c2: tone ?? to?.color };
    return { ...e, type: 'route', style: undefined, markerEnd: undefined, data };
  });
}

/** A card a pointed-at line joins, lit: a ring around it (around the diamond, for a decision). */
function Lit({ id }: { id: string }) {
  const n = useInternalNode(id);
  if (!n) return null;
  const { x, y } = n.internals.positionAbsolute;
  return <div className={`ed-lit${n.type === 'decision' ? ' diamond' : ''}`} style={{ transform: `translate(${x}px, ${y}px)`, width: n.measured.width, height: n.measured.height }} />;
}

/** Nothing of it changed: the same route (the router hands back the same object), the same words, state and colours. */
const same = (a: object = {}, b: object = {}) => Object.keys({ ...a, ...b }).every((k) => k === 'data' || (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);

const RouteEdge = memo(function RouteEdge({ id, source, target, data, label, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, interactionWidth = 20 }: EdgeProps<Edge<Data>>) {
  const [hot, setHot] = useState(false);
  const { tree, dashed, full, c1 = '#8b8b8b', c2 = c1 } = data ?? { dashed: false };
  // A board that hands over no route (the site board) gets the plain one between its two handles.
  const r = useMemo(() => data?.route ?? direct({ x: sourceX, y: sourceY }, SIDE[sourcePosition], { x: targetX, y: targetY }, SIDE[targetPosition]),
    [data?.route, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition]);
  const look = LOOKS[LOOK];
  if (tree) return <path className="react-flow__edge-path" fill="none" d={look.path(r, r.points)} />;

  const pts = r.points;
  const [a, b, y, z] = [pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]];
  const unit = (p: Pt, q: Pt) => ({ x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y) });
  const [out, into] = [unit(a, b), unit(y, z)];
  // The line stops inside the arrowhead, so its square end never shows past the tip.
  const [len, half] = look.head;
  const back = Math.min(len - 1.5, Math.max(0, Math.abs(z.x - y.x) + Math.abs(z.y - y.y) - 0.5));
  const d = look.path(r, [...pts.slice(0, -1), { x: z.x - into.x * back, y: z.y - into.y * back }]);
  const tone = answerOf(full ?? label);
  const paint = `ed-g-${id.replace(/[^\w-]/g, '_')}`;
  const shown = hot && full ? full : label;
  return (
    <g className={`ed${hot ? ' hot' : ''}${dashed ? ' loop' : ''}${tone ? ` ${tone}` : ''}`} style={{ '--c': c1, '--c2': c2 } as CSSProperties}
      onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)}>
      {LOOK === 'curves' && (
        <defs>
          <linearGradient id={paint} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={z.x} y2={z.y}><stop offset="0" stopColor={c1} /><stop offset="1" stopColor={c2} /></linearGradient>
        </defs>
      )}
      {/* The halo: where two lines cross, the one drawn later clearly passes over the other. */}
      <path className="ed-halo" d={d} />
      <path className="react-flow__edge-path ed-line" d={d} style={LOOK === 'curves' ? { stroke: `url(#${paint})` } : undefined} />
      {LOOK === 'curves' && <path className="ed-flow" d={d} />}
      <g transform={`translate(${z.x} ${z.y}) rotate(${(Math.atan2(into.y, into.x) * 180) / Math.PI})`}>
        <path className="ed-head" d={LOOK === 'metro' ? `M0,0 L${-len},${half} L${-len},${-half} Z` : `M0,0 L${-len},${half} L${-len + 2.5},0 L${-len},${-half} Z`} />
      </g>
      {LOOK === 'wires' && <circle className="ed-dot" cx={a.x + out.x * 3} cy={a.y + out.y * 3} r={2.4} />}
      {LOOK === 'metro' && <circle className="ed-ring" cx={a.x + out.x * 5.5} cy={a.y + out.y * 5.5} r={3.6} />}
      {interactionWidth ? <path className="react-flow__edge-interaction" d={d} fill="none" strokeOpacity={0} strokeWidth={interactionWidth} /> : null}
      {shown ? (
        <EdgeText x={r.label.x} y={r.label.y} label={shown} labelBgPadding={[7, 4]} labelBgBorderRadius={6}
          labelStyle={tone ? { fill: TONE[tone] } : undefined}
          // Solid background: the line never shows through the text.
          labelBgStyle={tone ? { fill: 'var(--surface)', stroke: `${TONE[tone]}80` } : { fill: 'var(--surface)' }} />
      ) : null}
      {/* Pointing at a line lights the two cards it joins. */}
      {hot && <EdgeLabelRenderer><Lit id={source} /><Lit id={target} /></EdgeLabelRenderer>}
    </g>
  );
}, (a, b) => same(a, b) && same(a.data, b.data));

export const edgeTypes = { route: RouteEdge };
