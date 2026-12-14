import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRouter, routeAll, type Arrow, type Box, type Pt, type Route, type Side } from './routes.ts';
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
  assert.deepEqual([leaves('a-top'), leaves('a-mid'), leaves('a-low')], [{ x: 264, y: 254 }, { x: 264, y: 270 }, { x: 264, y: 286 }], '16px apart around the middle of the side, top to bottom like their targets');
  assert.deepEqual(routes.get('a-mid')!.points.at(-1), { x: 500, y: 270 }, 'one arrow on a side stays in its middle');
  assert.equal(routeAll(boxes, arrows, { port: 10, pitch: 6 }).get('a-top')!.points[0].y, 260, 'the spacing is the look\'s own');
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
  assert.equal(routeAll(shared, [arrow('a', 'b'), arrow('a', 'c')]).get('a-b')!.points[0].y, 42);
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
  // The two that go up and the two that go down each get their own way, 8px apart.
  const downAt = (id: string) => segs(routes.get(id)!).find(([p, q]) => p.x === q.x)![0].x;
  assert.deepEqual([downAt('s-t0'), downAt('s-t1'), downAt('s-t3'), downAt('s-t2')], [448, 456, 448, 456], 'they turn just before their cards, and the one that goes furthest turns first');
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
  assert.deepEqual(['home-p1', 'home-p2', 'home-p3', 'home-far'].map((id) => mixed.get(id)!.points[0].x), [424, 424, 424, 440]);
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

/** A map's cards and arrows as the router takes them (heights estimated, as before the browser has measured them). */
function fromDoc(doc: ReturnType<(typeof TEMPLATES)[number]['build']>) {
  const boxes: Box[] = doc.nodes.filter((n) => n.type === 'step' || n.type === 'decision')
    .map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, ...sizeOf(n), diamond: n.type === 'decision' || undefined }));
  const arrows: Arrow[] = doc.edges.map((e) => ({
    id: e.id, source: e.source, target: e.target, sourceSide: (e.sourceHandle ?? 't') as Side, targetSide: (e.targetHandle ?? 't') as Side,
    label: typeof e.label === 'string' ? 14 + 6.4 * e.label.length : 0,
  }));
  return { boxes, arrows };
}

test('on the starter maps no line passes behind a card and no two lines lie on top of each other', (t) => {
  for (const tpl of TEMPLATES) {
    const { boxes, arrows } = fromDoc(tpl.build());
    if (!arrows.length) continue;
    for (const spacing of [{ port: 16, pitch: 8 }, { port: 10, pitch: 6 }]) {
      const routes = routeAll(boxes, arrows, spacing);
      // A line starts inside the box of its own decision (the diamond's edge slopes back from its tip): that is not behind it.
      const hidden = arrows.flatMap((a) => behind(routes.get(a.id)!, boxes.filter((k) => !(k.diamond && (k.id === a.source || k.id === a.target)))).map((k) => `${a.id} behind ${k}`));
      t.diagnostic(`${tpl.id} (${arrows.length} arrows, pitch ${spacing.pitch}): behind a card ${hidden.length}, on top of each other ${onTop(routes).length}`);
      assert.deepEqual(hidden, [], tpl.id);
      assert.deepEqual(onTop(routes), [], tpl.id);
    }
  }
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

test('after a card moves, the router that remembers gives exactly what a fresh one gives', () => {
  const { boxes, arrows } = bigMap();
  const router = makeRouter();
  router(boxes, arrows);
  const roll = dice(3);
  for (let i = 0; i < 80; i++) {
    const k = boxes[roll(boxes.length)];
    k.x += (roll(21) - 10) * 10;
    k.y += (roll(21) - 10) * 10;
    assert.deepEqual([...router(boxes, arrows)], [...routeAll(boxes, arrows)], `move ${i}`);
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
  t.diagnostic(`60 cards, 90 arrows: every route from nothing ${whole.toFixed(2)} ms; after one card moved 10px ${oneCard.toFixed(2)} ms (medians)`);
  assert.ok(oneCard < 16, `a drag frame has 16 ms: routing took ${oneCard.toFixed(2)} ms`);
});
