import type { Edge, Node } from '@xyflow/react';

// Touchpoint kinds. Icons live in nodes.tsx so this file stays free of React.
export const KIND_KEYS = [
  'start', 'ad', 'social', 'content', 'email', 'message', 'page', 'form',
  'call', 'booking', 'payment', 'community', 'data', 'system', 'task', 'goal',
] as const;
export type Kind = (typeof KIND_KEYS)[number];
/** The colour each kind of touchpoint gets when it is added. */
export const KIND_COLOR: Record<Kind, Color> = {
  start: 'green', ad: 'blue', social: 'pink', content: 'gray', email: 'blue', message: 'orange', page: 'yellow',
  form: 'yellow', call: 'red', booking: 'green', payment: 'green', community: 'pink', data: 'gray',
  system: 'gray', task: 'blue', goal: 'red',
};
/** Which answer an arrow carries: "Yes" (or the Italian "Sì") / "No" / neither. One rule for health, order, Feed and simulation. */
export const answerOf = (label: unknown): 'yes' | 'no' | null =>
  /^(yes|s[iì])$/i.test(String(label ?? '')) ? 'yes' : /^no$/i.test(String(label ?? '')) ? 'no' : null;
/** Pieces with something to write (the email, the ad, the page). Start, goal and checklist tasks have none. */
export const takesContent = (k: Kind) => k !== 'start' && k !== 'goal' && k !== 'task';

// One accent per color; cards tint their chip, border and glow from it, in dark and light.
export const COLORS = {
  yellow: '#e9b949',
  orange: '#f08a4b',
  pink: '#ec6fb0',
  blue: '#5b9dff',
  green: '#3fbf7f',
  red: '#ef6461',
  gray: '#8b8b8b',
} as const;
export type Color = keyof typeof COLORS;

// note = one-line description on the card; body = the real content (the email, the ad...) written in the feed.
// rate (0-1) and days are the piece's own numbers for the journey simulation.
// platform: an id from platforms.ts, or 'none'; unset = detected from the words.
// sections: the blocks of a page or form, top to bottom (Hero, Benefits, FAQ...), what a site builder needs.
// url: the live address of a page or form, shown embedded in the panel. todo: how to carry the step out, three short instructions.
export type Comment = { id: string; text: string; at: number; by?: 'claude' };
export type StepData = {
  label: string; kind: Kind; color: Color; note?: string; body?: string; emoji?: string; done?: boolean;
  rate?: number; days?: number; platform?: string; comments?: Comment[]; sections?: string[]; url?: string; todo?: string[];
};
/** Pieces that are built as pages on the site, so they have sections and go into the build prompt. */
export const hasSections = (k: Kind) => k === 'page' || k === 'form';
export type DecisionData = { label: string; rate?: number };
export type LaneData = { label: string; color: Color };
export type NoteData = { text: string };

export type StepNode = Node<StepData, 'step'>;
export type DecisionNode = Node<DecisionData, 'decision'>;
export type LaneNode = Node<LaneData, 'lane'>;
export type NoteNode = Node<NoteData, 'note'>;
export type AppNode = StepNode | DecisionNode | LaneNode | NoteNode;

export type EdgeData = { dashed: boolean };
export type AppEdge = Edge<EdgeData>;

/**
 * goal: what the journey is for, in one line (the outcome to reach). topic: what it is about and for whom.
 * Together they are the brief Claude writes every step and every instruction from.
 */
export type MapDoc = { version: 1; name: string; description?: string; goal?: string; topic?: string; nodes: AppNode[]; edges: AppEdge[] };

export type EdgeSpec = {
  id?: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  dashed?: boolean;
};

let edgeSeq = 0;

export function makeEdge(e: EdgeSpec): AppEdge {
  const edge: AppEdge = {
    id: e.id ?? `e${++edgeSeq}-${e.source}-${e.target}`,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
    type: 'smoothstep',
    markerEnd: { type: 'arrowclosed', width: 18, height: 18 },
    data: { dashed: !!e.dashed },
  };
  // Rounder corners than the default; pathOptions exists on smoothstep edges at runtime but not on the generic Edge type.
  Object.assign(edge, { pathOptions: { borderRadius: 14 } });
  if (e.label) edge.label = e.label;
  if (e.dashed) edge.style = { strokeDasharray: '6 5' };
  return edge;
}

