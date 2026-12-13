import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { NOTE_COLORS, noteLook, sanitize, type NoteData } from './model.ts';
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
  const pages = n.data.site!.pages;
  assert.equal(pages.length, 1);
  assert.equal(pages[0].title, 'Landing');
  assert.equal(pages[0].parentId, null);
  assert.deepEqual(pages[0].sections.map((s) => [s.type, s.title]), [
    ['hero', 'Hero with the offer'], ['testimonials', 'Customer reviews'], ['pricing', 'Pricing plans'], ['faq', 'FAQ'],
    ['custom', 'Who it is for'], ['cta', 'Book a call'],
  ]);
  assert.equal(new Set(pages[0].sections.map((s) => s.id)).size, 6, 'every section gets its own id');
  assert.equal('sections' in n.data, false, 'the old field is gone');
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
