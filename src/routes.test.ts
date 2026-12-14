import test from 'node:test';
import assert from 'node:assert/strict';
import { SPACING, makeRouter, routeAll, type Arrow, type Box, type Pt, type Route, type Side } from './routes.ts';
import { TEMPLATES } from './templates.ts';
import { sizeOf } from './flow.ts';

const box = (id: string, x: number, y: number, w = 264, h = 100): Box => ({ id, x, y, w, h });
const arrow = (source: string, target: string, sourceSide: Side = 'r', targetSide: Side = 'l', more: Partial<Arrow> = {}): Arrow =>
  ({ id: `${source}-${target}`, source, target, sourceSide, targetSide, ...more });

type Seg = [Pt, Pt];
const segs = (r: Route): Seg[] => r.points.slice(1).map((p, i) => [r.points[i], p]);
/** The cards a route passes behind: a stretch of it runs inside the card. */
const behind = (r: Route, boxes: Box[]) => boxes.filter((k) => segs(r).some(([a, b]) =>
  Math.max(a.x, b.x) > k.x && Math.min(a.x, b.x) < k.x + k.w && Math.max(a.y, b.y) > k.y && Math.min(a.y, b.y) < k.y + k.h)).map((k) => k.id);
/** Pairs of routes with a stretch on top of each other: same line, more than 1px shared. */
function onTop(routes: Map<string, Route>): string[] {
  const out: string[] = [];
  const all = [...routes];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const hit = segs(all[i][1]).some(([a, b]) => segs(all[j][1]).some(([c, d]) => {
      const at = a.x === b.x ? 'x' : 'y', run = at === 'x' ? 'y' : 'x';
      return c[at] === d[at] && Math.abs(a[at] - c[at]) < 0.5 && Math.min(Math.max(a[run], b[run]), Math.max(c[run], d[run])) - Math.max(Math.min(a[run], b[run]), Math.min(c[run], d[run])) > 1;
    }));
    if (hit) out.push(`${all[i][0]} + ${all[j][0]}`);
  }
  return out;
}
/** How many times two routes cross. */
const crossings = (p: Route, q: Route) => segs(p).reduce((n, [a, b]) => n + segs(q).filter(([c, d]) => {
  const [h, v] = a.y === b.y ? [[a, b], [c, d]] : [[c, d], [a, b]];
  return h[0].y === h[1].y && v[0].x === v[1].x && v[0].x > Math.min(h[0].x, h[1].x) && v[0].x < Math.max(h[0].x, h[1].x) && h[0].y > Math.min(v[0].y, v[1].y) && h[0].y < Math.max(v[0].y, v[1].y);
}).length, 0);

test('arrows on one side of a card each get their own point, in the order of their other ends', () => {
  const boxes = [box('a', 0, 200, 264, 140), box('top', 500, 0), box('mid', 500, 220), box('low', 500, 440)];
  const arrows = [arrow('a', 'low'), arrow('a', 'top'), arrow('a', 'mid')];
  const routes = routeAll(boxes, arrows);
  const leaves = (id: string) => routes.get(id)!.points[0];
  assert.deepEqual([leaves('a-top'), leaves('a-mid'), leaves('a-low')], [{ x: 264, y: 260 }, { x: 264, y: 270 }, { x: 264, y: 280 }], '10px apart around the middle of the side, top to bottom like their targets');
  assert.deepEqual(routes.get('a-mid')!.points.at(-1), { x: 500, y: 270 }, 'one arrow on a side stays in its middle');
  assert.equal(routeAll(boxes, arrows, [], { port: 16, pitch: 9, stub: 47 }).get('a-top')!.points[0].y, 254, 'a heavier line takes more room: 16px apart at 6px');
  // Nothing crosses on the way out.
  const all = [...routes.values()];
  assert.equal(all.reduce((n, p, i) => n + all.slice(i + 1).reduce((m, q) => m + crossings(p, q), 0), 0), 0);
});

test('ports keep clear of a card\'s corners: on a short side they move closer together', () => {
  const boxes = [box('s', 0, 300, 180, 50), ...[0, 1, 2, 3, 4].map((i) => box(`t${i}`, 500, i * 150))];
  const routes = routeAll(boxes, [0, 1, 2, 3, 4].map((i) => arrow('s', `t${i}`)));
  const ys = [0, 1, 2, 3, 4].map((i) => routes.get(`s-t${i}`)!.points[0].y);
  assert.deepEqual(ys, [312.5, 318.75, 325, 331.25, 337.5], 'five arrows share the 25px a 50px side leaves between its corners');
});

