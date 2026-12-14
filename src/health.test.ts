import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEdge, type AppNode } from './model.ts';
import { checkMap } from './health.ts';
import { TEMPLATES } from './templates.ts';

test('journey templates have no structural problems', () => {
  for (const { id, build } of TEMPLATES) {
    const doc = build();
    const h = checkMap(doc.nodes, doc.edges);
    const serious = h.issues.filter((i) => i.level !== 'low');
    assert.deepEqual(serious.map((i) => i.title), [], `${id} has: ${serious.map((i) => i.title).join(', ')}`);
    assert.ok((h.score ?? 0) >= 90, `${id} scored ${h.score}`);
    assert.equal(h.path, true, `${id}: no entry reaches a goal`);
  }
});

test('a board without arrows is not scored', () => {
  const doc = TEMPLATES.find((t) => t.id === 'plan')!.build();
  assert.equal(checkMap(doc.nodes, []).score, null);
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
  // Every step with its words, and every organic channel with a post inside the plan's window: its posts are its content.
  const WIN = { start: '2026-12-01', days: 30 }, TODAY = '2026-12-01';
  const post = (date: string) => ({ posts: [{ id: 'p', date, title: 'A post' }] });
  const written = (date: string) => checkMap(doc.nodes.map((n) => (n.type === 'step' ? { ...n, data: { ...n.data, body: 'Written.', ...post(date) } } : n)), doc.edges, WIN, TODAY);
  const full = written('2026-12-10');
  assert.equal(empty.content.written, 0);
  assert.equal(full.content.written, full.content.total);
  assert.equal(empty.score, full.score, 'writing content never changes the structure score');
  assert.equal(empty.path, true);
  // An organic channel is written by its posts, not by words typed on it: a post outside the window does not count, and no other step reads posts.
  const organic = doc.nodes.filter((n) => n.type === 'step' && (n.data.kind === 'social' || n.data.kind === 'content')).length;
  assert.ok(organic > 0);
  assert.equal(written('2027-03-01').content.written, full.content.total - organic);
  const postsOnly = checkMap(doc.nodes.map((n) => (n.type === 'step' ? { ...n, data: { ...n.data, ...post('2026-12-10') } } : n)), doc.edges, WIN, TODAY);
  assert.equal(postsOnly.content.written, organic, 'a channel with posts and no other words is written; an email with posts saved on it is not');
  assert.ok(!postsOnly.issues.find((i) => i.content)!.ids.some((id) => doc.nodes.some((n) => n.id === id && n.type === 'step' && n.data.kind === 'social')), 'and it is no longer listed as having no content');
  const board = TEMPLATES.find((t) => t.id === 'plan')!.build();
  assert.equal(checkMap(board.nodes, []).path, false);
});
