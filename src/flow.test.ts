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
  assert.ok(estimateHeight(page({ sections: [{ id: 's1', type: 'hero' as const, title: 'Hero' }] })) > plain);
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

/* ---------- Building by hand: the next card, a card on an arrow, an arrow let go on the canvas ---------- */
{
  const { USUALLY_NEXT, addAt, addNext, facing, flowDir, insertOnEdge, nextSpot, plusSpot, sizeOf } = await import('./flow.ts');
  const { KIND_KEYS } = await import('./model.ts');
  type Kind = (typeof KIND_KEYS)[number];
  const step = (id: string, x: number, y: number, kind: Kind = 'page'): AppNode => ({ id, type: 'step', position: { x, y }, data: { label: id, kind, color: 'blue' } });
  const ask = (id: string, x: number, y: number): AppNode => ({ id, type: 'decision', position: { x, y }, data: { label: 'ok?' } });
  const lr = (source: string, target: string, more: { label?: string; dashed?: boolean } = {}) => makeEdge({ id: `${source}-${target}`, source, target, sourceHandle: 'r', targetHandle: 'l', ...more });
  const tb = (source: string, target: string) => makeEdge({ id: `${source}-${target}`, source, target, sourceHandle: 'b', targetHandle: 't' });
  /** No two cards closer than 12px (what untangle calls touching), and none on a note. */
  const clear = (nodes: AppNode[]) => {
    const r = nodes.filter((n) => n.type !== 'lane').map((n) => ({ id: n.id, gap: n.type === 'note' ? 0 : 12, ...n.position, ...sizeOf(n) }));
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
      const [a, b, g] = [r[i], r[j], Math.min(r[i].gap, r[j].gap)];
      assert.ok(a.x + a.w + g <= b.x || b.x + b.w + g <= a.x || a.y + a.h + g <= b.y || b.y + b.h + g <= a.y, `${a.id} and ${b.id} touch`);
    }
  };

  test('the first card out sits beside its source in the same row; the next ones go under the last, never on anything', () => {
    const nodes = [step('a', 0, 0), step('b', 330, 0), step('z', -330, 0)];
    const edges = [lr('z', 'a')];
    assert.deepEqual(nextSpot([nodes[0], nodes[2]], edges, 'a'), { position: { x: 330, y: 0 }, sourceHandle: 'r', targetHandle: 'l' }, 'first out: the same row, one gap along');
    const second = nextSpot(nodes, [...edges, lr('a', 'b')], 'a')!;
    assert.equal(second.position.x, 330, 'second out: in the column of the first');
    assert.equal(second.position.y, sizeOf(nodes[1]).h + 40, 'second out: under it');
    // A third, with the second in place, goes under the second; a card in the way is stepped past.
    const c = step('c', second.position.x, second.position.y);
    const blockerAt = second.position.y + sizeOf(c).h + 40;
    const third = nextSpot([...nodes, c, step('x', 400, blockerAt + 10)], [...edges, lr('a', 'b'), lr('a', 'c')], 'a')!;
    assert.ok(third.position.y >= blockerAt + 10 + sizeOf(c).h + 30, 'it moved on past the card in its way');
    clear([...nodes, c, step('x', 400, blockerAt + 10), step('new', third.position.x, third.position.y)]);
    assert.equal(nextSpot(nodes, edges, 'nope'), null);
  });

  test('on a map that runs top to bottom the next card goes below, and a second one beside the first', () => {
    const nodes = [step('a', 0, 0), step('b', 0, 210), step('up', 0, -210)];
    const first = nextSpot([nodes[0], nodes[2]], [tb('up', 'a')], 'a')!;
    assert.deepEqual([first.sourceHandle, first.targetHandle], ['b', 't']);
    assert.deepEqual(first.position, { x: 0, y: sizeOf(nodes[0]).h + 70 });
    const second = nextSpot(nodes, [tb('up', 'a'), tb('a', 'b')], 'a')!;
    assert.deepEqual(second.position, { x: 300, y: 210 }, 'beside the card it already leads to (264 wide, 40 apart, on the 10px grid)');
    // The way a card's own arrows run wins over the map's; a loop back says nothing; no arrows at all: the shape of the map.
    assert.equal(flowDir(nodes, [tb('up', 'a'), lr('x', 'y'), lr('y', 'z')], 'a'), 'TB');
    assert.equal(flowDir(nodes, [lr('x', 'y'), makeEdge({ source: 'a', target: 'up', sourceHandle: 'b', targetHandle: 'b', dashed: true })], 'a'), 'LR');
    assert.equal(flowDir(nodes, []), 'TB');
    assert.equal(flowDir([step('a', 0, 0), step('b', 400, 0)], []), 'LR');
  });

  test('the next card keeps off sticky notes and lane titles, and its lane grows to hold it', () => {
    const note: AppNode = { id: 'n', type: 'note', position: { x: 340, y: 10 }, width: 180, height: 180, data: { text: 'hi' } };
    const lane: AppNode = { id: 'L', type: 'lane', position: { x: -20, y: -40 }, width: 420, height: 280, zIndex: -1, data: { label: 'Paid', color: 'blue' } };
    const other: AppNode = { id: 'M', type: 'lane', position: { x: -20, y: 250 }, width: 900, height: 120, zIndex: -1, data: { label: 'Organic', color: 'pink' } };
    const a = step('a', 0, 0);
    const out = addNext([lane, other, a, note], [], 'a', step('new', 0, 0))!;
    const card = out.nodes.find((n) => n.id === 'new')!;
    clear(out.nodes);
    assert.deepEqual(card.position, { x: 330, y: 290 }, 'past the note (it ends at 190), then below the title of the lane under it (250 to 286)');
    const grown = out.nodes.find((n) => n.id === 'M')!;
    assert.ok(grown.position.y + grown.height! >= card.position.y + sizeOf(card).h, 'the lane it landed in holds it');
    assert.deepEqual(out.edges.map((e) => [e.source, e.target, e.sourceHandle, e.targetHandle]), [['a', 'new', 'r', 'l']]);
    // Beside its source and reaching out of the source's lane: that lane grows.
    const tight = addNext([{ ...lane, width: 500 } as AppNode, a], [], 'a', step('new', 0, 0))!;
    const l = tight.nodes.find((n) => n.id === 'L')!;
    assert.ok(l.position.x + l.width! >= 330 + 264, 'the lane cuts through the new card');
  });

  test('from a decision the new card takes the next free answer: Yes, then No, then none', () => {
    let map = { nodes: [ask('d', 0, 0)] as AppNode[], edges: [] as ReturnType<typeof makeEdge>[] };
    for (const id of ['one', 'two', 'three']) map = addNext(map.nodes, map.edges, 'd', step(id, 0, 0))!;
    assert.deepEqual(map.edges.map((e) => e.label), ['Yes', 'No', undefined]);
    clear(map.nodes);
  });

  test('a card put on an arrow goes between its ends: label and answer stay on the first half, the rest makes room', () => {
    const nodes = [step('a', 0, 0), ask('d', 330, 0), step('b', 530, 0), step('c', 860, 0), step('low', 530, 300), step('left', 0, 300)];
    const note: AppNode = { id: 'n', type: 'note', position: { x: 900, y: 300 }, width: 180, height: 180, data: { text: 'hi' } };
    const lane: AppNode = { id: 'L', type: 'lane', position: { x: -20, y: -40 }, width: 1200, height: 200, zIndex: -1, data: { label: 'Paid', color: 'blue' } };
    const edges = [lr('a', 'd'), lr('d', 'b', { label: 'Yes' }), lr('b', 'c')];
    const out = insertOnEdge([lane, ...nodes, note], edges, 'd-b', step('new', 0, 0, 'email'))!;
    const at = (id: string) => out.nodes.find((n) => n.id === id)!.position;
    assert.deepEqual(out.edges.map((e) => [e.id === 'd-b' ? 'd-b' : '', e.source, e.target, e.sourceHandle, e.targetHandle, e.label ?? '']),
      [['', 'a', 'd', 'r', 'l', ''], ['d-b', 'd', 'new', 'r', 'l', 'Yes'], ['', 'new', 'b', 'r', 'l', ''], ['', 'b', 'c', 'r', 'l', '']], 'two halves in the place of the arrow, the answer still leaving the decision');
    assert.equal(new Set(out.edges.map((e) => e.id)).size, 4);
    const by = at('b').x - 530;
    assert.ok(by > 0, 'the target moved along');
    assert.deepEqual([at('c').x - 860, at('low').x - 530, at('n').x - 900], [by, by, by], 'everything from the target on moved by the same');
    assert.deepEqual([at('a'), at('d'), at('left')], [{ x: 0, y: 0 }, { x: 330, y: 0 }, { x: 0, y: 300 }], 'what comes before stayed');
    assert.equal(out.nodes.find((n) => n.id === 'L')!.width, 1200 + by, 'the lane the cut runs through grew');
    assert.ok(at('new').x >= 330 + 132 + 60 && at('new').x + 264 + 60 <= at('b').x && at('new').y === 0, `the new card is on the line, between the two: ${JSON.stringify(at('new'))}`);
    clear(out.nodes);
    assert.equal(insertOnEdge(nodes, edges, 'nope', step('new', 0, 0)), null);
  });

  test('with room on the arrow nothing moves; a decision put there answers Yes; a loop back stays dashed on the way back', () => {
    const nodes = [step('a', 0, 0), step('b', 800, 0), step('c', 1130, 0)];
    const roomy = insertOnEdge(nodes, [lr('a', 'b'), lr('b', 'c')], 'a-b', ask('q', 0, 0))!;
    assert.deepEqual(roomy.nodes.slice(0, 3), nodes, 'no card moved');
    assert.deepEqual(roomy.edges.filter((e) => e.source === 'q').map((e) => [e.target, e.label]), [['b', 'Yes']]);
    const q = roomy.nodes.find((n) => n.id === 'q')!.position;
    assert.ok(q.x >= 264 + 60 && q.x + 132 + 60 <= 800, `the decision is in the gap: ${JSON.stringify(q)}`);
    // The loop back from c to a, labelled: the label leaves c, the dashes go back to a, and no card moves.
    const loop = makeEdge({ id: 'c-a', source: 'c', target: 'a', sourceHandle: 'b', targetHandle: 'b', label: 'No reply', dashed: true });
    const back = insertOnEdge(nodes, [lr('a', 'b'), lr('b', 'c'), loop], 'c-a', step('new', 0, 0, 'email'))!;
    assert.deepEqual(back.nodes.slice(0, 3), nodes);
    assert.deepEqual(back.edges.slice(2).map((e) => [e.source, e.target, e.label ?? '', !!e.data?.dashed, e.sourceHandle === 'b' || e.targetHandle === 'b']),
      [['c', 'new', 'No reply', false, true], ['new', 'a', '', true, true]]);
    clear(back.nodes);
  });

  test('an arrow let go on the canvas gets its card there, entered from the side it came from, off any card', () => {
    const nodes = [step('a', 0, 0), step('b', 330, 300)];
    const right = addAt(nodes, [], 'a', 'r', { x: 500, y: 50 }, step('new', 0, 0))!;
    const card = right.nodes.find((n) => n.id === 'new')!;
    assert.deepEqual(card.position, { x: 500, y: 50 - sizeOf(card).h / 2 }, 'its left side is where the arrow was let go');
    assert.deepEqual(right.edges.map((e) => [e.sourceHandle, e.targetHandle]), [['r', 'l']]);
    const below = addAt(nodes, [], 'a', 'b', { x: 130, y: 400 }, step('new', 0, 0))!;
    assert.equal(below.edges[0].targetHandle, 't');
    // Let go on top of another card: the new one lands beside it, not on it.
    clear(addAt(nodes, [], 'a', 'r', { x: 400, y: 350 }, step('new', 0, 0))!.nodes);
    assert.deepEqual([facing(nodes[0], nodes[1]), facing(nodes[1], nodes[0]), facing(nodes[0], step('u', 0, -300))], [['r', 'l'], ['l', 'r'], ['t', 'b']]);
  });

  test('the "usually next" table names known kinds only, two or three for every kind but the goal', () => {
    const kinds = new Set<string>(KIND_KEYS);
    for (const [from, next] of Object.entries(USUALLY_NEXT)) {
      assert.ok(kinds.has(from) || from === 'decision', `unknown kind in the table: ${from}`);
      assert.ok(next.length >= 2 && next.length <= 3, `${from}: ${next.length} suggestions`);
      assert.equal(new Set(next).size, next.length, `${from}: a kind twice`);
      for (const k of next) assert.ok(kinds.has(k) && k !== from, `${from} suggests ${k}`);
    }
    assert.deepEqual([...KIND_KEYS, 'decision'].filter((k) => !(k in USUALLY_NEXT)), ['goal'], 'only a goal has nothing after it');
  });

  test('the "+" of an arrow sits halfway along it, or further along when its label is there', () => {
    const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    assert.deepEqual(plusSpot(line), { x: 100, y: 0 });
    const moved = plusSpot(line, { x: 100, y: 0, w: 40 });
    assert.ok(Math.abs(moved.x - 100) > 38 || Math.abs(moved.y) > 26, `still on the label: ${JSON.stringify(moved)}`);
  });
}
