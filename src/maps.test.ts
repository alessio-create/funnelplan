import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { MAP_ID, NOTE_COLORS, newMapId, noteLook, sanitize, type NoteData } from './model.ts';
import { decodeMap, encodeMap } from './share.ts';

test('every template is a valid map that survives save and share', async () => {
  for (const t of TEMPLATES) {
    const doc = t.build();
    const ids = new Set(doc.nodes.map((n) => n.id));
    assert.equal(ids.size, doc.nodes.length, `${t.id}: duplicate node id`);
    assert.equal(new Set(doc.edges.map((e) => e.id)).size, doc.edges.length, `${t.id}: duplicate edge id`);
    for (const e of doc.edges) assert.ok(ids.has(e.source) && ids.has(e.target), `${t.id}: edge ${e.id} dangles`);
    const saved = JSON.parse(JSON.stringify(doc));
    assert.deepEqual(sanitize(saved), saved, `${t.id}: file round-trip changed the map`);
    assert.deepEqual(await decodeMap(await encodeMap(doc)), saved, `${t.id}: share round-trip changed the map`);
  }
});

test('sanitize drops unknown fields, bad colors and dangling edges', () => {
  const doc = sanitize({
    nodes: [
      { id: 'a', type: 'step', position: { x: 1, y: 2 }, data: { label: 'A', kind: 'evil', color: 'url(x)', style: 'x' }, style: { background: 'red' } },
      { id: 'b', type: 'script', position: { x: 0, y: 0 }, data: {} },
    ],
    edges: [{ id: 'x', source: 'a', target: 'b' }, { id: 'y', source: 'a', target: 'a', style: { stroke: 'red' } }],
  });
  assert.deepEqual(doc.nodes, [{ id: 'a', type: 'step', position: { x: 1, y: 2 }, data: { label: 'A', kind: 'page', color: 'yellow' } }]);
  assert.equal(doc.edges.length, 1);
  assert.equal(doc.edges[0].style, undefined);
  assert.throws(() => sanitize({ nodes: 'x' }));
});

test('a map saved with sections as words opens with them as the typed sections of the page', () => {
  const doc = sanitize({
    version: 1, name: 'm', edges: [],
    nodes: [{ id: 'p', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Landing', kind: 'page', color: 'yellow',
      sections: ['Hero with the offer', 42, '', 'Customer reviews', 'Pricing plans', 'FAQ', 'Who it is for', 'Book a call'] } }],
  });
  const n = doc.nodes[0];
  assert.ok(n.type === 'step');
  const sections = n.data.sections!;
  assert.equal(doc.nodes.length, 1);
  assert.deepEqual(sections.map((s) => [s.type, s.title]), [
    ['hero', 'Hero with the offer'], ['testimonials', 'Customer reviews'], ['pricing', 'Pricing plans'], ['faq', 'FAQ'],
    ['custom', 'Who it is for'], ['cta', 'Book a call'],
  ]);
  assert.equal(new Set(sections.map((s) => s.id)).size, 6, 'every section gets its own id');
  assert.equal(n.data.site, undefined, 'a page on its own carries no site');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'and it saves the same way again');
});

