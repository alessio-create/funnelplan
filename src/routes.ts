/*
 * The lines between cards: where each arrow leaves, where it arrives and the corners between. Pure geometry, no React
 * (Edge.tsx draws the line through these points):
 *   1. Arrows on the same side of a card each get a point of their own along it, in the order of their other ends.
 *      One arrow on a side takes the middle, unless a few px along the side make its line straight.
 *   2. A straight stub out of the source and into the target, long enough to hold the ring and the arrowhead.
 *   3. Between the two stubs, the cheapest right-angled way that keeps off what is on the board: through each free gap
 *      on the way, or around the outside. A loop back is routed by the same rule, so it goes around.
 *        - A card, a decision or a sticky note is never crossed.
 *        - A lane is crossed only by the lines of its own cards (a card is in a lane when its middle is). Its title
 *          strip is not crossed even by those.
 *      When no way keeps all of that, the rule gives way a step at a time (Route.relaxed): the line crosses the title
 *      strip of its own lane, then a lane that is not its own, then takes the simple route whatever stands in the way.
 *   4. Lines that would lie on top of each other along a stretch are moved side by side.
 *   5. The label sits on the longest straight stretch that holds it.
 */
export type Pt = { x: number; y: number };
export type Side = 't' | 'r' | 'b' | 'l';
/** A card, a decision or a sticky note: something no arrow may pass behind (and, but for a note, an end of arrows). Also the box of a lane. diamond: a decision, whose edge slopes away from its tips. */
export type Box = { id: string; x: number; y: number; w: number; h: number; diamond?: boolean };
/** tree: a site's tree line: those of one page leave it from one point and share their trunk. label: the width of its label in px. */
export type Arrow = { id: string; source: string; target: string; sourceSide: Side; targetSide: Side; tree?: boolean; label?: number };
/**
 * points: from port to port, corner by corner. label: the middle of the stretch the label sits on.
 * relaxed: how much of the rule gave way for this line. 0: none. 1: it crosses the title strip of a lane of its own.
 * 2: it crosses a lane that is not its own. 3: the simple route, whatever stands in the way.
 */
export type Route = { points: Pt[]; label: Pt; relaxed: number };
/** port: px between two arrows on one side of a card. pitch: px between two lines that run side by side. stub: the straight run out of a card and into one. */
export type Spacing = { port: number; pitch: number; stub: number };
/** The spacing of a 3px line that starts at its card's edge (Edge.tsx works it out from the line settings). */
export const SPACING: Spacing = { port: 12, pitch: 6, stub: 26 };

const STUB = 18; // the stub of a line that carries no arrowhead (a site's tree line)
const CLEAR = 8; // a line stays this far from a card, a note or a lane it passes
const CORNER = 16; // ports stay this far from a card's corners
const BEND = 50; // what a corner costs, in px of extra length
const STRAIGHT = 40; // a port that has its side to itself moves up to this far from the middle to make its line straight (0: never)
const TURN = 48; // a line turns no sooner than this before the card it goes to (the middle of a 96px gap)
const AROUND = 10; // a line that goes around the outside passes this far beyond the clear space
const LABEL_H = 20;
const STRIP = 36; // a lane's title strip: its top band, where its name is (styles.css, .lane: 12px in, a label of 22px)

type Axis = 'x' | 'y';
type End = { at: Pt; stub: Pt; side: Side };
const DIR: Record<Side, Pt> = { t: { x: 0, y: -1 }, r: { x: 1, y: 0 }, b: { x: 0, y: 1 }, l: { x: -1, y: 0 } };
const other = (a: Axis): Axis => (a === 'x' ? 'y' : 'x');
const size = (a: Axis) => (a === 'x' ? 'w' : 'h');
/** The axis a side's stub runs along. */
const axisOf = (s: Side): Axis => (s === 'l' || s === 'r' ? 'x' : 'y');
const dist = (a: Pt, b: Pt) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
/** The middle of a card's side. */
const anchor = (k: Box, s: Side): Pt => ({ x: k.x + (s === 'l' ? 0 : s === 'r' ? k.w : k.w / 2), y: k.y + (s === 't' ? 0 : s === 'b' ? k.h : k.h / 2) });

/**
 * A decision is a square turned 45 degrees (styles.css, .diamond: 18px in, corners of 12px). Away from its tip the edge
 * slopes back, so a port off the middle starts that much further in.
 */
