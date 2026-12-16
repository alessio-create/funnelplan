import { answerOf, capturesLead, isThankYou, needsLead, postsInWindow, postsOf, type AppEdge, type AppNode, type Kind, type Niche, type Plan, type StepNode } from './model.ts';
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
 * Leads: an email, a message or a call only reaches someone who left their contact. A person becomes a lead by moving
 * on from a step that captures leads (a form, a booking, a payment) or by arriving on a thank-you page; people on a
 * list the person owns are leads already. Whoever is not a lead stops at an email, a message or a call that is no such list.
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

/** start: the first day of the plan's window (today when unset): the posts a calendar has inside the window are the ones counted. */
export type SimParams = { people: number; days: number; seed?: number; niche?: Niche; start?: string };
/** The plan's window, as `reachOf` reads it: its first day and its length. */
export type Window = Pick<Plan, 'start' | 'days'>;
export type Hop = { edge: string; from: string; to: string; t0: number; t1: number };
/**
 * start: the piece the person entered at (with sources, the source they came from). lead: the day they left their
 * contact and became a lead; unset for someone who never did, or who was on a list the person owns all along.
 */
export type Journey = { start: string; entered: number; hops: Hop[]; converted: boolean; dropped: boolean; lead?: number };
/**
 * Every count is in real people. scale: how many people one journey stands for (1 without sources).
 * seen and clicks: the views and the clicks of each source over the window; empty when nobody comes in from the plan.
 * leads: the people who became leads in the window.
 */
export type SimResult = {
  journeys: Journey[];
  visits: Map<string, number>;
  entered: number;
  converted: number;
  leads: number;
  medianDays: number | null;
  goals: Set<string>;
  scale: number;
  seen: Map<string, number>;
  clicks: Map<string, number>;
};

type Piece = Extract<AppNode, { type: 'step' | 'decision' }>;
const isPiece = (n: AppNode): n is Piece => n.type === 'step' || n.type === 'decision';

/**
 * A number in use and where it comes from: the person's own, a published benchmark, an example assumption, everyone
 * (a step that happens by itself), or counted on the page before (`page`: a form, a booking or a payment whose pages
 * already carry the landing-page figure, which is the share who send it).
 */
export type Rate = { value: number; from: 'yours' | 'benchmark' | 'example' | 'automatic' | 'page'; bench?: Bench };
type MapView = { nodes: AppNode[]; edges: AppEdge[] };
const SENDS = ['form', 'booking', 'payment'];
/** The steps one arrow away, looking through decisions; loops back (dashed) left out. back: the steps before instead. */
function nextSteps({ nodes, edges }: MapView, id: string, back = false, seen = new Set([id])): AppNode[] {
  return edges.filter((e) => !e.data?.dashed && (back ? e.target : e.source) === id).flatMap((e) => {
    const to = back ? e.source : e.target;
    if (seen.has(to)) return [];
    seen.add(to);
    const n = nodes.find((m) => m.id === to);
    return !n ? [] : n.type === 'decision' ? nextSteps({ nodes, edges }, to, back, seen) : [n];
  });
}
/**
 * The share that moves on from a piece: its own rate, else the published one for its kind, platform and niche, else the example.
 * map: the map the piece is on. The published page figure is a landing page's conversion (the share who send its form,
 * book or buy), so with the map it is used only where it measures that: on a page with a form, or one that leads to a
 * form, a booking, a payment or the goal. A page that only leads to other pages takes the example; and a form, a
 * booking or a payment reached only from such converting pages lets everyone on, so the conversion is counted once.
 */
