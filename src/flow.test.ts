import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { feedOrder, freeSpot, layout, nextEmail } from './flow.ts';
import { makeEdge, type AppNode } from './model.ts';

const build = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();

test('feed lists every step and decision once, starting from the start', () => {
  for (const t of TEMPLATES) {
    const doc = t.build();
    const order = feedOrder(doc.nodes, doc.edges);
    const pieces = doc.nodes.filter((n) => n.type === 'step' || n.type === 'decision').map((n) => n.id);
    assert.deepEqual([...order].sort(), [...pieces].sort(), `${t.id}: feed is missing or repeating pieces`);
  }
  assert.equal(feedOrder(build('flow').nodes, build('flow').edges)[0], 'st');
  assert.equal(feedOrder(build('touch').nodes, build('touch').edges)[0], 'st');
});

test('a chain reads in chain order', () => {
  const doc = build('delivery');
  assert.deepEqual(feedOrder(doc.nodes, doc.edges).slice(0, 5), ['p0s0', 'p0s1', 'p0s2', 'p1s0', 'p1s1']);
});

test('layout puts each step right of the one before it and never stacks two nodes', () => {
  const pos = layout(['a', 'b', 'c', 'd'], [
    { source: 'a', target: 'b' }, { source: 'b', target: 'c' }, { source: 'b', target: 'd' }, { source: 'd', target: 'a' },
  ]);
  assert.ok(pos.a.x < pos.b.x && pos.b.x < pos.c.x);
  assert.equal(new Set(Object.values(pos).map((p) => `${p.x},${p.y}`)).size, 4);
});

test('untangle separates stacked cards, grows their lane, and leaves clean maps alone', async () => {
  const { untangle } = await import('./flow.ts');
  for (const t of TEMPLATES) {
    const doc = t.build();
    assert.deepEqual(untangle(doc.nodes), doc.nodes, `${t.id}: a clean template moved`);
  }
  const lane = { id: 'L', type: 'lane' as const, position: { x: 0, y: 0 }, width: 600, height: 160, zIndex: -1, data: { label: 'Paid', color: 'blue' as const } };
  const card = (id: string, x: number) => ({ id, type: 'step' as const, position: { x, y: 40 }, data: { label: id, kind: 'ad' as const, color: 'blue' as const } });
  const out = untangle([lane, card('a', 20), card('b', 180), card('c', 340)]);
  const xs = out.filter((n) => n.type === 'step').map((n) => n.position.x);
  assert.ok(xs[1] >= xs[0] + 220 && xs[2] >= xs[1] + 220, `still overlapping: ${xs}`);
  assert.equal(new Set(out.filter((n) => n.type === 'step').map((n) => n.position.y)).size, 1, 'cards in a row should stay in one row');
  const grown = out.find((n) => n.id === 'L')!;
  assert.ok((grown.width ?? 0) >= xs[2] + 220, 'lane did not grow to hold its cards');
});

test('a lane that cuts through its own card grows to hold it', async () => {
  const { untangle } = await import('./flow.ts');
  const lane = { id: 'L', type: 'lane' as const, position: { x: 0, y: 0 }, width: 200, height: 160, zIndex: -1, data: { label: 'Organic', color: 'blue' as const } };
  const card = { id: 'c', type: 'step' as const, position: { x: 40, y: 40 }, data: { label: 'LinkedIn', kind: 'social' as const, color: 'blue' as const } };
  const out = untangle([lane, card]);
  const l = out.find((n) => n.id === 'L')!;
  assert.ok(l.position.x + (l.width ?? 0) >= 40 + 224, 'lane still cuts the card');
  assert.deepEqual(out.find((n) => n.id === 'c')!.position, { x: 40, y: 40 }, 'the card should not move');
});