function slope(k: Box, off: number): number {
  const tip = (k.w - 36) / Math.SQRT2;
  const o = Math.abs(off);
  return k.w / 2 - (o < 12 / Math.SQRT2 ? tip - 12 * Math.SQRT2 + Math.sqrt(144 - o * o) : tip - o);
}

/** Where each arrow leaves and arrives: its point on the card's edge and the end of its stub. */
function ends(boxes: Map<string, Box>, list: Box[], arrows: Arrow[], { port: gap, stub }: Spacing, fences: Map<string, Box[]>): Map<string, [End, End]> {
  /*
   * Who shares each side of each card, in the order of where their other ends are: so they do not cross on the way out.
   * A site's tree lines leave their page as one trunk: on that side they take one place between them.
   */
  const sides = new Map<string, { keys: string[]; along: number; trunk: boolean }[]>();
  const whole = arrows.filter((a) => boxes.has(a.source) && boxes.has(a.target));
  for (const a of whole) for (const from of [true, false]) {
    const [me, s, them, far] = from ? [a.source, a.sourceSide, a.target, a.targetSide] : [a.target, a.targetSide, a.source, a.sourceSide];
    const slots = sides.get(`${me} ${s}`) ?? [];
    sides.set(`${me} ${s}`, slots);
    const along = anchor(boxes.get(them)!, far)[other(axisOf(s))];
    const trunk = a.tree && from ? slots.find((x) => x.trunk) : undefined;
    if (trunk) { trunk.along = (trunk.along * trunk.keys.length + along) / (trunk.keys.length + 1); trunk.keys.push(`${a.id} ${from}`); }
    else slots.push({ keys: [`${a.id} ${from}`], along, trunk: !!a.tree && from });
  }
  const offset = new Map<string, number>();
  const free = new Map<string, number>(); // how far a port that has its side to itself may move from the middle
  for (const [key, slots] of sides) {
    slots.sort((p, q) => p.along - q.along || (p.keys[0] < q.keys[0] ? -1 : p.keys[0] > q.keys[0] ? 1 : 0));
    const k = boxes.get(key.slice(0, -2))!;
    const len = k[size(other(axisOf(key.slice(-1) as Side)))];
    const room = k.diamond ? Math.min(48, len / 2) : Math.max(0, len - 2 * Math.min(CORNER, len / 4));
    const step = slots.length > 1 ? Math.min(gap, room / (slots.length - 1)) : 0;
    slots.forEach((slot, i) => slot.keys.forEach((id) => {
      offset.set(id, (i - (slots.length - 1) / 2) * step);
      free.set(id, slots.length === 1 && !k.diamond ? Math.min(STRAIGHT, room / 2) : 0);
    }));
  }
  /*
   * Two sides that face each other, their middles a little out of line (cards of one row are rarely the same height):
   * the end that has its side to itself moves along it, the target's first, and the line is straight instead of kinked.
   */
  for (const a of whole) {
    const [s, t] = [a.sourceSide, a.targetSide];
    if (a.tree || DIR[s].x + DIR[t].x || DIR[s].y + DIR[t].y) continue;
    const [go, run] = [axisOf(s), other(axisOf(s))];
    const [here, there] = [anchor(boxes.get(a.source)!, s), anchor(boxes.get(a.target)!, t)];
    if ((there[go] - here[go]) * DIR[s][go] <= 0) continue; // the target is not ahead: the line turns anyway
    const [from, to] = [`${a.id} true`, `${a.id} false`];
    const d = there[run] + offset.get(to)! - here[run] - offset.get(from)!;
    if (d && Math.abs(offset.get(to)! - d) <= free.get(to)!) offset.set(to, offset.get(to)! - d);
    else if (d && Math.abs(offset.get(from)! + d) <= free.get(from)!) offset.set(from, offset.get(from)! + d);
  }
  const out = new Map<string, [End, End]>();
  for (const a of whole) {
    const end = (from: boolean): End => {
      const k = boxes.get(from ? a.source : a.target)!;
      const side = from ? a.sourceSide : a.targetSide;
      const off = offset.get(`${a.id} ${from}`) ?? 0;
      const d = DIR[side];
      const [go, run] = [axisOf(side), other(axisOf(side))];
      const edge = anchor(k, side);
      edge[run] += off;
      // The stub stops halfway to a card (or a lane that is not the line's own) that stands right in front of it.
      let room = Infinity;
      for (const o of [...list, ...fences.get(a.id)!]) {
        if (o === k || o[run] - CLEAR >= edge[run] || o[run] + o[size(run)] + CLEAR <= edge[run]) continue;
        const ahead = d.x + d.y > 0 ? o[go] - edge[go] : edge[go] - (o[go] + o[size(go)]);
        if (ahead >= 0) room = Math.min(room, ahead);
      }
      // Two sides that face each other: their stubs meet halfway at the most, they never pass each other.
      const far = from ? a.targetSide : a.sourceSide;
      if (!(d.x + DIR[far].x) && !(d.y + DIR[far].y)) {
        const ahead = (anchor(boxes.get(from ? a.target : a.source)!, far)[go] - edge[go]) * (d.x + d.y);
        if (ahead > 0) room = Math.min(room, ahead);
      }
      const len = Math.min(a.tree ? STUB : stub, room / 2);
      const inset = k.diamond ? slope(k, off) : 0;
      return { side, at: { x: edge.x - d.x * inset, y: edge.y - d.y * inset }, stub: { x: edge.x + d.x * len, y: edge.y + d.y * len } };
    };
    out.set(a.id, [end(true), end(false)]);
  }
  return out;
}