export function rateOf(n: Piece, niche: Niche = 'all', map?: MapView): Rate {
  if (n.data.rate !== undefined) return { value: n.data.rate, from: 'yours' };
  if (n.type === 'decision') return { value: EXAMPLE_YES, from: 'example' };
  // Nobody has to act on a step that happens by itself: everyone who gets it goes on.
  if (n.data.auto) return { value: 1, from: 'automatic' };
  const kind = n.data.kind;
  if (map && kind === 'page' && !capturesLead(n) && !nextSteps(map, n.id).some((m) => m.type === 'step' && (SENDS.includes(m.data.kind) || m.data.kind === 'goal'))) {
    return { value: EXAMPLE_RATE.page, from: 'example' };
  }
  if (map && SENDS.includes(kind)) {
    const before = nextSteps(map, n.id, true);
    if (before.length && before.every((m) => m.type === 'step' && m.data.kind === 'page' && !m.data.auto && !capturesLead(m))) return { value: 1, from: 'page' };
  }
  const b = bench('rate', { kind, platform: platformOf(n.data)?.id, niche });
  return b ? { value: b.value, from: 'benchmark', bench: b } : { value: EXAMPLE_RATE[kind], from: 'example' };
}
export const daysOf = (n: Piece) => (n.type === 'decision' ? 0 : n.data.days ?? EXAMPLE_DAYS[n.data.kind]);

/** The kinds of step that can bring people in by themselves: only these are read as sources. */
export const REACH_KINDS: Kind[] = ['ad', 'social', 'content', 'email', 'message', 'community', 'call'];
/** How a channel is planned: an ad by its budget, posts by their number and views, a list by the people it reaches. */
export const reachMode = (k: Kind): 'ad' | 'posts' | 'list' => (k === 'ad' ? 'ad' : k === 'social' || k === 'content' ? 'posts' : 'list');
/**
 * A channel of the plan: an ad, posts or content wherever they sit; an email, a message, a community or a call when
 * nothing leads to it but the start, or once it has reach numbers.
 */
export function isChannel(n: AppNode, nodes: AppNode[], edges: AppEdge[]): n is StepNode {
  if (n.type !== 'step' || !REACH_KINDS.includes(n.data.kind)) return false;
  if (reachMode(n.data.kind) !== 'list' || n.data.reach) return true;
  const starts = new Set(nodes.filter((x) => x.type === 'step' && x.data.kind === 'start').map((x) => x.id));
  return !edges.some((e) => e.target === n.id && e.source !== n.id && !e.data?.dashed && !starts.has(e.source));
}

/**
 * Who can be written to. lists: the emails, messages and calls whose people are leads already, because the step is a
 * channel of the plan (a list the person owns) or says so itself (`lead`). gated: every other email, message and call:
 * only a lead receives it. captures: the steps where people leave their contact and become leads.
 * One reading of the map for the health check and the simulation.
 */
export function leadSteps(nodes: AppNode[], edges: AppEdge[]) {
  const lists = new Set<string>(), gated = new Set<string>(), captures = new Set<string>();
  for (const n of nodes) {
    if (n.type === 'step' && needsLead(n)) (n.data.lead === true || isChannel(n, nodes, edges) ? lists : gated).add(n.id);
    else if (capturesLead(n)) captures.add(n.id);
  }
  return { lists, gated, captures };
}

/** A reach number in use: the person's own or the published one; undefined where neither exists. */
export type Field = { value: number; from: 'yours' | 'benchmark'; bench?: Bench } | undefined;
const field = (own: number | undefined, b: Bench | undefined): Field => (own !== undefined ? { value: own, from: 'yours' } : b && { value: b.value, from: 'benchmark', bench: b });

/**
 * What a step brings in over the window. Views = paid + organic:
 *   paid: budget / CPM x 1,000; or, bought by the click (search), clicks = budget / CPC and views = clicks / rate;
 *   organic: posts x views per post; with no posts, `views` alone (people reached once).
 * The posts are the number the person typed; with none typed, the posts on the channel's calendar dated inside the
 * plan's window (`win`). calendar: how many those are. An ad is planned by its budget: it has no calendar, and posts
 * a map saved on one add no views.
 * Clicks = views x the step's rate. byClick: the cost in use is a CPC. Each number says where it comes from.
 */