test('a line a little out of true is made straight: the end alone on its side moves along it', () => {
  // Two cards of one row, one taller: their middles are 20px apart.
  const row = [box('a', 0, 0, 264, 100), box('b', 400, 0, 264, 140)];
  assert.deepEqual(routeAll(row, [arrow('a', 'b')]).get('a-b')!.points, [{ x: 264, y: 50 }, { x: 400, y: 50 }], 'it leaves the middle of its card and arrives straight');
  // Too far out of line to hide: both ends keep their middle, and the line turns twice.
  const far = [box('a', 0, 0, 264, 100), box('b', 400, 0, 264, 300)];
  const kinked = routeAll(far, [arrow('a', 'b')]).get('a-b')!.points;
  assert.deepEqual([kinked.length, kinked[0], kinked.at(-1)], [4, { x: 264, y: 50 }, { x: 400, y: 150 }]);
  // A decision is met at its tip: the card's end moves, never the diamond's.
  const tip = [box('a', 0, 0), { ...box('d', 72, 300, 132, 132), diamond: true }];
  const down = routeAll(tip, [arrow('a', 'd', 'b', 't')]).get('a-d')!.points;
  assert.deepEqual([down.length, down[0].x, down[1].x], [2, 138, 138]);
  assert.ok(down[1].y > 300 && down[1].y < 304, 'it ends on the rounded tip, a little inside the box');
  // An end that shares its side stays where the sharing put it.
  const shared = [box('a', 0, 0, 264, 100), box('b', 400, 0, 264, 140), box('c', 400, 300)];
  assert.equal(routeAll(shared, [arrow('a', 'b'), arrow('a', 'c')]).get('a-b')!.points[0].y, 45);
});

test('a route that would pass behind a card takes a free gap instead', () => {
  // Straight through the card in the middle: the simple route.
  const row = [box('a', 0, 0), box('wall', 400, 0), box('c', 800, 0)];
  const around = routeAll(row, [arrow('a', 'c')]).get('a-c')!;
  assert.deepEqual(behind(around, row), []);
  assert.equal(around.points.length, 6, 'out, up or down, across, back, in');
  assert.ok(around.points.some((p) => p.y <= -8 || p.y >= 108), 'the stretch across runs clear of the card');
  // The middle stretch would fall behind a card of the next column: it moves into the gap between two columns.
  const cols = [box('a', 0, 0), box('wall', 360, 100), box('c', 720, 300)];
  const moved = routeAll(cols, [arrow('a', 'c')]).get('a-c')!;
  assert.deepEqual(behind(moved, cols), []);
  const down = segs(moved).find(([p, q]) => p.x === q.x)!;
  assert.ok((down[0].x > 264 && down[0].x < 360) || (down[0].x > 624 && down[0].x < 720), `its way down is between two columns (x ${down[0].x})`);
  assert.equal(moved.points.length, 4, 'still one middle stretch');
});

test('when no gap is free the simple route is kept', () => {
  // The target is walled in on the side the arrow must arrive at.
  const boxes = [box('a', 0, 0), box('c', 600, 0), box('wall', 560, -200, 30, 500)];
  const r = routeAll(boxes, [arrow('a', 'c')]).get('a-c')!;
  assert.deepEqual(r.points, [{ x: 264, y: 50 }, { x: 600, y: 50 }]);
});

test('a loop back goes around the outside of the cards it passes', () => {
  const boxes = [box('a', 0, 0), box('tall', 360, 0, 264, 220), box('b', 720, 0)];
  // As Arrange lays loops out: out of the bottom, back into the bottom.
  const under = routeAll(boxes, [arrow('b', 'a', 'b', 'b')]).get('b-a')!;
  assert.deepEqual(behind(under, boxes), []);
  assert.ok(Math.max(...under.points.map((p) => p.y)) >= 228, 'it swings under the tall card between them');
  // Out of the right side and back into the left side of a card behind it.
  const back = routeAll(boxes, [arrow('b', 'a', 'r', 'l')]).get('b-a')!;
  assert.deepEqual(behind(back, boxes), []);
  assert.deepEqual([back.points[0], back.points.at(-1)], [{ x: 984, y: 50 }, { x: 0, y: 50 }]);
});