test('the brief, a page address and the instructions survive saving; unsafe addresses do not', () => {
  const doc = sanitize({
    version: 1, name: 'm', goal: 'Get 50 installs', topic: 'Journey maps for builders', edges: [],
    nodes: [
      { id: 'p', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Home', kind: 'page', color: 'yellow', url: 'https://sitemapstudio.xyz/', todo: ['Write the hero', 7, 'Add the demo'] } },
      { id: 'q', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Bad', kind: 'page', color: 'yellow', url: 'javascript:alert(1)' } },
    ],
  });
  assert.equal(doc.goal, 'Get 50 installs');
  assert.equal(doc.topic, 'Journey maps for builders');
  const [p, q] = doc.nodes;
  assert.ok(p.type === 'step' && p.data.url === 'https://sitemapstudio.xyz/');
  assert.deepEqual(p.type === 'step' ? p.data.todo : null, ['Write the hero', 'Add the demo']);
  assert.ok(q.type === 'step' && q.data.url === undefined);
});

test('sticky notes keep one of the eight colours and who wrote them; old notes read as amber, by you', () => {
  const doc = sanitize({
    version: 1, name: 'm', edges: [],
    nodes: [
      { id: 'a', type: 'note', position: { x: 0, y: 0 }, width: 180, height: 180, data: { text: 'Hi', color: 'sky', by: 'claude' } },
      { id: 'b', type: 'note', position: { x: 0, y: 0 }, width: 200, data: { text: 'Old' } },
      { id: 'c', type: 'note', position: { x: 0, y: 0 }, width: 200, data: { text: 'Bad', color: 'toString', by: 'mallory' } },
      { id: 'd', type: 'note', position: { x: 0, y: 0 }, width: 200, data: { text: 'Css', color: 'url(x)' } },
    ],
  });
  const data = doc.nodes.map((n) => n.data as NoteData);
  assert.deepEqual(data[0], { text: 'Hi', color: 'sky', by: 'claude' });
  assert.deepEqual(data[1], { text: 'Old' }, 'nothing added to an old note: it saves the same way again');
  assert.deepEqual(data[2], { text: 'Bad' });
  assert.deepEqual(data[3], { text: 'Css' });
  assert.deepEqual(noteLook(data[1]), { fill: '#fde68a', text: '#78350f', by: 'You' });
  assert.deepEqual(noteLook(data[0]), { fill: '#bae6fd', text: '#0c4a6e', by: 'Claude' });
  assert.equal(Object.keys(NOTE_COLORS).length, 8);
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc);
});

test('a map keeps its id through saving and a share link; an id that could name another file is dropped', async () => {
  const doc = sanitize({ version: 1, id: 'a1b2c3d4', name: 'm', nodes: [], edges: [] });
  assert.equal(doc.id, 'a1b2c3d4');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'a saved file opens with the same id');
  assert.equal((await decodeMap(await encodeMap(doc))).id, 'a1b2c3d4', 'a share link carries it');
  for (const bad of ['../map', '..\\map', 'a/b', 'abc', 'ABCDEF', 'a'.repeat(25), 'map.json', 'con:1', '', 42, null, { id: 'x' }]) {
    assert.equal(sanitize({ id: bad, nodes: [], edges: [] }).id, undefined, `${JSON.stringify(bad)} is not an id`);
  }
  assert.equal(sanitize({ nodes: [], edges: [] }).id, undefined, 'a map from before ids gets none here: the app gives it one when it opens');
  const made = new Set(Array.from({ length: 200 }, newMapId));
  assert.equal(made.size, 200);
  for (const id of made) assert.match(id, MAP_ID);
});

test('a change Claude draws keeps the id, goal, topic and plan of the open map', async () => {
  const { keepRest } = await import('./studio.ts');
  const open = { version: 1 as const, id: 'abcd1234', name: 'Old', goal: 'Sign-ups', topic: 'Launch', plan: { days: 30, target: 50 }, nodes: [], edges: [] };
  const drawn = { version: 1 as const, name: 'New', description: 'Redrawn', nodes: [], edges: [] };
  assert.deepEqual(keepRest(open, drawn), { ...open, name: 'New', description: 'Redrawn' });
  assert.equal(keepRest(null, drawn), drawn, 'a fresh drawing is returned as it is');
});

test('a goal saved red (the old colour of goals) opens green; other red cards stay red', () => {
  const raw = { version: 1, name: 'm', nodes: [
    { id: 'g', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Won', kind: 'goal', color: 'red' } },
    { id: 'c', type: 'step', position: { x: 300, y: 0 }, data: { label: 'Call', kind: 'call', color: 'red' } },
  ], edges: [] };
  const colors = sanitize(raw).nodes.map((n) => (n.data as { color: string }).color);
  assert.deepEqual(colors, ['green', 'red']);
});

test('saved runs survive saving: bad ones drop, a what-if or a drop on a step that is gone drops, the newest 12 stay', () => {
  const step = (id: string) => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind: 'page', color: 'yellow' } });
  const run = (i: number, more = {}) => ({ id: `r${i}`, at: 1000 + i, days: 30, entered: 100, leads: 10, converted: i, ...more });
  const raw = { version: 1, name: 'm', nodes: [step('a')], edges: [], runs: [
    ...Array.from({ length: 13 }, (_, i) => run(i)),
    run(20, { whatIf: { id: 'a', rate: 0.5 }, drop: 'a', people: 5000 }),
    run(21, { whatIf: { id: 'gone', rate: 0.5 }, drop: 'gone' }),
    { id: 'bad', at: 1, days: 0, entered: 1, leads: 0, converted: 0 },
    'junk',
  ] };
  const runs = sanitize(raw).runs!;
  assert.equal(runs.length, 12);
  assert.deepEqual(runs.at(-2), run(20, { whatIf: { id: 'a', rate: 0.5 }, drop: 'a', people: 5000 }));
  assert.deepEqual(runs.at(-1), run(21));
  assert.equal(sanitize({ version: 1, name: 'm', nodes: [], edges: [] }).runs, undefined);
});