export function reachOf(n: StepNode, niche: Niche = 'all', win?: Window) {
  const r = n.data.reach ?? {};
  const calendar = postsInWindow(n.data, win).length;
  const posts = r.posts ?? calendar;
  const platform = platformOf(n.data)?.id;
  const rate = rateOf(n, niche);
  const cpm = bench('cpm', { platform, niche });
  const cpc = bench('cpc', { platform, niche });
  const byClick = r.cpm === undefined && (r.cpc !== undefined || (!cpm && !!cpc));
  const cost = byClick ? field(r.cpc, cpc) : field(r.cpm, cpm);
  const perPost = field(r.views, bench('views', { platform, followers: r.followers }));
  const budget = r.budget ?? 0;
  const price = cost && cost.value > 0 ? cost.value : 0; // a cost of zero (half typed) buys nothing rather than everything
  const paidClicks = budget && price && byClick ? budget / price : 0;
  // A click rate nobody typed and nobody published is a gap, not a guess: the channel shows its views and brings no
  // clicks until the number is typed. Further down the journey an example rate is allowed, and marked.
  const click = rate.from === 'example' ? 0 : rate.value;
  const paid = !budget || !price ? 0 : byClick ? (click > 0 ? paidClicks / click : 0) : (budget / price) * 1000;
  const organic = posts ? posts * (perPost?.value ?? 0) : r.views ?? 0;
  return { byClick, cost, perPost, rate, rateGap: rate.from === 'example', paid, organic, views: paid + organic, clicks: (byClick ? paidClicks : paid * click) + organic * click, spend: budget, calendar };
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
const GOLDEN = 0.6180339887498949;

/** The pieces by id and the arrows that leave each one. */
type Graph = { byId: Map<string, Piece>; out: Map<string, AppEdge[]> };
function graph(nodes: AppNode[], edges: AppEdge[]): Graph {
  const byId = new Map(nodes.filter(isPiece).map((n) => [n.id, n]));
  const out = new Map<string, AppEdge[]>();
  for (const e of edges) if (byId.has(e.source) && byId.has(e.target)) (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
  return { byId, out };
}
/*
 * Emails and messages in a row are a sequence, not a chain of gates. Someone who clicks goes where the sequence
 * leads: the email's own arrows that are not "the next email", or with none, those of the next email, and so on
 * down. Someone who does not click receives the next email, if there is one.
 */
const inSequence = (g: Graph, id: string) => { const n = g.byId.get(id); return n?.type === 'step' && (n.data.kind === 'email' || n.data.kind === 'message'); };
const nextInSequence = (g: Graph, id: string) => (g.out.get(id) ?? []).filter((e) => !e.data?.dashed && inSequence(g, e.target));
/** `id` and the emails and messages after it in its sequence, in order. */
function sequenceFrom(g: Graph, id: string): string[] {
  const list: string[] = [];
  for (let cur: string | undefined = id; cur && !list.includes(cur); cur = nextInSequence(g, cur)[0]?.target) list.push(cur);
  return list;
}
/** The plain arrows of a way on; its loops back only when there is nothing else. */
const plainFirst = (ways: AppEdge[]) => { const plain = ways.filter((e) => !e.data?.dashed); return plain.length ? plain : ways; };
const afterClick = (g: Graph, id: string): AppEdge[] => {
  for (const cur of sequenceFrom(g, id)) {
    const own = (g.out.get(cur) ?? []).filter((e) => e.data?.dashed || !inSequence(g, e.target));
    if (own.length) return own;
  }
  return [];
};
/**
 * What a source brings in: its views, and its clicks. For a list that receives a sequence the clicks are the people who
 * click any of its emails: each email is clicked by its rate of the people who have not clicked yet.
 * share: of those clickers, the part that clicks at each email. emails: how many emails the sequence has.
 */
function source(g: Graph, n: StepNode, niche: Niche, win?: Window) {
  const r = reachOf(n, niche, win);
  if (!inSequence(g, n.id)) return { views: r.views, clicks: r.clicks, share: [1], emails: 1 };
  let left = 1;
  const share = sequenceFrom(g, n.id).map((id) => { const x = rateOf(g.byId.get(id)!, niche); const rate = x.from === 'example' ? 0 : x.value; const part = left * rate; left *= 1 - rate; return part; });
  return { views: r.views, clicks: r.views * (1 - left), share: share.map((x) => x / (1 - left || 1)), emails: share.length };
}
/** A channel's views and clicks over the window as the simulation counts them (a sequence's clicks included). */
export const sourceOf = (n: StepNode, nodes: AppNode[], edges: AppEdge[], niche: Niche = 'all', win?: Window) => source(graph(nodes, edges), n, niche, win);

export function simulate(nodes: AppNode[], edges: AppEdge[], { people, days, seed = 7, niche = 'all', start }: SimParams): SimResult {
  const pieces = nodes.filter(isPiece);
  const g = graph(nodes, edges);
  const { byId, out } = g;
  const hasIn = new Set(edges.filter((e) => byId.has(e.source) && byId.has(e.target) && !e.data?.dashed).map((e) => e.target));
  const starts = pieces.filter((n) => n.type === 'step' && n.data.kind === 'start').map((n) => n.id);
  if (!starts.length) starts.push(...pieces.filter((n) => !hasIn.has(n.id)).map((n) => n.id));
  // Conversion = reaching a goal; with no goal on the map, any piece where the arrows end.
  let goals = new Set(pieces.filter((n) => n.type === 'step' && n.data.kind === 'goal').map((n) => n.id));
  if (!goals.size) goals = new Set(pieces.filter((n) => !out.has(n.id)).map((n) => n.id));
  const rate = new Map(pieces.map((n) => [n.id, rateOf(n, niche, { nodes, edges }).value]));
  // Leads: who can get an email, a message or a call. On a thank-you page people are leads as they arrive (the form
  // is behind them); at every other step that captures leads, as they move on (they sent the form, booked, paid).
  const { lists, gated, captures } = leadSteps(nodes, edges);
  const onArrival = new Set([...captures].filter((id) => isThankYou(byId.get(id))));

  // The sources: steps whose budget or posts (typed, or on their calendar) bring views in. Their clickers are the crowd.
  const seen = new Map<string, number>();
  const clicks = new Map<string, number>();
  const sources: { id: string; share: number[] }[] = [];
  for (const n of pieces) {
    if (n.type !== 'step' || (!n.data.reach && !postsOf(n.data).length) || !REACH_KINDS.includes(n.data.kind)) continue;
    const s = source(g, n, niche, { start, days });
    if (!(s.views > 0)) continue;
    seen.set(n.id, s.views);
    clicks.set(n.id, s.clicks);
    sources.push({ id: n.id, share: s.share });
  }
  const totalClicks = [...clicks.values()].reduce((a, b) => a + b, 0);
  const crowd = sources.map((s) => (totalClicks > 0 ? Math.round((CROWD * clicks.get(s.id)!) / totalClicks) : 0));
  const simulated = crowd.reduce((a, b) => a + b, 0);
  const scale = sources.length ? (simulated ? totalClicks / simulated : 0) : 1;

  const count = new Map<string, number>();
  const bump = (id: string) => count.set(id, (count.get(id) ?? 0) + 1);
  const journeys: Journey[] = [];
  const times: number[] = [];

  /**
   * One person from `start`. rand: the times (when they enter, how long each piece takes). draw: who passes a piece
   * and which arrow they take. unclicked: how many emails of the source's sequence they let pass before clicking;
   * -1 = no source, every gate is rolled.
   */
  const walk = (start: string, rand: () => number, draw: (id: string, what: 0 | 1) => number, unclicked: number) => {
    const wait = (mean: number) => (mean > 0 ? -Math.log(1 - rand()) * mean : 0.02);
    const entered = rand() * days;
    const j: Journey = { start, entered, hops: [], converted: false, dropped: false };
    let at = start;
    let t = entered;
    let lead = false; // has left a contact, or is on a list the person owns
    bump(at);
    for (let guard = 0; guard < 60; guard++) {
      if (!lead) {
        if (lists.has(at)) lead = true; // on the list already: a lead, not a new one
        else if (onArrival.has(at) || (captures.has(at) && goals.has(at))) { lead = true; j.lead = t; }
        else if (gated.has(at)) { j.dropped = true; break; } // not a lead: this email, message or call cannot reach them
      }
      if (goals.has(at)) { j.converted = true; times.push(t - entered); break; }
      const n = byId.get(at)!;
      const outs = out.get(at) ?? [];
      if (!outs.length) { j.dropped = true; break; }
      // Someone who came in from a source has already clicked it: that gate is not rolled again.
      const passes = () => (unclicked > 0 ? (unclicked--, false) : unclicked === 0 ? (unclicked = -1, true) : draw(at, 0) < rate.get(at)!);
      let next: AppEdge;
      let moved = true; // went on from here, rather than back along a loop
      if (n.type === 'decision') {
        const yes = outs.find((e) => answerOf(e.label) === 'yes');
        const no = outs.find((e) => answerOf(e.label) === 'no');
        next = (draw(at, 0) < rate.get(at)! ? yes : no) ?? outs[Math.floor(draw(at, 1) * outs.length)];
      } else {
        // A loop back (dashed) beside a plain arrow is the way back for whoever does not go on (retarget, try again);
        // whoever goes on takes the plain arrows. A loop that is the step's one way out is its way on, as any arrow.
        moved = passes();
        const loops = outs.some((e) => !e.data?.dashed) ? outs.filter((e) => e.data?.dashed) : [];
        const ways = moved ? plainFirst(inSequence(g, at) ? afterClick(g, at) : outs)
          : inSequence(g, at) && nextInSequence(g, at).length ? nextInSequence(g, at) : loops;
        if (!ways.length) { j.dropped = true; break; }
        next = ways[Math.floor(draw(at, 1) * ways.length)];
      }
      const t1 = t + wait(daysOf(n));
      if (t1 > days) break; // still on the way when the window closes
      if (!lead && moved && captures.has(at)) { lead = true; j.lead = t1; }
      j.hops.push({ edge: next.id, from: at, to: next.target, t0: t, t1 });
      at = next.target;
      t = t1;
      bump(at);
    }
    journeys.push(j);
  };

  const rand = seeded(seed);
  if (sources.length) {
    /*
     * A forecast must not move with luck: of every hundred people who reach a 7% page, seven go on. So with sources
     * a piece deals its share out evenly instead of rolling for each person: the k-th person it judges gets the k-th
     * number of a sequence that fills 0..1 evenly (a start of its own, then steps of the golden ratio). Only the
     * times stay random. The forecast then follows the arithmetic, and a bigger budget never gives a smaller one.
     */
    const dealt = new Map<string, number>();
    const even = (id: string, what: number) => { const key = what + id; const v = ((dealt.get(key) ?? rand()) + GOLDEN) % 1; dealt.set(key, v); return v; };
    for (const [si, s] of sources.entries()) {
      for (let k = 0; k < crowd[si]; k++) {
        let u = even(s.id, 2);
        let at = 0;
        while (at < s.share.length - 1 && u >= s.share[at]) u -= s.share[at++];
        walk(s.id, rand, even, at);
      }
    }
  } else {
    for (let i = 0; starts.length && i < people; i++) walk(starts[i % starts.length], rand, rand, -1);
  }
  times.sort((a, b) => a - b);
  return {
    journeys, goals, scale, seen, clicks,
    visits: new Map([...count].map(([id, n]) => [id, Math.round(n * scale)])),
    entered: Math.round(journeys.length * scale),
    converted: Math.round(times.length * scale),
    leads: Math.round(journeys.filter((j) => j.lead !== undefined).length * scale),
    medianDays: times.length ? times[Math.floor(times.length / 2)] : null,
  };
}

/**
 * The sources that have views but send nobody on: no click rate typed and none published (organic posts mostly), so
 * their views turn into no clicks. Simulate names them, or their 0 reads as a fault.
 */
export const noClicks = (r: SimResult) => [...r.seen].filter(([id, views]) => views > 0 && !((r.clicks.get(id) ?? 0) > 0)).map(([id]) => id);

export type ForecastRow ={ id: string; label: string; views: number; clicks: number; leads: number; reached: number; cost: number; perResult: number | null };
/** short: how many people the forecast is under the target; 0 = on track; null = no target set. */
export type Forecast = { rows: ForecastRow[]; total: Omit<ForecastRow, 'id' | 'label'>; target: number | null; short: number | null };

/**
 * The simulation read back as a plan: one row per channel (its views, its clicks, how many of its people became leads
 * and how many reached the goal in the window, what it cost and the cost of each result), the totals, and the totals
 * against the plan's target. A channel with a budget but no views yet (no cost per 1,000 views to go by) still shows what it costs.
 */
export function forecast(result: SimResult, nodes: AppNode[], plan: Plan = {}): Forecast {
  const done = new Map<string, number>();
  const leads = new Map<string, number>();
  for (const j of result.journeys) {
    if (j.converted) done.set(j.start, (done.get(j.start) ?? 0) + 1);
    if (j.lead !== undefined) leads.set(j.start, (leads.get(j.start) ?? 0) + 1);
  }
  const per = (cost: number, reached: number) => (cost > 0 && reached > 0 ? cost / reached : null);
  const rows: ForecastRow[] = [];
  for (const n of nodes) {
    if (n.type !== 'step' || !REACH_KINDS.includes(n.data.kind)) continue;
    const cost = n.data.reach?.budget ?? 0;
    if (!result.seen.has(n.id) && !cost) continue;
    const reached = (done.get(n.id) ?? 0) * result.scale;
    rows.push({ id: n.id, label: n.data.label, views: result.seen.get(n.id) ?? 0, clicks: result.clicks.get(n.id) ?? 0, leads: (leads.get(n.id) ?? 0) * result.scale, reached, cost, perResult: per(cost, reached) });
  }
  const sum = (k: 'views' | 'clicks' | 'leads' | 'reached' | 'cost') => rows.reduce((a, r) => a + r[k], 0);
  const total = { views: sum('views'), clicks: sum('clicks'), leads: sum('leads'), reached: sum('reached'), cost: sum('cost'), perResult: per(sum('cost'), sum('reached')) };
  const target = plan.target ?? null;
  return { rows, total, target, short: target === null ? null : Math.max(0, target - total.reached) };
}

/** Where most people leave: the piece the most journeys stopped at without converting, and how many reached it. */
/**
 * The step furthest from the start (in arrows, loops left out) that anyone reached in a run, with how many did: where a
 * run that converts no one ran out of people. null when no one moved past the start.
 */
export function furthest(r: SimResult, nodes: AppNode[], edges: AppEdge[]): { id: string; reached: number } | null {
  const starts = nodes.filter((n) => n.type === 'step' && n.data.kind === 'start').map((n) => n.id);
  const depth = new Map(starts.map((id) => [id, 0]));
  for (let queue = [...starts]; queue.length;) {
    const id = queue.shift()!;
    for (const e of edges) if (e.source === id && !e.data?.dashed && !depth.has(e.target)) { depth.set(e.target, depth.get(id)! + 1); queue.push(e.target); }
  }
  let best: { id: string; reached: number; d: number } | null = null;
  for (const [id, n] of r.visits) {
    const d = depth.get(id) ?? 0;
    if (n > 0 && d > 0 && (!best || d > best.d || (d === best.d && n > best.reached))) best = { id, reached: n, d };
  }
  return best && { id: best.id, reached: best.reached };
}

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

/** How many people have reached each piece by day `t`, and how many have become leads. */
export function visitsAt(result: SimResult, t: number) {
  const count = new Map<string, number>();
  const bump = (id: string) => count.set(id, (count.get(id) ?? 0) + 1);
  let converted = 0;
  let entered = 0;
  let leads = 0;
  for (const j of result.journeys) {
    if (j.entered > t) continue;
    entered++;
    if (j.lead !== undefined && j.lead <= t) leads++;
    bump(j.start);
    let last = j.start;
    for (const h of j.hops) { if (h.t1 > t) break; bump(h.to); last = h.to; }
    if (result.goals.has(last)) converted++;
  }
  const real = (n: number) => Math.round(n * result.scale);
  return { seen: new Map([...count].map(([id, n]) => [id, real(n)])), converted: real(converted), entered: real(entered), leads: real(leads) };
}