test('the label sits in the middle of the longest straight stretch that holds it', () => {
  const boxes = [box('a', 0, 0), box('c', 500, 300)];
  const route = (label: number) => routeAll(boxes, [arrow('a', 'c', 'b', 'l', { label })]).get('a-c')!;
  // Down 250px, then 368px across.
  assert.deepEqual(route(60).points, [{ x: 132, y: 100 }, { x: 132, y: 350 }, { x: 500, y: 350 }]);
  assert.deepEqual(route(60).label, { x: 316, y: 350 });
  assert.deepEqual(route(400).label, { x: 132, y: 225 }, 'a label wider than the stretch across would sit on its corner: it goes on the way down');
  // Beside a card, the label would slip under it: the next stretch takes it.
  const beside = [...boxes, box('near', 180, 150, 100, 150)];
  const r = routeAll(beside, [arrow('a', 'c', 'b', 'l', { label: 110 })]).get('a-c')!;
  assert.deepEqual(behind(r, beside), []);
  assert.ok(!beside.some((k) => r.label.x + 55 > k.x && r.label.x - 55 < k.x + k.w && r.label.y + 10 > k.y && r.label.y - 10 < k.y + k.h), 'the label is under no card');
});

test('lines that would share a stretch run side by side, without crossing', () => {
  const boxes = [box('s', 0, 300), ...[0, 1, 2, 3].map((i) => box(`t${i}`, 500, i * 200))];
  const arrows = [0, 1, 2, 3].map((i) => arrow('s', `t${i}`));
  const routes = routeAll(boxes, arrows);
  assert.deepEqual(onTop(routes), []);
  const all = [...routes.values()];
  assert.equal(all.reduce((n, p, i) => n + all.slice(i + 1).reduce((m, q) => m + crossings(p, q), 0), 0), 0);
  // The two that go up and the two that go down each get their own way, 6px apart.
  const downAt = (id: string) => segs(routes.get(id)!).find(([p, q]) => p.x === q.x)![0].x;
  assert.deepEqual([downAt('s-t0'), downAt('s-t1'), downAt('s-t3'), downAt('s-t2')], [449, 455, 449, 455], 'they turn 48px before their cards, and the one that goes furthest turns first');
  // Two arrows between the same two cards.
  const twice = routeAll(boxes, [arrow('s', 't0'), { ...arrow('s', 't0'), id: 'again' }]);
  assert.deepEqual(onTop(twice), []);
});

test('a site\'s tree lines keep the middle of the side and share their trunk', () => {
  const boxes = [box('home', 300, 0), box('p1', 0, 300), box('p2', 300, 300), box('p3', 600, 300)];
  const routes = routeAll(boxes, ['p1', 'p2', 'p3'].map((p) => arrow('home', p, 'b', 't', { tree: true })));
  for (const r of routes.values()) assert.deepEqual(r.points[0], { x: 432, y: 100 });
  assert.equal(segs(routes.get('home-p1')!)[1][0].y, segs(routes.get('home-p3')!)[1][0].y, 'one trunk');
  // With an arrow on the same side, the trunk takes one place beside it: no arrow starts on top of the tree.
  const mixed = routeAll([...boxes, box('far', 900, 300)], [...['p1', 'p2', 'p3'].map((p) => arrow('home', p, 'b', 't', { tree: true })), arrow('home', 'far', 'b', 't')]);
  assert.deepEqual(['home-p1', 'home-p2', 'home-p3', 'home-far'].map((id) => mixed.get(id)!.points[0].x), [427, 427, 427, 437]);
});

test('the same cards and arrows always give the same routes', () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  const { boxes, arrows } = fromDoc(doc);
  assert.deepEqual([...routeAll(boxes, arrows)], [...routeAll(boxes, arrows)]);
  const router = makeRouter();
  const first = router(boxes, arrows);
  const again = router(boxes.map((k) => ({ ...k })), arrows.map((a) => ({ ...a })));
  for (const [id, r] of first) assert.equal(again.get(id), r, 'asked again with nothing changed, the router hands back the same object');
});

/** A map's cards, notes, lanes and arrows as the router takes them (heights estimated, as before the browser has measured them). */
function fromDoc(doc: ReturnType<(typeof TEMPLATES)[number]['build']>) {
  const boxOf = (n: (typeof doc.nodes)[number]): Box => ({ id: n.id, x: n.position.x, y: n.position.y, ...sizeOf(n), diamond: n.type === 'decision' || undefined });
  const boxes = doc.nodes.filter((n) => n.type !== 'lane').map(boxOf);
  const lanes = doc.nodes.filter((n) => n.type === 'lane').map(boxOf);
  const arrows: Arrow[] = doc.edges.map((e) => ({
    id: e.id, source: e.source, target: e.target, sourceSide: (e.sourceHandle ?? 't') as Side, targetSide: (e.targetHandle ?? 't') as Side,
    label: typeof e.label === 'string' ? 14 + 6.4 * e.label.length : 0,
  }));
  return { boxes, arrows, lanes };
}

