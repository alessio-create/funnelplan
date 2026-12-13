import { answerOf, type AppEdge, type AppNode, type Kind } from './model.ts';

/*
 * Journey simulation: a crowd of people enters at the start, and at every piece each person
 * either moves on (with that piece's rate) or drops out; decisions send them down Yes or No.
 * The time spent at a piece is random around its average days.
 *
 * The default rates and days below are EXAMPLE ASSUMPTIONS to get a first picture,
 * not industry benchmarks. Every piece can carry its own rate and days.
 */
export const EXAMPLE_RATE: Record<Kind, number> = {
  start: 1, ad: 0.02, social: 0.03, content: 0.05, email: 0.2, message: 0.1, page: 0.3, form: 0.5,
  call: 0.4, booking: 0.6, payment: 0.7, community: 0.3, data: 1, system: 1, task: 1, goal: 1,
};
export const EXAMPLE_DAYS: Record<Kind, number> = {
  start: 0, ad: 0.5, social: 1, content: 2, email: 2, message: 2, page: 0.2, form: 0.2,
  call: 3, booking: 2, payment: 1, community: 7, data: 1, system: 1, task: 2, goal: 0,
};
export const EXAMPLE_YES = 0.5;

export type SimParams = { people: number; days: number; seed?: number };
export type Hop = { edge: string; from: string; to: string; t0: number; t1: number };
export type Journey = { start: string; entered: number; hops: Hop[]; converted: boolean; dropped: boolean };
export type SimResult = {
  journeys: Journey[];
  visits: Map<string, number>;
  entered: number;
  converted: number;
  medianDays: number | null;
  goals: Set<string>;
};

type Piece = Extract<AppNode, { type: 'step' | 'decision' }>;
const isPiece = (n: AppNode): n is Piece => n.type === 'step' || n.type === 'decision';

export const rateOf = (n: Piece) =>
  n.data.rate ?? (n.type === 'decision' ? EXAMPLE_YES : EXAMPLE_RATE[n.data.kind]);
export const daysOf = (n: Piece) => (n.type === 'decision' ? 0 : n.data.days ?? EXAMPLE_DAYS[n.data.kind]);

/** Small seeded random generator, so the same map always tells the same story. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulate(nodes: AppNode[], edges: AppEdge[], { people, days, seed = 7 }: SimParams): SimResult {
  const rand = seeded(seed);
  const pieces = nodes.filter(isPiece);
  const byId = new Map(pieces.map((n) => [n.id, n]));
  const out = new Map<string, AppEdge[]>();
  const hasIn = new Set<string>();
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
    if (!e.data?.dashed) hasIn.add(e.target);
  }
  const starts = pieces.filter((n) => n.type === 'step' && n.data.kind === 'start').map((n) => n.id);
  if (!starts.length) starts.push(...pieces.filter((n) => !hasIn.has(n.id)).map((n) => n.id));
  // Conversion = reaching a goal; with no goal on the map, any piece where the arrows end.
  let goals = new Set(pieces.filter((n) => n.type === 'step' && n.data.kind === 'goal').map((n) => n.id));
  if (!goals.size) goals = new Set(pieces.filter((n) => !out.has(n.id)).map((n) => n.id));

  const visits = new Map<string, number>();
  const bump = (id: string) => visits.set(id, (visits.get(id) ?? 0) + 1);
  const journeys: Journey[] = [];
  const times: number[] = [];
  const wait = (mean: number) => (mean > 0 ? -Math.log(1 - rand()) * mean : 0.02);

  for (let i = 0; starts.length && i < people; i++) {
    const start = starts[i % starts.length];
    const entered = rand() * days;
    const j: Journey = { start, entered, hops: [], converted: false, dropped: false };
    let at = start;
    let t = entered;
    bump(at);
    for (let guard = 0; guard < 60; guard++) {
      if (goals.has(at)) { j.converted = true; times.push(t - entered); break; }
      const n = byId.get(at)!;
      const outs = out.get(at) ?? [];
      if (!outs.length) { j.dropped = true; break; }
      let next: AppEdge;
      if (n.type === 'decision') {
        const yes = outs.find((e) => answerOf(e.label) === 'yes');
        const no = outs.find((e) => answerOf(e.label) === 'no');
        next = (rand() < rateOf(n) ? yes : no) ?? outs[Math.floor(rand() * outs.length)];
      } else {
        if (rand() >= rateOf(n)) { j.dropped = true; break; }
        next = outs[Math.floor(rand() * outs.length)];
      }
      const t1 = t + wait(daysOf(n));
      if (t1 > days) break; // still on the way when the window closes
      j.hops.push({ edge: next.id, from: at, to: next.target, t0: t, t1 });
      at = next.target;
      t = t1;
      bump(at);
    }
    journeys.push(j);
  }
  times.sort((a, b) => a - b);
  return {
    journeys, visits, goals,
    entered: journeys.length,
    converted: times.length,
    medianDays: times.length ? times[Math.floor(times.length / 2)] : null,
  };
}

/** Where most people leave: the piece the most journeys stopped at without converting, and how many reached it. */
export function biggestDrop(r: SimResult): { id: string; left: number; reached: number } | null {
  const left = new Map<string, number>();
  for (const j of r.journeys) {
    if (!j.dropped) continue;
    const at = j.hops.length ? j.hops[j.hops.length - 1].to : j.start;
    left.set(at, (left.get(at) ?? 0) + 1);
  }
  let best: { id: string; left: number; reached: number } | null = null;
  for (const [id, n] of left) if (!best || n > best.left) best = { id, left: n, reached: r.visits.get(id) ?? n };
  return best;
}

/** How many people have reached each piece by day `t`. */
export function visitsAt(result: SimResult, t: number) {
  const seen = new Map<string, number>();
  const bump = (id: string) => seen.set(id, (seen.get(id) ?? 0) + 1);
  let converted = 0;
  let entered = 0;
  for (const j of result.journeys) {
    if (j.entered > t) continue;
    entered++;
    bump(j.start);
    let last = j.start;
    for (const h of j.hops) { if (h.t1 > t) break; bump(h.to); last = h.to; }
    if (result.goals.has(last)) converted++;
  }
  return { seen, converted, entered };
}