/** The free stretches of one axis for a line that spans a..b on the other: the gaps between the cards it would pass, and the open sides. */
function gaps(boxes: Box[], along: Axis, a: number, b: number): [number, number][] {
  const run = other(along);
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const shut = boxes.filter((k) => k[run] - CLEAR < hi && k[run] + k[size(run)] + CLEAR > lo)
    .map((k): [number, number] => [k[along] - CLEAR, k[along] + k[size(along)] + CLEAR]).sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let from = -Infinity;
  for (const [s, e] of shut) { if (s >= from) out.push([from, s]); from = Math.max(from, e); }
  out.push([from, Infinity]);
  return out;
}

/** Drop points that repeat or sit on a straight run. A point where the line doubles back stays. */
function tidy(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const [a, b] = [out[out.length - 2], out[out.length - 1]];
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && ((a.x === b.x && b.x === p.x && (b.y - a.y) * (p.y - b.y) > 0) || (a.y === b.y && b.y === p.y && (b.x - a.x) * (p.x - b.x) > 0))) out.pop();
    out.push(p);
  }
  return out;
}

/** Length, plus BEND for each corner. Doubling back on itself is the last resort. */
function costOf(pts: Pt[]): number {
  let cost = 0;
  for (let i = 1; i < pts.length; i++) {
    const [dx, dy] = [pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y];
    cost += Math.abs(dx) + Math.abs(dy);
    if (i > 1) cost += dx * (pts[i - 1].x - pts[i - 2].x) + dy * (pts[i - 1].y - pts[i - 2].y) < 0 ? 1e4 : BEND;
  }
  return cost;
}

const cuts = (a: Pt, b: Pt, k: Box) =>
  Math.max(a.x, b.x) > k.x - CLEAR && Math.min(a.x, b.x) < k.x + k.w + CLEAR && Math.max(a.y, b.y) > k.y - CLEAR && Math.min(a.y, b.y) < k.y + k.h + CLEAR;
/** No stretch of the line comes within CLEAR of a card. */
const clear = (pts: Pt[], boxes: Box[]) => !pts.some((p, i) => i > 0 && boxes.some((k) => cuts(pts[i - 1], p, k)));

/**
 * The way from one stub to the other: one corner, or a middle stretch placed in a free gap. `levels` is what the line
 * keeps off, from the whole rule down to the cards and notes alone: the first level that leaves a way clear gives the
 * cheapest of its clear ways. If every way is blocked at every level, the cheapest of all (the simple route) is kept.
 */