test('on the starter maps no line passes behind a card or a note, no two lines lie on top of each other and the rule never gives way', (t) => {
  for (const tpl of TEMPLATES) {
    const { boxes, arrows, lanes } = fromDoc(tpl.build());
    if (!arrows.length) continue;
    // The spacing of a 3px line, of a 1px line, and of a 6px line 10px from its cards (Edge.tsx, measures).
    for (const spacing of [SPACING, { port: 6, pitch: 4, stub: 20 }, { port: 16, pitch: 9, stub: 47 }]) {
      const routes = routeAll(boxes, arrows, lanes, spacing);
      // A line starts inside the box of its own decision (the diamond's edge slopes back from its tip): that is not behind it.
      const hidden = arrows.flatMap((a) => behind(routes.get(a.id)!, boxes.filter((k) => !(k.diamond && (k.id === a.source || k.id === a.target)))).map((k) => `${a.id} behind ${k}`));
      const relaxed = [...routes].filter(([, r]) => r.relaxed).map(([id, r]) => `${id}: ${r.relaxed}`);
      t.diagnostic(`${tpl.id} (${arrows.length} arrows, ${lanes.length} lanes, pitch ${spacing.pitch}, stub ${spacing.stub}): behind a card or note ${hidden.length}, on top of each other ${onTop(routes).length}, rule relaxed for ${relaxed.length}`);
      assert.deepEqual(hidden, [], tpl.id);
      assert.deepEqual(onTop(routes), [], tpl.id);
      assert.deepEqual(relaxed, [], tpl.id);
    }
  }
});

const lane = (id: string, x: number, y: number, w: number, h: number): Box => ({ id, x, y, w, h });
/** A lane's title strip, as the router takes it: the top 36px. */
const strip = (l: Box): Box => ({ ...l, h: 36 });

test('a line between two cards outside a lane goes around the lane', () => {
  const boxes = [box('a', 0, 0), box('c', 900, 0), box('in', 450, 20)];
  const lanes = [lane('L', 400, -60, 364, 260)];
  const r = routeAll(boxes, [arrow('a', 'c')], lanes).get('a-c')!;
  assert.deepEqual(behind(r, lanes), [], 'no stretch of it runs inside the lane');
  assert.equal(r.relaxed, 0);
  assert.ok(r.points.some((p) => p.y <= -68 || p.y >= 208), 'it passes over or under, 8px clear');
  // Without the lane the same line is straight.
  assert.equal(routeAll([boxes[0], boxes[1]], [arrow('a', 'c')]).get('a-c')!.points.length, 2);
  // A lane one of its two cards is in is no obstacle: the line runs straight into it.
  const own = routeAll(boxes, [arrow('a', 'in')], lanes).get('a-in')!;
  assert.deepEqual([own.relaxed, own.points.length, own.points.at(-1)], [0, 2, { x: 450, y: 50 }]);
  // "In a lane" is where the middle of the card is: a card that only overlaps the lane is outside it.
  const half = routeAll([box('c', 900, 0), box('half', 200, 120)], [arrow('half', 'c')], lanes).get('half-c')!;
  assert.deepEqual([half.relaxed, behind(half, lanes)], [2, ['L']], 'its line starts inside a lane that is not its own, so it has to cross it');
});

test('a line into a lane does not cross the lane\'s title strip', () => {
  const lanes = [lane('L', 500, 300, 464, 320)];
  const boxes = [box('s', 0, 0), box('t', 600, 420)];
  // The target is met from above, where the title is: the line comes in through the side of the lane instead.
  for (const from of ['b', 'r'] as const) {
    const r = routeAll(boxes, [arrow('s', 't', from, 't')], lanes).get('s-t')!;
    assert.deepEqual(behind(r, lanes.map(strip)), [], `from its ${from} side`);
    assert.deepEqual([r.relaxed, r.points.at(-1)], [0, { x: 732, y: 420 }]);
    assert.ok(segs(r).some(([p, q]) => p.y === q.y && Math.min(p.x, q.x) < 500 && Math.max(p.x, q.x) > 500 && p.y > 344), 'it crosses the left edge of the lane, below the strip');
  }
  // A card right under the title, met from above: there is no other way in, so the strip is crossed (and said so).
  const tight = [box('s', 0, 0), box('t', 600, 345)];
  const r = routeAll(tight, [arrow('s', 't', 'b', 't')], lanes).get('s-t')!;
  assert.equal(r.relaxed, 1);
  assert.deepEqual(behind(r, lanes.map(strip)), ['L']);
});

