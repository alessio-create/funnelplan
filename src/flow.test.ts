import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { emailChain, notesOn, estimateHeight, feedOrder, freeSpot, laneOf, layout, moveStep, nextEmail, type Moved } from './flow.ts';
import { makeEdge, sanitize, type AppEdge, type AppNode, type Kind, type LaneNode } from './model.ts';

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

test('the Feed follows one way to its end before the next, and reads a step that two ways reach once, after both', () => {
  const step = (id: string, x: number, y: number, extra: object = {}): AppNode => ({ id, type: 'step', position: { x, y }, data: { label: id, kind: 'page', color: 'blue', ...extra } });
  const d: AppNode = { id: 'd', type: 'decision', position: { x: 300, y: 0 }, data: { label: 'paid?' } };
  const nodes = [
    step('a', 0, 0), d, step('y1', 600, -200), step('y2', 900, -200), step('n1', 600, 200), step('n2', 900, 200), step('both', 1200, 0), step('end', 1500, 0),
    step('alone', 0, 900), step('about', 300, 600, { page: { site: 'both' } }), step('ad', 0, 600),
  ];
  const e = (source: string, target: string, label?: string, dashed = false) => makeEdge({ source, target, label, dashed });
  const edges = [
    e('a', 'd'), e('d', 'n1', 'No'), e('d', 'y1', 'Yes'), e('y1', 'y2'), e('n1', 'n2'), e('y2', 'both'), e('n2', 'both'), e('both', 'end'),
    e('n2', 'a', undefined, true), e('ad', 'both'),
  ];
  // Yes to its end, then No; "both" waits for the two ways and for the ad that also leads to it; then the page no arrow reaches, then the card joined to nothing.
  assert.deepEqual(feedOrder(nodes, edges), ['a', 'd', 'y1', 'y2', 'n1', 'n2', 'ad', 'both', 'end', 'about', 'alone']);
  // Solid arrows in a ring still give every step once.
  const ring = [...edges, e('end', 'y1')];
  assert.deepEqual([...feedOrder(nodes, ring)].sort(), nodes.map((n) => n.id).sort());
});