test('arrange lays a map out left to right or top to bottom', async () => {
  const { arrange } = await import('./flow.ts');
  const doc = TEMPLATES.find((t) => t.id === 'touch')!.build();
  const flow = (dir: 'LR' | 'TB') => {
    const { nodes, edges } = arrange(doc.nodes, doc.edges, dir);
    const at = new Map(nodes.map((n) => [n.id, n.position]));
    const forward = edges.filter((e) => !e.data?.dashed);
    const ahead = forward.filter((e) => (dir === 'LR' ? at.get(e.target)!.x > at.get(e.source)!.x : at.get(e.target)!.y > at.get(e.source)!.y));
    return { ahead: ahead.length, total: forward.length, sides: new Set(forward.map((e) => `${e.sourceHandle}${e.targetHandle}`)) };
  };
  const lr = flow('LR');
  const tb = flow('TB');
  assert.equal(lr.ahead, lr.total, 'every arrow should point right');
  assert.equal(tb.ahead, tb.total, 'every arrow should point down');
  assert.deepEqual([...lr.sides], ['rl']);
  assert.deepEqual([...tb.sides], ['bt']);
});

test('a new card lands in free space next to the pieces already there', () => {
  const at = { x: 0, y: 0 };
  const step = (id: string, x: number, y: number): AppNode => ({ id, type: 'step', position: { x, y }, data: { label: id, kind: 'page', color: 'blue' } });
  assert.deepEqual(freeSpot([], at), at);
  const spot = freeSpot([step('a', 0, 0)], at);
  assert.notDeepEqual(spot, at);
  const far = Math.abs(spot.x) >= 264 + 30 || Math.abs(spot.y) >= 140 + 30;
  assert.ok(far, `spot ${JSON.stringify(spot)} still touches the card`);
});

test('after a decision the Feed reads the Yes way first, then the No way', () => {
  const step = (id: string, x: number, y: number): AppNode => ({ id, type: 'step', position: { x, y }, data: { label: id, kind: 'page', color: 'blue' } });
  const d: AppNode = { id: 'd', type: 'decision', position: { x: 300, y: 0 }, data: { label: 'ok?' } };
  // The No target sits first on the canvas; the Yes way still comes first.
  const nodes = [step('a', 0, 0), d, step('nope', 600, -200), step('yay', 600, 200)];
  const edges = [makeEdge({ source: 'a', target: 'd' }), makeEdge({ source: 'd', target: 'nope', label: 'No' }), makeEdge({ source: 'd', target: 'yay', label: 'Yes' })];
  assert.deepEqual(feedOrder(nodes, edges), ['a', 'd', 'yay', 'nope']);
});

test('a card is laid out as tall as it will be: sections and comments make room', async () => {
  const { estimateHeight } = await import('./flow.ts');
  const page = (extra: object): AppNode => ({ id: 'p', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Landing page', kind: 'page', color: 'yellow', note: 'The page people land on', ...extra } });
  const plain = estimateHeight(page({}));
  const site = { pages: [{ id: 'home', title: 'Landing page', parentId: null, sections: [{ id: 's1', type: 'hero' as const, title: 'Hero' }] }] };
  assert.ok(estimateHeight(page({ site })) > plain);
  assert.ok(estimateHeight(page({ comments: [{ id: 'c', text: 'hi', at: 0 }] })) > plain);
  assert.equal(estimateHeight({ id: 's', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Start', kind: 'start', color: 'green' } }), 50);
});

test('the next email takes over every arrow onward, a dashed loop included, and the first email leads to it', () => {
  const email: AppNode = { id: 'e1', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Welcome 1', kind: 'email', color: 'blue' } };
  const edges = [
    makeEdge({ source: 'p', target: 'e1' }),
    makeEdge({ source: 'e1', target: 'p', dashed: true, sourceHandle: 'b', targetHandle: 'b' }),
  ];
  const out = nextEmail(email as never, edges, 'e2');
  assert.equal(out.node.data.label, 'Welcome 2');
  const from = (id: string) => out.edges.filter((e) => e.source === id).map((e) => [e.target, !!e.data?.dashed]);
  assert.deepEqual(from('e1'), [['e2', false]], 'the first email now leads only to the new one');
  assert.deepEqual(from('e2'), [['p', true]], 'the new email carries the loop back on');
  assert.deepEqual(out.edges.filter((e) => e.target === 'e1').map((e) => e.source), ['p']);
});