test('a sticky note in the way is passed like a card', () => {
  const boxes = [box('a', 0, 0), box('c', 800, 0), box('note', 420, -40, 200, 180)];
  const r = routeAll(boxes, [arrow('a', 'c')]).get('a-c')!;
  assert.deepEqual(behind(r, boxes), []);
  assert.equal(r.relaxed, 0);
  assert.ok(r.points.some((p) => p.y <= -48 || p.y >= 148), 'the stretch across runs 8px clear of the note');
});

test('when the whole rule cannot hold it gives way a step at a time: own title strip, then a foreign lane, then the simple route', () => {
  // 2: the target's port is inside a lane the target is not in (its middle is outside). The lane is crossed; the note is not.
  const boxes = [box('a', 0, 0), box('c', 900, 0), box('note', 420, -40, 200, 180)];
  const fence = [lane('F', 800, -200, 150, 500)];
  const crossed = routeAll(boxes, [arrow('a', 'c')], fence).get('a-c')!;
  assert.equal(crossed.relaxed, 2);
  assert.deepEqual(behind(crossed, boxes), [], 'still behind no card and no note');
  // 1 before 2: the line crosses the title of its own lane rather than a lane that is not its own.
  const lanes = [lane('own', 500, 300, 464, 320), lane('other', 200, 150, 200, 500)];
  const tight = [box('s', 0, 0), box('t', 600, 345)];
  const r = routeAll(tight, [arrow('s', 't', 'b', 't')], lanes).get('s-t')!;
  assert.equal(r.relaxed, 1);
  assert.deepEqual(behind(r, [lanes[1]]), []);
  // 3: the target is walled in by a card: the simple route, as before lanes counted.
  const walled = [box('a', 0, 0), box('c', 600, 0), box('wall', 560, -200, 30, 500)];
  assert.equal(routeAll(walled, [arrow('a', 'c')], fence).get('a-c')!.relaxed, 3);
});

test('with lanes and notes too, the same input always gives the same routes', () => {
  const { boxes, arrows, lanes } = fenced();
  assert.deepEqual([...routeAll(boxes, arrows, lanes)], [...routeAll(boxes, arrows, lanes)]);
  const router = makeRouter();
  const first = router(boxes, arrows, lanes);
  const again = router(boxes.map((k) => ({ ...k })), arrows.map((a) => ({ ...a })), lanes.map((l) => ({ ...l })));
  for (const [id, r] of first) assert.equal(again.get(id), r, 'asked again with nothing changed, the router hands back the same object');
});

// A seeded shuffle of moves: the same every run.
function dice(seed: number) { let s = seed; return (n: number) => { s = (s * 1664525 + 1013904223) % 4294967296; return Math.floor((s / 4294967296) * n); }; }

/** 60 cards in 10 columns and 90 arrows: every card to the next in its row, then jumps, steps down and loops back. */
function bigMap() {
  const boxes: Box[] = [];
  for (let c = 0; c < 10; c++) for (let r = 0; r < 6; r++) boxes.push(box(`${c}.${r}`, c * 360, r * 200, 264, 120));
  const arrows: Arrow[] = [];
  for (let c = 0; c < 9; c++) for (let r = 0; r < 6; r++) arrows.push(arrow(`${c}.${r}`, `${c + 1}.${r}`));
  const roll = dice(7);
  while (arrows.length < 90) {
    const [c, r] = [roll(10), roll(6)];
    const kind = roll(3);
    const to = kind === 0 ? `${Math.min(9, c + 2 + roll(3))}.${roll(6)}` : kind === 1 ? `${c}.${(r + 1 + roll(4)) % 6}` : `${Math.max(0, c - 1 - roll(3))}.${r}`;
    const a = kind === 1 ? arrow(`${c}.${r}`, to, 'b', 't') : kind === 2 ? arrow(`${c}.${r}`, to, 'b', 'b') : arrow(`${c}.${r}`, to);
    if (to !== `${c}.${r}` && !arrows.some((x) => x.id === a.id)) arrows.push(a);
  }
  return { boxes, arrows };
}

