import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { sanitize } from './model.ts';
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

test('page sections survive saving, and junk in them is dropped', () => {
  const doc = sanitize({
    version: 1, name: 'm', edges: [],
    nodes: [{ id: 'p', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Landing', kind: 'page', color: 'yellow', sections: ['Hero', 42, '', 'FAQ'] } }],
  });
  const n = doc.nodes[0];
  assert.equal(n.type, 'step');
  assert.deepEqual(n.type === 'step' ? n.data.sections : null, ['Hero', 'FAQ']);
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
