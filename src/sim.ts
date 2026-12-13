import { answerOf, type AppEdge, type AppNode, type Kind, type Niche, type Plan, type StepNode } from './model.ts';
import { bench, type Bench } from './benchmarks.ts';
import { platformOf } from './platforms.ts';

/*
 * Journey simulation: a crowd of people moves through the map, and at every piece each person either moves on
 * (with that piece's rate) or drops out; decisions send them down Yes or No. The time spent at a piece is random
 * around its average days.
 *
 * Where the people come from: the plan. A step with a budget or posts brings in its own views, the people who
 * click enter the journey there, and `forecast` reads the result back as one row per channel. A map with no such
 * step still takes a plain number of people at the start.
 *
 * A rate with no number of the person's own comes from a published benchmark where one exists (src/benchmarks.ts).
 * Every other default rate, and every default number of days, is an EXAMPLE ASSUMPTION to get a first picture.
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

export type SimParams = { people: number; days: number; seed?: number; niche?: Niche };
export type Hop = { edge: string; from: string; to: string; t0: number; t1: number };
/** start: the piece the person entered at (with sources, the source they came from). */
export type Journey = { start: string; entered: number; hops: Hop[]; converted: boolean; dropped: boolean };
/**
 * Every count is in real people. scale: how many people one journey stands for (1 without sources).
 * seen and clicks: the views and the clicks of each source over the window; empty when nobody comes in from the plan.
 */
export type SimResult = {
  journeys: Journey[];
  visits: Map<string, number>;
  entered: number;
  converted: number;
  medianDays: number | null;
  goals: Set<string>;
  scale: number;
  seen: Map<string, number>;
  clicks: Map<string, number>;
};

type Piece = Extract<AppNode, { type: 'step' | 'decision' }>;
const isPiece = (n: AppNode): n is Piece => n.type === 'step' || n.type === 'decision';

/** A number in use and where it comes from: the person's own, a published benchmark, or an example assumption. */
export type Rate = { value: number; from: 'yours' | 'benchmark' | 'example'; bench?: Bench };
/** The share that moves on from a piece: its own rate, else the published one for its kind, platform and niche, else the example. */
export function rateOf(n: Piece, niche: Niche = 'all'): Rate {
  if (n.data.rate !== undefined) return { value: n.data.rate, from: 'yours' };
  if (n.type === 'decision') return { value: EXAMPLE_YES, from: 'example' };
  const b = bench('rate', { kind: n.data.kind, platform: platformOf(n.data)?.id, niche });
  return b ? { value: b.value, from: 'benchmark', bench: b } : { value: EXAMPLE_RATE[n.data.kind], from: 'example' };
}
export const daysOf = (n: Piece) => (n.type === 'decision' ? 0 : n.data.days ?? EXAMPLE_DAYS[n.data.kind]);

/** The kinds of step that can bring people in by themselves: only these are read as sources. */
export const REACH_KINDS: Kind[] = ['ad', 'social', 'content', 'email', 'message', 'community', 'call'];
/** How a channel is planned: an ad by its budget, posts by their number and views, a list by the people it reaches. */
export const reachMode = (k: Kind): 'ad' | 'posts' | 'list' => (k === 'ad' ? 'ad' : k === 'social' || k === 'content' ? 'posts' : 'list');

/** A reach number in use: the person's own or the published one; undefined where neither exists. */
export type Field = { value: number; from: 'yours' | 'benchmark'; bench?: Bench } | undefined;
const field = (own: number | undefined, b: Bench | undefined): Field => (own !== undefined ? { value: own, from: 'yours' } : b && { value: b.value, from: 'benchmark', bench: b });

/**
 * What a step brings in over the window. Views = paid + organic:
 *   paid: budget / CPM x 1,000; or, bought by the click (search), clicks = budget / CPC and views = clicks / rate;
 *   organic: posts x views per post; with no posts, `views` alone (people reached once).
 * Clicks = views x the step's rate. byClick: the cost in use is a CPC. Each number says where it comes from.
 */
