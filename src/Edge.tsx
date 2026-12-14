import { memo, useMemo, useState, type CSSProperties } from 'react';
import { EdgeLabelRenderer, EdgeText, Position, useInternalNode, type Edge, type EdgeProps } from '@xyflow/react';
import { COLORS, answerOf, type AppEdge, type AppNode } from './model.ts';
import { sizeOf } from './flow.ts';
import { direct, makeRouter, trace, type Box, type Pt, type Route, type Side } from './routes.ts';
import './edges.css';

/*
 * The line between two cards. routes.ts says where it runs; this file draws it: a thick line in the colour of the card
 * it leaves, its corners cut at 45 degrees, a ring where it leaves and an arrowhead where it arrives.
 */
const HEAD = [12, 6]; // the arrowhead's length and half its width
const path = (pts: Pt[]) => trace(pts, (_i, before, after) => Math.min(10, before / 2, after / 2));
const SPACING = { port: 10, pitch: 6, stub: 18 }; // px between arrows on one side of a card, between lines that run side by side, and of straight line out of a card and into one
const route = makeRouter();

type Data = { dashed: boolean; tree?: boolean; full?: string; route?: Route; c?: string };
const SIDE: Record<Position, Side> = { [Position.Top]: 't', [Position.Right]: 'r', [Position.Bottom]: 'b', [Position.Left]: 'l' };
const side = (handle: string | null | undefined): Side => (handle === 'r' || handle === 'b' || handle === 'l' ? handle : 't'); // no handle named: React Flow takes the first, the top
const TONE = { yes: COLORS.green, no: COLORS.red } as const;

/**
 * The map's arrows and tree lines as React Flow draws them: each with its route (all worked out together, so they make
 * room for each other) and the colour of the card it leaves. An answer (Yes, No) takes its own colour.
 * The lines keep off every card, decision, note and lane of `nodes` that is not hidden.
 */
export function withRoutes(nodes: AppNode[], edges: (AppEdge & { data?: { full?: string } })[]) {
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
  })), lanes, SPACING);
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
  return <div className={`ed-lit${n.type === 'decision' ? ' diamond' : ''}`} style={{ transform: `translate(${x}px, ${y}px)`, width: n.measured.width, height: n.measured.height }} />;
}

/** Nothing of it changed: the same route (the router hands back the same object), the same words, state and colours. */
const same = (a: object = {}, b: object = {}) => Object.keys({ ...a, ...b }).every((k) => k === 'data' || (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);

const RouteEdge = memo(function RouteEdge({ source, target, data, label, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, interactionWidth = 20 }: EdgeProps<Edge<Data>>) {
  const [hot, setHot] = useState(false);
  const { tree, dashed, full, c = '#8b8b8b' } = data ?? { dashed: false };
  // A board that hands over no route (the site board) gets the plain one between its two handles.
  const r = useMemo(() => data?.route ?? direct({ x: sourceX, y: sourceY }, SIDE[sourcePosition], { x: targetX, y: targetY }, SIDE[targetPosition]),
    [data?.route, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition]);
  if (tree) return <path className="react-flow__edge-path" fill="none" d={path(r.points)} />;

  const pts = r.points;
  const [a, b, y, z] = [pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]];
  const unit = (p: Pt, q: Pt) => ({ x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y) });
  const [out, into] = [unit(a, b), unit(y, z)];
  // The line stops inside the arrowhead, so its square end never shows past the tip.
  const [len, half] = HEAD;
  const back = Math.min(len - 1.5, Math.max(0, Math.abs(z.x - y.x) + Math.abs(z.y - y.y) - 0.5));
  const d = path([...pts.slice(0, -1), { x: z.x - into.x * back, y: z.y - into.y * back }]);
  const tone = answerOf(full ?? label);
  const shown = hot && full ? full : label;
  return (
    <g className={`ed${hot ? ' hot' : ''}${dashed ? ' loop' : ''}${tone ? ` ${tone}` : ''}`} style={{ '--c': c } as CSSProperties}
      onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)}>
      {/* The halo: where two lines cross, the one drawn later clearly passes over the other. */}
      <path className="ed-halo" d={d} />
      <path className="react-flow__edge-path ed-line" d={d} />
      <g transform={`translate(${z.x} ${z.y}) rotate(${(Math.atan2(into.y, into.x) * 180) / Math.PI})`}>
        <path className="ed-head" d={`M0,0 L${-len},${half} L${-len},${-half} Z`} />
      </g>
      <circle className="ed-ring" cx={a.x + out.x * 5.5} cy={a.y + out.y * 5.5} r={3.6} />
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