// Drop undefined keys so a saved file round-trips to the same JSON.
export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
// Purple was retired: maps saved with it come back gray.
const color = (v: unknown): Color => (typeof v === 'string' && v in COLORS ? (v as Color) : v === 'purple' ? 'gray' : 'yellow');
const kind = (v: unknown): Kind =>
  (KIND_KEYS as readonly string[]).includes(v as string) ? (v as Kind) : 'page';
const unit = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : undefined);
const daysNum = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 365 ? v : undefined);
const platform = (v: unknown) => (typeof v === 'string' && /^[a-z0-9]{1,30}$/.test(v) ? v : undefined);
const comments = (v: unknown) => {
  if (!Array.isArray(v)) return undefined;
  const list = v.slice(0, 200).map((c) => obj(c)).filter((c) => typeof c.text === 'string' && c.text)
    .map((c) => compact({ id: str(c.id, 40) || Math.random().toString(36).slice(2, 10), text: str(c.text, 2000), at: num(c.at), by: c.by === 'claude' ? ('claude' as const) : undefined }));
  return list.length ? list : undefined;
};
const sections = (v: unknown) => {
  if (!Array.isArray(v)) return undefined;
  const list = v.slice(0, 40).filter((x) => typeof x === 'string').map((x) => str(x, 120)).filter(Boolean);
  return list.length ? list : undefined;
};
const lines = (v: unknown, max: number, len: number) => {
  if (!Array.isArray(v)) return undefined;
  const list = v.slice(0, max).filter((x) => typeof x === 'string').map((x) => str(x, len)).filter(Boolean);
  return list.length ? list : undefined;
};
const webUrl = (v: unknown) => (typeof v === 'string' && /^https?:\/\/[^\s]{3,500}$/.test(v) ? v : undefined);
const handle = (v: unknown) => (['t', 'r', 'b', 'l'].includes(v as string) ? (v as string) : null);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};

function cleanNode(raw: unknown): AppNode | null {
  const n = obj(raw);
  const id = str(n.id, 100);
  if (!id) return null;
  const p = obj(n.position);
  const position = { x: num(p.x), y: num(p.y) };
  const d = obj(n.data);
  switch (n.type) {
    case 'step':
      return {
        id, type: 'step', position,
        data: compact({
          label: str(d.label), kind: kind(d.kind), color: color(d.color),
          note: str(d.note) || undefined, body: str(d.body, 20000) || undefined, emoji: str(d.emoji, 8) || undefined,
          done: d.done === true ? true : undefined,
          rate: unit(d.rate), days: daysNum(d.days), platform: platform(d.platform), comments: comments(d.comments),
          sections: sections(d.sections), url: webUrl(d.url), todo: lines(d.todo, 10, 300),
        }),
      };
    case 'decision':
      return { id, type: 'decision', position, data: compact({ label: str(d.label), rate: unit(d.rate) }) };
    case 'lane':
      return {
        id, type: 'lane', position, zIndex: -1,
        width: num(n.width) || 400, height: num(n.height) || 300,
        data: { label: str(d.label), color: color(d.color) },
      };
    case 'note':
      return compact({
        id, type: 'note' as const, position, width: num(n.width) || 200,
        height: num(n.height) || undefined, data: { text: str(d.text) },
      });
  }
  return null;
}

// Every map from outside (file, share link, browser storage) passes through here:
// only known fields survive, so a crafted file cannot inject styles or props.
export function sanitize(raw: unknown): MapDoc {
  const r = obj(raw);
  if (!Array.isArray(r.nodes) || !Array.isArray(r.edges)) throw new Error('This is not a Sitemap Studio map.');
  if (r.nodes.length > 2000 || r.edges.length > 5000) throw new Error('Map too large.');
  const nodes = r.nodes.map(cleanNode).filter((n): n is AppNode => n !== null);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = r.edges.flatMap((raw) => {
    const e = obj(raw);
    const source = str(e.source, 100);
    const target = str(e.target, 100);
    if (!ids.has(source) || !ids.has(target)) return [];
    return [makeEdge({
      id: str(e.id, 200) || undefined, source, target,
      sourceHandle: handle(e.sourceHandle), targetHandle: handle(e.targetHandle),
      label: str(e.label, 200), dashed: obj(e.data).dashed === true,
    })];
  });
  return compact({ version: 1 as const, name: str(r.name, 120) || 'Untitled map', description: str(r.description, 600) || undefined,
    goal: str(r.goal, 300) || undefined, topic: str(r.topic, 600) || undefined, nodes, edges });
}