export function reachOf(n: StepNode, niche: Niche = 'all') {
  const r = n.data.reach ?? {};
  const platform = platformOf(n.data)?.id;
  const rate = rateOf(n, niche);
  const cpm = bench('cpm', { platform, niche });
  const cpc = bench('cpc', { platform, niche });
  const byClick = r.cpm === undefined && (r.cpc !== undefined || (!cpm && !!cpc));
  const cost = byClick ? field(r.cpc, cpc) : field(r.cpm, cpm);
  const perPost = field(r.views, bench('views', { platform, followers: r.followers }));
  const budget = r.budget ?? 0;
  const paidClicks = budget && cost && byClick ? budget / cost.value : 0;
  const paid = !budget || !cost ? 0 : byClick ? (rate.value > 0 ? paidClicks / rate.value : 0) : (budget / cost.value) * 1000;
  const organic = r.posts ? r.posts * (perPost?.value ?? 0) : r.views ?? 0;
  return { byClick, cost, perPost, rate, paid, organic, views: paid + organic, clicks: (byClick ? paidClicks : paid * rate.value) + organic * rate.value, spend: budget };
}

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

// With sources the crowd is always this many journeys, each standing for `scale` people: a campaign of a million
// clicks stays fast, and one of forty clicks is not decided by the luck of forty draws.
const CROWD = 20000;

export function simulate(nodes: AppNode[], edges: AppEdge[], { people, days, seed = 7, niche = 'all' }: SimParams): SimResult {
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
  const rate = new Map(pieces.map((n) => [n.id, rateOf(n, niche).value]));

  /*
   * Emails and messages in a row are a sequence, not a chain of gates. Someone who clicks goes where the sequence
   * leads: the email's own arrows that are not "the next email", or with none, those of the next email, and so on
   * down. Someone who does not click receives the next email, if there is one.
   */
  const inSequence = (id: string) => { const n = byId.get(id); return n?.type === 'step' && (n.data.kind === 'email' || n.data.kind === 'message'); };
  const nextInSequence = (id: string) => (out.get(id) ?? []).filter((e) => !e.data?.dashed && inSequence(e.target));
  const afterClick = (id: string): AppEdge[] => {
    const seen = new Set<string>();
    for (let cur: string | undefined = id; cur && !seen.has(cur); cur = nextInSequence(cur)[0]?.target) {
      seen.add(cur);
      const own = (out.get(cur) ?? []).filter((e) => e.data?.dashed || !inSequence(e.target));
      if (own.length) return own;
    }
    return [];
  };

  // The sources: steps whose budget or posts bring views in. Their clickers are the crowd.
  const seen = new Map<string, number>();
  const clicks = new Map<string, number>();
  const sources: { id: string; share: number[] }[] = []; // share: of the clickers, who clicks at which email of the sequence
  for (const n of pieces) {
    if (n.type !== 'step' || !n.data.reach || !REACH_KINDS.includes(n.data.kind)) continue;
    const r = reachOf(n, niche);
    if (!(r.views > 0)) continue;
    seen.set(n.id, r.views);
    if (!inSequence(n.id)) { clicks.set(n.id, r.clicks); sources.push({ id: n.id, share: [1] }); continue; }
    // A list that receives a sequence: each email is clicked by its rate of the people who have not clicked yet.
    const share: number[] = [];
    let left = 1;
    const walked = new Set<string>();
    for (let cur: string | undefined = n.id; cur && !walked.has(cur); cur = nextInSequence(cur)[0]?.target) {
      walked.add(cur);
      share.push(left * rate.get(cur)!);
      left *= 1 - rate.get(cur)!;
    }
    clicks.set(n.id, r.views * (1 - left));
    sources.push({ id: n.id, share: share.map((x) => x / (1 - left || 1)) });
  }
  const totalClicks = [...clicks.values()].reduce((a, b) => a + b, 0);
  const crowd = sources.map((s) => (totalClicks > 0 ? Math.round((CROWD * clicks.get(s.id)!) / totalClicks) : 0));
  const simulated = crowd.reduce((a, b) => a + b, 0);
  const scale = sources.length ? (simulated ? totalClicks / simulated : 0) : 1;

  const count = new Map<string, number>();
  const bump = (id: string) => count.set(id, (count.get(id) ?? 0) + 1);
  const journeys: Journey[] = [];
  const times: number[] = [];

  /** One person from `start`. unclicked: how many emails of the source's sequence they let pass before clicking; -1 = no source, every gate is rolled. */
  const walk = (start: string, rand: () => number, unclicked: number) => {
    const wait = (mean: number) => (mean > 0 ? -Math.log(1 - rand()) * mean : 0.02);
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
      // Someone who came in from a source has already clicked it: that gate is not rolled again.
      const passes = () => (unclicked > 0 ? (unclicked--, false) : unclicked === 0 ? (unclicked = -1, true) : rand() < rate.get(at)!);
      let next: AppEdge;
      if (n.type === 'decision') {
        const yes = outs.find((e) => answerOf(e.label) === 'yes');
        const no = outs.find((e) => answerOf(e.label) === 'no');
        next = (rand() < rate.get(at)! ? yes : no) ?? outs[Math.floor(rand() * outs.length)];
      } else {
        const ways = inSequence(at) ? (passes() ? afterClick(at) : nextInSequence(at)) : passes() ? outs : [];
        if (!ways.length) { j.dropped = true; break; }
        next = ways[Math.floor(rand() * ways.length)];
      }
      const t1 = t + wait(daysOf(n));
      if (t1 > days) break; // still on the way when the window closes
      j.hops.push({ edge: next.id, from: at, to: next.target, t0: t, t1 });
      at = next.target;
      t = t1;
      bump(at);
    }
    journeys.push(j);
  };

  if (sources.length) {
    // Each person has their own random stream, named by their source and their number in it: a bigger budget adds
    // people and leaves the fate of the ones already there as it was, so a forecast never falls when a budget rises.
    sources.forEach((s, si) => {
      for (let k = 0; k < crowd[si]; k++) {
        const rand = seeded(seed ^ Math.imul(si + 1, 0x85ebca6b) ^ Math.imul(k + 1, 0x9e3779b1));
        let u = rand();
        let at = 0;
        while (at < s.share.length - 1 && u >= s.share[at]) u -= s.share[at++];
        walk(s.id, rand, at);
      }
    });
  } else {
    const rand = seeded(seed);
    for (let i = 0; starts.length && i < people; i++) walk(starts[i % starts.length], rand, -1);
  }
  times.sort((a, b) => a - b);
  return {
    journeys, goals, scale, seen, clicks,
    visits: new Map([...count].map(([id, n]) => [id, Math.round(n * scale)])),
    entered: Math.round(journeys.length * scale),
    converted: Math.round(times.length * scale),
    medianDays: times.length ? times[Math.floor(times.length / 2)] : null,
  };
}

