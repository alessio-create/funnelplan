import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEdge, type AppNode } from './model.ts';
import { biggestDrop, rateOf, simulate, visitsAt } from './sim.ts';
import { TEMPLATES } from './templates.ts';

const step = (id: string, kind: 'start' | 'page' | 'goal' | 'email', rate?: number): AppNode =>
  ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', ...(rate === undefined ? {} : { rate, days: 0 }) } });

test('a 50% step converts about half the people', () => {
  const nodes = [step('s', 'start', 1), step('p', 'page', 0.5), step('g', 'goal')];
  const edges = [makeEdge({ source: 's', target: 'p' }), makeEdge({ source: 'p', target: 'g' })];
  const r = simulate(nodes, edges, { people: 10000, days: 30 });
  assert.equal(r.entered, 10000);
  assert.ok(Math.abs(r.converted / r.entered - 0.5) < 0.03, `got ${r.converted / r.entered}`);
  assert.ok(r.visits.get('p')! > 9950, 'almost everyone reaches the page (the last few are still on their way when the window closes)');
});

test('a decision sends its Yes share down the Yes arrow', () => {
  const d: AppNode = { id: 'd', type: 'decision', position: { x: 0, y: 0 }, data: { label: 'ok?', rate: 0.8 } };
  const nodes = [step('s', 'start', 1), d, step('g', 'goal'), step('lost', 'email', 0)];
  const edges = [
    makeEdge({ source: 's', target: 'd' }),
    makeEdge({ source: 'd', target: 'g', label: 'Yes' }),
    makeEdge({ source: 'd', target: 'lost', label: 'No' }),
  ];
  const r = simulate(nodes, edges, { people: 10000, days: 30 });
  assert.ok(Math.abs(r.converted / 10000 - 0.8) < 0.03, `got ${r.converted / 10000}`);
});

test('loops end, the same seed gives the same result, and counts grow over time', () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  const a = simulate(doc.nodes, doc.edges, { people: 2000, days: 60 });
  const b = simulate(doc.nodes, doc.edges, { people: 2000, days: 60 });
  assert.equal(a.converted, b.converted);
  assert.ok(a.journeys.every((j) => j.hops.length <= 60));
  const early = visitsAt(a, 10);
  const late = visitsAt(a, 60);
  assert.ok(early.entered <= late.entered && early.converted <= late.converted);
  assert.equal(late.converted, a.converted);
});

test('the launch plan is a journey: three lanes, arrows, three notes at most, and its simulation reaches the goal', () => {
  const doc = TEMPLATES.find((t) => t.id === 'plan')!.build();
  assert.equal(doc.nodes.filter((n) => n.type === 'lane').length, 3);
  assert.ok(doc.nodes.filter((n) => n.type === 'note').length <= 3);
  // The numbers the Simulate view opens with: 10,000 people, 30 days.
  const r = simulate(doc.nodes, doc.edges, { people: 10000, days: 30 });
  assert.ok(r.converted > 0, 'nobody reached the goal');
  assert.ok(r.visits.get('won')! > 0 && r.leads > 0);
});

test('the biggest drop names the piece most people leave at', () => {
  const step = (id: string, kind: 'start' | 'page' | 'goal', rate?: number): AppNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', rate } });
  const nodes = [step('s', 'start', 1), step('leaky', 'page', 0.1), step('g', 'goal')];
  const edges = [makeEdge({ source: 's', target: 'leaky' }), makeEdge({ source: 'leaky', target: 'g' })];
  const drop = biggestDrop(simulate(nodes, edges, { people: 1000, days: 365 }));
  assert.equal(drop?.id, 'leaky');
  assert.ok(drop!.left > 800 && drop!.left <= drop!.reached, JSON.stringify(drop));
});

test('a step that happens by itself lets everyone through; a share you typed still wins; a person\'s action cannot be automatic', async () => {
  const { sanitize } = await import('./model.ts');
  const { toDoc, mapRequest } = await import('./studio.ts');
  const step = (id: string, kind: string, extra = {}) => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', ...extra } });
  const edge = (a: string, b: string) => ({ id: `${a}-${b}`, source: a, target: b, data: { dashed: false } });
  const build = (mail: object) => sanitize({ version: 1, name: 'm', nodes: [step('s', 'start'), step('form', 'form', { rate: 1 }), step('mail', 'email', mail), step('call', 'call', { rate: 1 }), step('won', 'goal')],
    edges: [edge('s', 'form'), edge('form', 'mail'), edge('mail', 'call'), edge('call', 'won')] });
  const run = (d: ReturnType<typeof build>) => simulate(d.nodes, d.edges, { people: 1000, days: 60 }).converted;
  const plain = build({}), auto = build({ auto: true }), mine = build({ auto: true, rate: 0.5 });
  assert.deepEqual(rateOf(auto.nodes[2] as never), { value: 1, from: 'automatic' });
  assert.ok(run(plain) < 400, 'an email people must click loses most of them');
  assert.equal(run(auto), run(build({ rate: 1 })), 'automatic is the same as everyone going on (the rest are still on their way when the window ends)');
  assert.ok(run(mine) > 400 && run(mine) < 600, 'the share typed by the person wins');
  assert.equal((sanitize({ version: 1, name: 'm', nodes: [step('f', 'form', { auto: true })], edges: [] }).nodes[0].data as { auto?: boolean }).auto, undefined);
  // Claude's map: "automatic" and "fires" land on the step; a form cannot be automatic.
  const d = toDoc({ name: 'm', description: '', nodes: [
    { id: 'f', label: 'Assessment', kind: 'form', description: '', platform: '', sections: [], automatic: true, fires: ['Lead scored', ' Saved in the CRM ', ''] },
    { id: 'm', label: 'Results email', kind: 'email', description: '', platform: '', sections: [], automatic: true, fires: [] },
  ], edges: [] }, []);
  assert.deepEqual(d.nodes.map((n) => [(n.data as { auto?: boolean }).auto, (n.data as { fires?: string[] }).fires]), [[undefined, ['Lead scored', 'Saved in the CRM']], [true, undefined]]);
  assert.match(mapRequest('a funnel', null).system, /Tracking, scoring, tagging or saving a contact is not a step people meet: never a node/);
});