function between(a: End, b: End, levels: Box[][], stub: number): { pts: Pt[]; relaxed: number } {
  const [p, q] = [a.stub, b.stub];
  const late = Math.max(0, TURN - stub);
  let plain: Pt[] = [];
  for (let level = 0; level < levels.length; level++) {
    const boxes = levels[level];
    if (level && boxes === levels[level - 1]) continue; // nothing more gives way at this level
    const ways: Pt[][] = [];
    for (const at of ['x', 'y'] as const) {
      const run = other(at);
      // Where the middle stretch may stand without doubling back on a stub.
      let [lo, hi] = [-Infinity, Infinity];
      for (const e of [a, b]) if (axisOf(e.side) === at) { if (DIR[e.side][at] > 0) lo = Math.max(lo, e.stub[at]); else hi = Math.min(hi, e.stub[at]); }
      const [s0, s1] = [Math.min(p[at], q[at]), Math.max(p[at], q[at])];
      const stands: number[] = [];
      for (const [g0, g1] of gaps(boxes, at, p[run], q[run])) {
        const [v0, v1] = [Math.max(g0, lo), Math.min(g1, hi)];
        if (v0 > v1) continue;
        /*
         * Between the two stubs: the middle of the gap, and in a wide one no more than TURN before the card it goes
         * to, so a line runs straight out of its card and turns just before the next. Outside them: close by.
         */
        const [i0, i1] = [Math.max(v0, s0), Math.min(v1, s1)];
        const pad = Math.min(AROUND, (v1 - v0) / 2);
        const mid = (i0 + i1) / 2;
        stands.push(i0 > i1 ? (v1 < s0 ? v1 - pad : v0 + pad) : q[at] >= p[at] ? Math.max(mid, i1 - late) : Math.min(mid, i0 + late));
      }
      // At the same cost, the gap nearest the target is kept.
      for (const m of stands.sort((m, n) => Math.abs(m - q[at]) - Math.abs(n - q[at]))) ways.push(at === 'x' ? [{ x: m, y: p.y }, { x: m, y: q.y }] : [{ x: p.x, y: m }, { x: q.x, y: m }]);
    }
    // Last, the two ways with a single corner: at the same cost a middle stretch in its gap is kept.
    ways.push([{ x: q.x, y: p.y }], [{ x: p.x, y: q.y }]);
    let best: Pt[] | undefined;
    let [bestCost, plainCost] = [Infinity, Infinity];
    for (const way of ways) {
      const pts = tidy([a.at, p, ...way, q, b.at]);
      const cost = costOf(pts);
      if (cost < plainCost) { plain = pts; plainCost = cost; }
      if (cost < bestCost && clear([p, ...way, q], boxes)) { best = pts; bestCost = cost; }
    }
    if (best) return { pts: best, relaxed: level };
  }
  return { pts: plain, relaxed: levels.length };
}

/**
 * Lines that would lie on top of each other along a stretch move side by side, `pitch` apart, inside the gap they run in
 * (closer when the gap is narrow). The order keeps them from crossing: of the lines that pass through, the one that
 * turns back towards where it came from sooner stays outside; of U-turns, the longer goes around the shorter.
 * Only middle stretches move: the first and the last stay on their ports. off: what each line keeps off.
 */
function apart(routes: { pts: Pt[]; off: Box[] }[], pitch: number): void {
  for (const at of ['x', 'y'] as const) {
    const run = other(at);
    type Seg = { pts: Pt[]; off: Box[]; i: number; c: number; lo: number; hi: number; rank: number; key: number; n: number };
    const segs: Seg[] = [];
    routes.forEach(({ pts, off }, n) => {
      for (let i = 1; i < pts.length - 2; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        if (a[at] !== b[at]) continue;
        const [come, go] = [pts[i - 1][at] - a[at], pts[i + 2][at] - a[at]];
        const [fwd, mid, len] = [Math.sign(b[run] - a[run]), a[run] + b[run], Math.abs(b[run] - a[run])];
        const [rank, key] = come < 0 && go > 0 ? [0, -fwd * mid] : come > 0 && go < 0 ? [0, fwd * mid] : come < 0 ? [1, len] : [-1, -len];
        segs.push({ pts, off, i, c: a[at], lo: Math.min(a[run], b[run]), hi: Math.max(a[run], b[run]), rank, key, n });
      }
    });
    const group = segs.map((_, i) => i);
    const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const [s, t] = [segs[i], segs[j]];
      if (s.pts !== t.pts && Math.abs(s.c - t.c) < pitch && s.lo < t.hi && t.lo < s.hi) group[find(i)] = find(j);
    }
    const sets = new Map<number, Seg[]>();
    segs.forEach((s, i) => sets.set(find(i), [...(sets.get(find(i)) ?? []), s]));
    for (const set of sets.values()) {
      if (set.length < 2) continue;
      set.sort((s, t) => s.rank - t.rank || s.key - t.key || s.n - t.n || s.i - t.i);
      // The room they share: the gap each one runs in, between what it keeps off on either side. A line on the simple
      // route, behind something anyway, has no gap of its own: it takes the room of the others, and still moves aside.
      let [lo, hi] = [-Infinity, Infinity];
      for (const s of set) {
        const g = gaps(s.off, at, s.lo, s.hi).find(([g0, g1]) => g0 <= s.c && s.c <= g1);
        if (g) [lo, hi] = [Math.max(lo, g[0]), Math.min(hi, g[1])];
      }
      if (lo > hi) continue;
      const step = Math.min(pitch, (hi - lo) / (set.length - 1));
      const width = step * (set.length - 1);
      const mid = Math.min(hi - width / 2, Math.max(lo + width / 2, set.reduce((sum, s) => sum + s.c, 0) / set.length));
      set.forEach((s, k) => { s.pts[s.i][at] = s.pts[s.i + 1][at] = mid + (k - (set.length - 1) / 2) * step; });
    }
  }
}