export type ForecastRow = { id: string; label: string; views: number; clicks: number; reached: number; cost: number; perResult: number | null };
/** short: how many people the forecast is under the target; 0 = on track; null = no target set. */
export type Forecast = { rows: ForecastRow[]; total: Omit<ForecastRow, 'id' | 'label'>; target: number | null; short: number | null };

/**
 * The simulation read back as a plan: one row per channel (its views, its clicks, how many of its people reached the
 * goal in the window, what it cost and the cost of each result), the totals, and the totals against the plan's target.
 * A channel with a budget but no views yet (no cost per 1,000 views to go by) still shows what it costs.
 */
export function forecast(result: SimResult, nodes: AppNode[], plan: Plan = {}): Forecast {
  const done = new Map<string, number>();
  for (const j of result.journeys) if (j.converted) done.set(j.start, (done.get(j.start) ?? 0) + 1);
  const per = (cost: number, reached: number) => (cost > 0 && reached > 0 ? cost / reached : null);
  const rows: ForecastRow[] = [];
  for (const n of nodes) {
    if (n.type !== 'step' || !REACH_KINDS.includes(n.data.kind)) continue;
    const cost = n.data.reach?.budget ?? 0;
    if (!result.seen.has(n.id) && !cost) continue;
    const reached = (done.get(n.id) ?? 0) * result.scale;
    rows.push({ id: n.id, label: n.data.label, views: result.seen.get(n.id) ?? 0, clicks: result.clicks.get(n.id) ?? 0, reached, cost, perResult: per(cost, reached) });
  }
  const sum = (k: 'views' | 'clicks' | 'reached' | 'cost') => rows.reduce((a, r) => a + r[k], 0);
  const total = { views: sum('views'), clicks: sum('clicks'), reached: sum('reached'), cost: sum('cost'), perResult: per(sum('cost'), sum('reached')) };
  const target = plan.target ?? null;
  return { rows, total, target, short: target === null ? null : Math.max(0, target - total.reached) };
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
  return best && { ...best, left: Math.round(best.left * r.scale) };
}

/** How many people have reached each piece by day `t`. */
export function visitsAt(result: SimResult, t: number) {
  const count = new Map<string, number>();
  const bump = (id: string) => count.set(id, (count.get(id) ?? 0) + 1);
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
  const real = (n: number) => Math.round(n * result.scale);
  return { seen: new Map([...count].map(([id, n]) => [id, real(n)])), converted: real(converted), entered: real(entered) };
}