/** The same map with six lanes (three cards of a column in each, their title above the first) and four sticky notes between its rows. */
function fenced() {
  const { boxes, arrows } = bigMap();
  const lanes = [[1, 0], [3, 0], [5, 0], [7, 0], [2, 3], [6, 3]].map(([c, r], i) => lane(`lane${i}`, c * 360 - 30, r * 200 - 56, 324, 600));
  for (const [i, c] of [0, 4, 8, 9].entries()) boxes.push(box(`note${i}`, c * 360 + 40, 1 * 200 + 130, 180, 60));
  return { boxes, arrows, lanes };
}

test('after a card, a note or a lane moves, the router that remembers gives exactly what a fresh one gives', () => {
  const { boxes, arrows, lanes } = fenced();
  const router = makeRouter();
  router(boxes, arrows, lanes);
  const roll = dice(3);
  for (let i = 0; i < 80; i++) {
    // Mostly a card or a note (cards wander in and out of the lanes); every tenth move, a lane.
    const k = i % 10 === 9 ? lanes[roll(lanes.length)] : boxes[roll(boxes.length)];
    k.x += (roll(21) - 10) * 10;
    k.y += (roll(21) - 10) * 10;
    assert.deepEqual([...router(boxes, arrows, lanes)], [...routeAll(boxes, arrows, lanes)], `move ${i}`);
  }
  // A card far from an arrow leaves that arrow's route alone: the very same object comes back.
  const far = [box('a', 0, 0), box('b', 500, 0), box('x', 3000, 3000), box('y', 3500, 3000)];
  const two = [arrow('a', 'b'), arrow('x', 'y')];
  const r2 = makeRouter();
  const before = r2(far, two);
  far[3].y += 40;
  const after = r2(far, two);
  assert.equal(after.get('a-b'), before.get('a-b'));
  assert.notEqual(after.get('x-y'), before.get('x-y'));
});

test('a map of 60 cards and 90 arrows is routed again fast enough to drag a card', (t) => {
  const { boxes, arrows } = bigMap();
  const time = (fn: () => void, runs: number) => {
    const all = Array.from({ length: runs }, () => { const t0 = performance.now(); fn(); return performance.now() - t0; }).sort((a, b) => a - b);
    return all[Math.floor(runs / 2)];
  };
  const whole = time(() => routeAll(boxes, arrows), 40);
  const router = makeRouter();
  router(boxes, arrows);
  const k = boxes[27];
  let step = 0;
  const oneCard = time(() => { k.x += step++ % 2 ? 10 : -10; k.y += 10; router(boxes, arrows); }, 200);
  t.diagnostic(`60 cards, 90 arrows: every route from nothing ${whole.toFixed(2)} ms; after one card moved 10px ${oneCard.toFixed(2)} ms (medians). Simple route ${[...router(boxes, arrows).values()].filter((r) => r.relaxed).length}`);
  assert.ok(oneCard < 16, `a drag frame has 16 ms: routing took ${oneCard.toFixed(2)} ms`);
  // The same with six lanes and four notes to keep off.
  const f = fenced();
  const wholeFenced = time(() => routeAll(f.boxes, f.arrows, f.lanes), 40);
  const remembering = makeRouter();
  const routes = remembering(f.boxes, f.arrows, f.lanes);
  const levels = [0, 1, 2, 3].map((n) => [...routes.values()].filter((r) => r.relaxed === n).length);
  const card = f.boxes[27];
  const oneFenced = time(() => { card.x += step++ % 2 ? 10 : -10; card.y += 10; remembering(f.boxes, f.arrows, f.lanes); }, 200);
  const oneLane = time(() => { f.lanes[2].x += step++ % 2 ? 10 : -10; remembering(f.boxes, f.arrows, f.lanes); }, 100);
  t.diagnostic(`60 cards, 90 arrows, 6 lanes, 4 notes: every route from nothing ${wholeFenced.toFixed(2)} ms; after one card moved ${oneFenced.toFixed(2)} ms; after a lane moved ${oneLane.toFixed(2)} ms (medians). Rule kept whole by ${levels[0]} lines, own title strip crossed by ${levels[1]}, a foreign lane by ${levels[2]}, simple route ${levels[3]}`);
  assert.ok(oneFenced < 16 && oneLane < 16, `a drag frame has 16 ms: routing took ${oneFenced.toFixed(2)} ms after a card, ${oneLane.toFixed(2)} ms after a lane`);
});