/** Where the label sits: the middle of the longest straight stretch that holds it clear of corners and cards; when none does, halfway along the line. */
function labelAt(pts: Pt[], width: number, boxes: Box[]): Pt {
  let best: Pt | undefined;
  let [bestLen, total] = [-1, 0];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const len = dist(a, b);
    total += len;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const fits = len >= (a.y === b.y ? width : LABEL_H) + 2 * CLEAR
      && !boxes.some((k) => mid.x + width / 2 > k.x && mid.x - width / 2 < k.x + k.w && mid.y + LABEL_H / 2 > k.y && mid.y - LABEL_H / 2 < k.y + k.h);
    if (fits && len > bestLen) { best = mid; bestLen = len; }
  }
  if (best) return best;
  let left = total / 2;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const len = dist(a, b);
    if (left <= len && len) return { x: a.x + ((b.x - a.x) * left) / len, y: a.y + ((b.y - a.y) * left) / len };
    left -= len;
  }
  return pts[0];
}

/**
 * A router that remembers. Asked again after a card moved, it works out again only the arrows that card can change (it
 * is one of their ends, it shifted their ports, or it stands in the rows and columns between their stubs), and hands
 * back the very same Route object for every arrow whose line did not change, so nothing redraws for it.
 * list: the cards and decisions, and the sticky notes (the end of no arrow). lanes: the box of each lane.
 */
