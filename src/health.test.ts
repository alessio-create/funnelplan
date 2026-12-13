import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEdge, type AppNode } from './model.ts';
import { checkMap } from './health.ts';
import { TEMPLATES } from './templates.ts';

test('journey templates have no structural problems', () => {
  for (const id of ['system', 'flow', 'touch', 'delivery']) {
    const doc = TEMPLATES.find((t) => t.id === id)!.build();
    const h = checkMap(doc.nodes, doc.edges);
    const serious = h.issues.filter((i) => i.level !== 'low');
    assert.deepEqual(serious.map((i) => i.title), [], `${id} has: ${serious.map((i) => i.title).join(', ')}`);
    assert.ok((h.score ?? 0) >= 90, `${id} scored ${h.score}`);
  }
});

test('a board without arrows is not scored', () => {
  const doc = TEMPLATES.find((t) => t.id === 'plan')!.build();
  assert.equal(checkMap(doc.nodes, doc.edges).score, null);
});

test('a broken map names every problem and the pieces involved', () => {
  const step = (id: string, kind: 'start' | 'page' | 'goal'): AppNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue' } });
  const d: AppNode = { id: 'd', type: 'decision', position: { x: 0, y: 0 }, data: { label: 'ok?' } };
  const nodes = [step('s', 'start'), step('p', 'page'), step('lonely', 'page'), d, step('a', 'page'), step('b', 'page'), step('end', 'page')];
  const edges = [
    makeEdge({ source: 's', target: 'p' }), makeEdge({ source: 'p', target: 'd' }),
    makeEdge({ source: 'd', target: 'end', label: 'Yes' }),
    makeEdge({ source: 'a', target: 'b' }), makeEdge({ source: 'b', target: 'a' }),
  ];
  const h = checkMap(nodes, edges);
  const find = (t: string) => h.issues.find((i) => i.title.includes(t));
  assert.ok(find('No goal'));
  assert.deepEqual(find('not connected')?.ids, ['lonely']);
  assert.deepEqual(find('nowhere')?.ids, ['end']);
  assert.deepEqual(find('Yes or a No')?.ids, ['d']);
  assert.deepEqual(find("can't be reached")?.ids, ['a', 'b']);
  assert.ok((h.score ?? 100) < 60);
});

test('content is counted apart from structure, and a goal must be reachable to simulate', () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  const empty = checkMap(doc.nodes.map((n) => (n.type === 'step' ? { ...n, data: { ...n.data, body: undefined } } : n)), doc.edges);
  const full = checkMap(doc.nodes.map((n) => (n.type === 'step' ? { ...n, data: { ...n.data, body: 'Written.' } } : n)), doc.edges);
  assert.equal(empty.content.written, 0);
  assert.equal(full.content.written, full.content.total);
  assert.equal(empty.score, full.score, 'writing content never changes the structure score');
  assert.equal(empty.path, true);
  const board = TEMPLATES.find((t) => t.id === 'plan')!.build();
  assert.equal(checkMap(board.nodes, board.edges).path, false);
});