test('a card is laid out as tall as it will be: every row makes its room, and long text never more than its clamp', () => {
  const page = (extra: object): AppNode => ({ id: 'p', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Landing page', kind: 'page', color: 'yellow', note: 'The page people land on', ...extra } });
  const plain = estimateHeight(page({}));
  assert.ok(estimateHeight(page({ sections: [{ id: 's1', type: 'hero' as const, title: 'Hero' }] })) > plain);
  assert.ok(estimateHeight(page({ comments: [{ id: 'c', text: 'hi', at: 0 }] })) > plain);
  assert.equal(estimateHeight({ id: 's', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Start', kind: 'start', color: 'green' } }), 50);
  // Row by row, as styles.css draws them: the head, the description, the hook over it, the sections line, the footer, the comment.
  const email = (extra: object): AppNode => ({ id: 'e', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Reminder', kind: 'email', color: 'blue', ...extra } });
  assert.equal(estimateHeight(email({})), 100, 'the head and the footer ("To write")');
  assert.equal(estimateHeight(email({ note: 'One day after the form' })), 129);
  assert.equal(estimateHeight(email({ fields: { subject: 'Your seat is held until Friday' } })), 129, 'the hook alone takes the description\'s place');
  assert.equal(estimateHeight(email({ fields: { subject: 'Your seat is held until Friday' }, note: 'One day after the form' })), 150, 'the hook, then the description on one line');
  assert.equal(estimateHeight(email({ label: 'A welcome email with a longer name' })), 119, 'a title of two lines');
  assert.equal(estimateHeight({ id: 'g', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Seat paid', kind: 'goal', color: 'red' } }), 66, 'nothing to say: the head alone');
  assert.equal(estimateHeight(page({ note: undefined, sections: [{ id: 's1', type: 'hero' as const, title: 'Hero' }] })), 125, 'the sections line');
  // Text that runs long never grows a card past its clamp: two lines of hook, one of description, two of comment.
  const long = 'word '.repeat(200);
  assert.equal(estimateHeight(email({ fields: { subject: long }, note: long, comments: [{ id: 'c', text: long, at: 0 }] })), 231);
});

/*
 * The height of every card of the starter templates, measured in the browser (headless Edge, the built app, each card's
 * offsetHeight at 264px wide). The estimate sizes cards before the browser has measured them, for the layout and for
 * the lines that go around them: it must say the same. Measure again when the card's rows change (styles.css).
 */
const MEASURED: Record<string, Record<string, number>> = {
  system: { aw: 50, br: 114, am: 114, cm: 114, cc: 148, ce: 148, dm: 148, ps: 148, yt: 129, li: 148, tt: 129, ig: 129, fb: 129, md: 129, ss: 129, loc: 114, d0: 153, d1: 153, d2: 153, d3: 129, d4: 148, d5: 129, d6: 129, com: 129, rh: 129, q: 172, cal: 129, pr: 95 },
  flow: { st: 50, hl: 95, hr: 148, meta: 129, gads: 148, lads: 129, oli: 148, ofb: 129, oig: 129, sn: 129, pls: 166, lp1: 153, rt: 166, qp: 172, fu: 148, po: 95 },
  plan: { st: 50, os: 148, meta: 148, wl: 172, ws: 148, ba: 148, ap: 153, lt: 166, pay: 129, won: 66, ps: 148, com: 129, in: 66, np: 148, nx: 172 },
  touch: { st: 50, ga: 148, os: 129, ma: 129, li: 129, bp: 153, dm: 129, ws: 153, oi: 172, rt: 148, ld: 95, wl: 129, bk: 129, mb: 129, ty: 153, dc: 95 },
  delivery: { p0s0: 95, p0s1: 114, p0s2: 114, p1s0: 114, p1s1: 95, p2s0: 95, p2s1: 95, p2s2: 95, p2s3: 95, p2s4: 95, p3s0: 95, p3s1: 114, p3s2: 95, p3s3: 95, p4s0: 114, p4s1: 95, p4s2: 95, p4s3: 95 },
};

test('every card of the starter templates is estimated as tall as the browser draws it, within 2px', () => {
  for (const t of TEMPLATES) {
    const steps = sanitize(t.build()).nodes.filter((n) => n.type === 'step');
    assert.deepEqual(steps.map((n) => n.id).sort(), Object.keys(MEASURED[t.id]).sort(), `${t.id}: a card was added or removed: measure it`);
    for (const n of steps) assert.ok(Math.abs(estimateHeight(n) - MEASURED[t.id][n.id]) <= 2, `${t.id}/${n.id}: estimated ${estimateHeight(n)}, measured ${MEASURED[t.id][n.id]}`);
  }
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

// ---------- moveStep: a row dragged in the Feed changes the map ----------
const card = (id: string, x: number, y: number, kind: Kind = 'page', extra: object = {}): AppNode =>
  ({ id, type: 'step', position: { x, y }, data: { label: id, kind, color: 'blue', ...extra } });
const arrow = (source: string, target: string, label?: string, dashed = false) => makeEdge({ id: `${source}-${target}`, source, target, sourceHandle: 'r', targetHandle: 'l', label, dashed });
type Doc = { nodes: AppNode[]; edges: AppEdge[] };
const moved = (r: Moved): Doc => { assert.ok(!('refused' in r), `refused: ${'refused' in r ? r.refused : ''}`); return r as Doc; };
const refusal = (r: Moved) => { assert.ok('refused' in r, 'this move should be refused'); return (r as { refused: string }).refused; };
/** The order asked for: the card taken out and put in front of `before` (null: last). */
const asked = (order: string[], id: string, before: string | null) => { const rest = order.filter((x) => x !== id); if (before !== id) rest.splice(before === null ? rest.length : rest.indexOf(before), 0, id); return before === id ? order : rest; };
const solidPairs = (edges: AppEdge[]) => edges.filter((e) => !e.data?.dashed).map((e) => `${e.source}>${e.target}`).sort();
const spots = (nodes: AppNode[]) => nodes.map((n) => `${n.position.x},${n.position.y}`).sort();
/** What must hold after any move: every card still there, every arrow joins two of them, none twice, none to itself. */
function sound(before: Doc, after: Doc, why: string) {
  assert.deepEqual(after.nodes.map((n) => n.id).sort(), before.nodes.map((n) => n.id).sort(), `${why}: a card was lost or added`);
  const ids = new Set(after.nodes.map((n) => n.id));
  for (const e of after.edges) {
    assert.ok(ids.has(e.source) && ids.has(e.target), `${why}: the arrow ${e.source} > ${e.target} has a missing end`);
    assert.notEqual(e.source, e.target, `${why}: an arrow from ${e.source} to itself`);
  }
  const keys = after.edges.map((e) => `${e.source}>${e.target}>${!!e.data?.dashed}`);
  assert.equal(new Set(keys).size, keys.length, `${why}: an arrow is there twice`);
  assert.equal(new Set(after.edges.map((e) => e.id)).size, after.edges.length, `${why}: two arrows share an id`);
  const pieces = after.nodes.filter((n) => n.type === 'step' || n.type === 'decision').map((n) => n.id);
  assert.deepEqual([...feedOrder(after.nodes, after.edges)].sort(), [...pieces].sort(), `${why}: the Feed lost or repeated a row`);
}

test('in a straight chain a row lands where it is dropped, the arrows follow, and the cards trade places', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const doc: Doc = { nodes: ids.map((id, i) => card(id, i * 330, 0)), edges: ids.slice(1).map((id, i) => arrow(ids[i], id)) };
  for (const id of ids) for (const before of [...ids, null]) {
    const want = asked(ids, id, before);
    const out = moved(moveStep(doc.nodes, doc.edges, id, before));
    if (want.join() === ids.join()) { assert.equal(out.nodes, doc.nodes, 'dropped where it was: the map comes back untouched'); continue; }
    sound(doc, out, `${id} before ${before}`);
    assert.deepEqual(feedOrder(out.nodes, out.edges), want, `${id} before ${before}`);
    assert.deepEqual(solidPairs(out.edges), want.slice(1).map((x, i) => `${want[i]}>${x}`).sort(), 'the arrows are one chain in the new order');
    assert.deepEqual(want.map((x) => out.nodes.find((n) => n.id === x)!.position.x), ids.map((_, i) => i * 330), 'the chain still runs left to right over the same places');
  }
});

test('siblings trade places and no arrow changes', () => {
  // A start, three channels side by side, one page they all lead to.
  const doc: Doc = {
    nodes: [card('s', 0, 200, 'start'), card('meta', 330, 0, 'ad'), card('ig', 330, 200, 'social'), card('list', 330, 400, 'email'), card('page', 700, 200)],
    edges: [arrow('s', 'meta'), arrow('s', 'ig'), arrow('s', 'list'), arrow('meta', 'page'), arrow('ig', 'page'), arrow('list', 'page')],
  };
  assert.deepEqual(feedOrder(doc.nodes, doc.edges), ['s', 'meta', 'ig', 'list', 'page']);
  for (const [id, before] of [['list', 'meta'], ['meta', 'page'], ['ig', 'meta'], ['meta', 'list']] as const) {
    const out = moved(moveStep(doc.nodes, doc.edges, id, before));
    assert.equal(out.edges, doc.edges, 'siblings: nothing is rewired');
    assert.deepEqual(feedOrder(out.nodes, out.edges), asked(['s', 'meta', 'ig', 'list', 'page'], id, before));
    assert.deepEqual(spots(out.nodes), spots(doc.nodes), 'the same places, traded');
  }
  // Two cards nothing leads to are siblings too; the start stays first whatever is dropped above it.
  const loose: Doc = { nodes: [...doc.nodes, card('x', 0, 600), card('y', 330, 600)], edges: doc.edges };
  assert.deepEqual(feedOrder(moved(moveStep(loose.nodes, loose.edges, 'y', 'x')).nodes, loose.edges).slice(-2), ['y', 'x']);
  assert.match(refusal(moveStep(loose.nodes, loose.edges, 'x', 's')), /start card stays first/);
  assert.match(refusal(moveStep(loose.nodes, loose.edges, 's', null)), /start card stays first/);
});

test('an email sequence reorders as a sequence', () => {
  const doc: Doc = {
    nodes: [card('form', 0, 0, 'form'), card('e1', 330, 0, 'email'), card('e2', 660, 0, 'email'), card('e3', 990, 0, 'email'), card('goal', 1320, 0, 'goal')],
    edges: [arrow('form', 'e1'), arrow('e1', 'e2'), arrow('e2', 'e3'), arrow('e3', 'goal')],
  };
  const out = moved(moveStep(doc.nodes, doc.edges, 'e3', 'e1'));
  sound(doc, out, 'e3 before e1');
  assert.deepEqual(feedOrder(out.nodes, out.edges), ['form', 'e3', 'e1', 'e2', 'goal']);
  assert.deepEqual(emailChain(out.nodes, out.edges, 'e1'), ['e3', 'e1', 'e2']);
  const back = moved(moveStep(out.nodes, out.edges, 'e3', 'goal'));
  assert.deepEqual(emailChain(back.nodes, back.edges, 'e1'), ['e1', 'e2', 'e3']);
  assert.deepEqual(solidPairs(back.edges), solidPairs(doc.edges), 'dragged back: the arrows are as they were');
  assert.deepEqual(back.nodes.map((n) => n.position), doc.nodes.map((n) => n.position), 'and so are the places');
});

test('a chain inside one lane reorders inside it', () => {
  const lane: AppNode = { id: 'L', type: 'lane', position: { x: 300, y: -40 }, width: 1040, height: 240, zIndex: -1, data: { label: 'Nurture', color: 'blue' } };
  const doc: Doc = {
    nodes: [lane, card('s', 0, 0, 'start'), card('a', 330, 0), card('b', 660, 0), card('c', 990, 0), card('z', 1400, 0, 'goal')],
    edges: [arrow('s', 'a'), arrow('a', 'b'), arrow('b', 'c'), arrow('c', 'z')],
  };
  const lanes = (nodes: AppNode[]) => nodes.filter((n): n is LaneNode => n.type === 'lane');
  for (const [id, before] of [['c', 'a'], ['a', 'z'], ['b', 'a'], ['a', 'c']] as const) {
    const out = moved(moveStep(doc.nodes, doc.edges, id, before));
    sound(doc, out, `${id} before ${before}`);
    assert.deepEqual(feedOrder(out.nodes, out.edges), asked(['s', 'a', 'b', 'c', 'z'], id, before));
    for (const x of ['a', 'b', 'c']) assert.equal(laneOf(out.nodes.find((n) => n.id === x)!, lanes(out.nodes))?.id, 'L', `${x} left its lane`);
    assert.equal(out.nodes.find((n) => n.id === 'L'), lane, 'the lane itself does not move');
  }
});

test('a row dropped on a way out of a decision goes on that way; labels and loops stay with their cards', () => {
  const ask: AppNode = { id: 'ask', type: 'decision', position: { x: 330, y: 0 }, data: { label: 'Clicked?' } };
  const doc: Doc = {
    nodes: [card('s', 0, 0, 'start'), ask, card('yes', 660, -150), card('no', 660, 150, 'ad'), card('thanks', 990, -150), card('goal', 1320, -150, 'goal')],
    edges: [arrow('s', 'ask'), arrow('ask', 'yes', 'Yes'), arrow('ask', 'no', 'No'), arrow('yes', 'thanks', 'Sent'), arrow('thanks', 'goal'), arrow('no', 's', undefined, true)],
  };
  assert.deepEqual(feedOrder(doc.nodes, doc.edges), ['s', 'ask', 'yes', 'thanks', 'goal', 'no']);
  // "thanks" dropped just above the No way: the decision's No now leads to it, and it leads on to the old No step.
  const out = moved(moveStep(doc.nodes, doc.edges, 'thanks', 'no'));
  sound(doc, out, 'thanks before no');
  assert.deepEqual(feedOrder(out.nodes, out.edges), ['s', 'ask', 'yes', 'goal', 'thanks', 'no']);
  const edge = (s: string, t: string) => out.edges.find((e) => e.source === s && e.target === t);
  assert.equal(edge('ask', 'thanks')?.label, 'No', 'the answer stays on the arrow that keeps its source');
  assert.equal(edge('thanks', 'no')?.label, undefined);
  assert.equal(edge('yes', 'goal')?.label, 'Sent', 'the gap closes with the label of the arrow that led in');
  assert.equal(edge('no', 's')?.data?.dashed, true, 'the loop back stays where it was');
  // A decision, and a step that several arrows lead to and several leave, are not moved by a drag; nor is Yes put after No.
  assert.match(refusal(moveStep(doc.nodes, doc.edges, 'ask', null)), /forks/);
  const forked: Doc = { nodes: doc.nodes, edges: [...doc.edges, arrow('s', 'yes'), arrow('yes', 'goal')] };
  assert.match(refusal(moveStep(forked.nodes, forked.edges, 'yes', null)), /forks/);
  assert.match(refusal(moveStep(doc.nodes, doc.edges, 'no', 'yes')), /Yes reads before No/);
});

test('under a step that fans out, a row goes between it and all its branches', () => {
  const doc: Doc = {
    nodes: [card('s', 0, 200, 'start'), card('meta', 330, 0, 'ad'), card('ig', 330, 200, 'social'), card('page', 700, 100), card('form', 1040, 100, 'form')],
    edges: [arrow('s', 'meta'), arrow('s', 'ig'), arrow('meta', 'page'), arrow('ig', 'page'), arrow('page', 'form')],
  };
  const out = moved(moveStep(doc.nodes, doc.edges, 'form', 'meta'));
  sound(doc, out, 'form before meta');
  assert.deepEqual(feedOrder(out.nodes, out.edges), ['s', 'form', 'meta', 'ig', 'page']);
  assert.deepEqual(solidPairs(out.edges), ['form>ig', 'form>meta', 'ig>page', 'meta>page', 's>form']);
  // Dropped above the page the two channels lead to: both now lead to it.
  const two = moved(moveStep(out.nodes, out.edges, 'form', 'page'));
  assert.deepEqual(feedOrder(two.nodes, two.edges), ['s', 'meta', 'ig', 'form', 'page']);
  assert.deepEqual(solidPairs(two.edges), ['form>page', 'ig>form', 'meta>form', 's>ig', 's>meta']);
});

test('a page stays in its site: its pages trade places among themselves', () => {
  const page = (id: string, x: number, parent?: string) => card(id, x, 400, 'page', { page: { site: 'home', parent } });
  const doc: Doc = {
    nodes: [card('s', 0, 0, 'start'), card('home', 330, 0), card('goal', 660, 0, 'goal'), page('about', 0), page('pricing', 330), page('faq', 660), card('loose', 990, 400)],
    edges: [arrow('s', 'home'), arrow('home', 'goal')],
  };
  assert.deepEqual(feedOrder(doc.nodes, doc.edges), ['s', 'home', 'goal', 'about', 'pricing', 'faq', 'loose']);
  const out = moved(moveStep(doc.nodes, doc.edges, 'faq', 'about'));
  assert.equal(out.edges, doc.edges);
  assert.deepEqual(feedOrder(out.nodes, out.edges), ['s', 'home', 'goal', 'faq', 'about', 'pricing', 'loose']);
  assert.match(refusal(moveStep(doc.nodes, doc.edges, 'about', 'home')), /page of the site "home"/, 'not in front of the journey that leads to its site');
  assert.match(refusal(moveStep(doc.nodes, doc.edges, 'about', null)), /page of the site "home"/, 'not after a card that is no page of its site');
});

test('any drag on any starter map gives a sound map or a refusal in plain words', () => {
  let seed = 7;
  const rand = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 8) % n; }; // the low bits of this generator repeat
  for (const t of TEMPLATES) {
    let doc: Doc = t.build();
    let done = 0, landed = 0;
    const why: Record<string, number> = {};
    for (let i = 0; i < 400; i++) {
      const order = feedOrder(doc.nodes, doc.edges);
      const id = order[rand(order.length)];
      const before = [...order, null][rand(order.length + 1)];
      const r = moveStep(doc.nodes, doc.edges, id, before);
      if ('refused' in r) { assert.match(r.refused, /^["A-Z].*\.$/, `${t.id}: a refusal is a sentence`); why[r.refused.replace(/"[^"]*"/g, '"…"')] = (why[r.refused.replace(/"[^"]*"/g, '"…"')] ?? 0) + 1; continue; }
      sound(doc, r, `${t.id}, move ${i}: ${id} before ${before}`);
      const want = asked(order, id, before);
      if (want.join() === order.join()) { assert.equal(r.nodes, doc.nodes); continue; }
      const got = feedOrder(r.nodes, r.edges);
      done++;
      if (got.indexOf(id) === want.indexOf(id)) landed++;
      // The tracker is one chain: there every row lands exactly where it is dropped.
      if (t.id === 'delivery') assert.deepEqual(got, want, `${t.id}, move ${i}: ${id} before ${before}`);
      doc = r;
    }
    if (process.env.MOVE_STATS) console.log(`${t.id}: ${done} moves, ${landed} landed on the row they were dropped at`, why);
    assert.ok(done > 20, `${t.id}: only ${done} moves went through`);
  }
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

test('a lane title is never under a card: it slides along the top strip, then sits above the edge', async () => {
  const { laneTitleShift } = await import('./flow.ts');
  const lane = { x: 100, y: 100, w: 600, h: 300 };
  assert.deepEqual(laneTitleShift(lane, 'Follow up', []), { x: 0, y: 0 }, 'nothing in the way: its usual place');
  assert.deepEqual(laneTitleShift(lane, 'Follow up', [{ x: 400, y: 90, w: 264, h: 120 }]), { x: 0, y: 0 }, 'a card further right leaves it alone');
  const past = laneTitleShift(lane, 'Follow up', [{ x: 90, y: 90, w: 264, h: 120 }]);
  assert.deepEqual(past, { x: 90 + 264 + 8 - 116, y: 0 }, 'a card over it: right after that card, on the same strip');
  // Three cards inside the lane, along its top strip: the strip is taken, the band above the edge is free.
  const above = laneTitleShift(lane, 'Follow up', [{ x: 105, y: 106, w: 264, h: 120 }, { x: 375, y: 106, w: 264, h: 120 }, { x: 645, y: 106, w: 264, h: 120 }]);
  assert.ok(above.y < -20 && above.x === 0, `the strip is full: above the edge, at the left (${JSON.stringify(above)})`);
  const wall = [{ x: 0, y: 0, w: 900, h: 300 }];
  assert.deepEqual(laneTitleShift(lane, 'Follow up', wall), { x: 0, y: 0 }, 'nowhere free: it stays where people look for it');
  const two = laneTitleShift(lane, 'Launch\n8 weeks', [{ x: 90, y: 128, w: 264, h: 120 }]);
  assert.ok(two.x > 0, 'a two-line title is taller: a card just under the first line is in its way');
});

test('a card\'s hook is the next post that has a title: an untitled one in between does not hide it', async () => {
  const { cardHook } = await import('./model.ts');
  const d = { label: 'Instagram', kind: 'social' as const, color: 'pink' as const, posts: [
    { id: 'a', date: '2026-12-15', title: '' }, { id: 'b', date: '2026-12-17', title: 'The clause' }, { id: 'c', date: '2026-12-10', title: 'Old one' }] };
  assert.deepEqual(cardHook(d, '2026-12-14'), { what: 'Next post', text: 'The clause', day: 'Thu 17' });
});

test('a sticky note belongs to the card it overlaps most, else to the nearest within 40px; far away it belongs to none', () => {
  const card = (id: string, x: number): AppNode => ({ id, type: 'step', position: { x, y: 0 }, width: 264, height: 120, data: { label: id, kind: 'page', color: 'yellow' } });
  const note = (id: string, x: number, y: number): AppNode => ({ id, type: 'note', position: { x, y }, width: 180, height: 180, data: { text: id } });
  const nodes = [card('a', 0), card('b', 400), note('on-a', 200, -150), note('both', 230, 0), note('near-b', 400, 150), note('far', 1200, 600)];
  const on = notesOn(nodes);
  // "both" covers 34px of a and 10px of b: a wins. "near-b" sits 30px under b. "far" belongs to none.
  assert.deepEqual(Object.fromEntries(on), { a: ['on-a', 'both'], b: ['near-b'] });
});