export function makeRouter() {
  let before = new Map<string, Box>();
  let fenced = '';
  let ways = new Map<string, { sig: string; lo: Pt; hi: Pt; pts: Pt[]; relaxed: number }>();
  let drawn = new Map<string, { sig: string; route: Route }>();
  const same = (a: Box, b?: Box) => !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  return (list: Box[], arrows: Arrow[], lanes: Box[] = [], spacing: Spacing = SPACING): Map<string, Route> => {
    const boxes = new Map(list.map((k) => [k.id, k]));
    // Every card that moved, changed size, came or went: where it was and where it is.
    const moved = [...list.filter((k) => !same(k, before.get(k.id))), ...[...before.values()].filter((k) => !same(k, boxes.get(k.id)))];
    before = new Map(list.map((k) => [k.id, { ...k }]));
    // A lane that moved may take in or let go the cards of any line: every way is worked out again.
    const fences = JSON.stringify(lanes.map((l) => [l.x, l.y, l.w, l.h]));
    if (fences !== fenced) ways = new Map();
    fenced = fences;
    /*
     * What each arrow keeps off, level by level: the whole rule, then with the title strips of its own lanes given up,
     * then with the lanes that are not its own given up too. A level that gives up nothing is the same list as the one
     * before it (so a map with no lanes keeps one list, the cards and notes, for every arrow).
     */
    const strip = (l: Box): Box => ({ ...l, h: Math.min(STRIP, l.h) });
    const holds = (l: Box, id: string) => {
      const k = boxes.get(id);
      return !!k && k.x + k.w / 2 >= l.x && k.x + k.w / 2 <= l.x + l.w && k.y + k.h / 2 >= l.y && k.y + k.h / 2 <= l.y + l.h;
    };
    const levels = new Map<string, Box[][]>();
    const foreign = new Map<string, Box[]>();
    for (const a of arrows) {
      const own = lanes.filter((l) => holds(l, a.source) || holds(l, a.target));
      const others = lanes.filter((l) => !own.includes(l));
      const hard = others.length ? [...list, ...others] : list;
      levels.set(a.id, [own.length ? [...hard, ...own.map(strip)] : hard, hard, list]);
      foreign.set(a.id, others);
    }
    const ports = ends(boxes, list, arrows, spacing, foreign);
    const live: { a: Arrow; pts: Pt[]; relaxed: number }[] = [];
    const nextWays: typeof ways = new Map();
    for (const a of arrows) {
      const e = ports.get(a.id);
      if (!e) continue;
      const sig = spacing.stub + JSON.stringify(e);
      let way = ways.get(a.id);
      if (!way || way.sig !== sig || moved.some((k) => (k.x < way!.hi.x && k.x + k.w > way!.lo.x) || (k.y < way!.hi.y && k.y + k.h > way!.lo.y))) {
        const [p, q] = [e[0].stub, e[1].stub];
        way = {
          sig, ...between(e[0], e[1], levels.get(a.id)!, a.tree ? STUB : spacing.stub),
          lo: { x: Math.min(p.x, q.x) - CLEAR, y: Math.min(p.y, q.y) - CLEAR }, hi: { x: Math.max(p.x, q.x) + CLEAR, y: Math.max(p.y, q.y) + CLEAR },
        };
      }
      nextWays.set(a.id, way);
      live.push({ a, pts: way.pts.map((p) => ({ ...p })), relaxed: way.relaxed });
    }
    ways = nextWays;
    apart(live.filter((l) => !l.a.tree).map((l) => ({ pts: l.pts, off: levels.get(l.a.id)![l.relaxed] ?? list })), spacing.pitch);
    const under = lanes.length ? [...list, ...lanes.map(strip)] : list; // a label sits on no card, no note and no lane's name
    const routes = new Map<string, Route>();
    const nextDrawn: typeof drawn = new Map();
    for (const { a, pts, relaxed } of live) {
      const points = tidy(pts);
      const route: Route = { points, label: labelAt(points, a.label ?? 0, under), relaxed };
      const sig = JSON.stringify(route);
      const old = drawn.get(a.id);
      const kept = old?.sig === sig ? old : { sig, route };
      nextDrawn.set(a.id, kept);
      routes.set(a.id, kept.route);
    }
    drawn = nextDrawn;
    return routes;
  };
}

/** Every route of a map, worked out from nothing. */
export const routeAll = (boxes: Box[], arrows: Arrow[], lanes?: Box[], spacing?: Spacing) => makeRouter()(boxes, arrows, lanes, spacing);

/** A route with nothing in the way, from one point to another: for a board that hands over no cards (the site board's tree). */
export function direct(from: Pt, s: Side, to: Pt, t: Side): Route {
  const end = (at: Pt, side: Side): End => ({ at, side, stub: { x: at.x + DIR[side].x * STUB, y: at.y + DIR[side].y * STUB } });
  const { pts: points, relaxed } = between(end(from, s), end(to, t), [[]], STUB);
  return { points, label: labelAt(points, 0, []), relaxed };
}

/**
 * The path through a route's points. Each corner is cut straight across, at 45 degrees: `cut` says how far before and
 * after corner i (with `before` px of line behind it and `after` px ahead) the line leaves the straight.
 */
export function trace(pts: Pt[], cut: (i: number, before: number, after: number) => number): string {
  const f = (v: number) => Math.round(v * 10) / 10;
  const toward = (c: Pt, to: Pt, by: number, len: number) => `${f(c.x + ((to.x - c.x) / (len || 1)) * by)},${f(c.y + ((to.y - c.y) / (len || 1)) * by)}`;
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1], pts[i], pts[i + 1]];
    const [l1, l2] = [dist(p, c), dist(c, n)];
    const by = cut(i, l1, l2);
    d += ` L${toward(c, p, by, l1)} L${toward(c, n, by, l2)}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${f(z.x)},${f(z.y)}`;
}
