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

test('the landing-page figure counts once, where people convert: not on a page that only leads to another page, not again on its form', () => {
  const at = (id: string, kind: string, extra = {}): AppNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', ...extra } } as AppNode);
  const ask: AppNode = { id: 'ask', type: 'decision', position: { x: 0, y: 0 }, data: { label: 'Sales?' } } as AppNode;
  // ad -> product page -> pricing page -> decision -> signup form -> goal (the shape Claude draws from a SaaS site)
  const nodes = [at('ad', 'ad', { platform: 'googleads', reach: { budget: 1500 } }), at('product', 'page'), at('pricing', 'page'), ask, at('signup', 'form'), at('call', 'booking'), at('won', 'goal')];
  const edges = [['ad', 'product'], ['product', 'pricing'], ['pricing', 'ask'], ['ask', 'signup'], ['ask', 'call'], ['signup', 'won'], ['call', 'won']]
    .map(([source, target], i) => makeEdge({ source, target, ...(i === 3 ? { label: 'No' } : i === 4 ? { label: 'Yes' } : {}) }));
  const map = { nodes, edges };
  const r = (id: string) => rateOf(nodes.find((n) => n.id === id) as never, 'all', map);
  assert.equal(r('product').from, 'example', 'a page that only leads to another page: the conversion figure does not measure that click');
  assert.equal(r('pricing').from, 'benchmark', 'the page before the forms carries the published landing-page conversion');
  assert.deepEqual([r('signup'), r('call')].map((x) => [x.value, x.from]), [[1, 'page'], [1, 'page']], 'its forms are counted on the page, not a second time');
  assert.equal(rateOf(nodes[1] as never).from, 'benchmark', 'without the map the old reading stays (a channel\'s own numbers need no map)');
  const typed = nodes.map((n) => (n.id === 'pricing' ? at('pricing', 'page', { rate: 0.2 }) : n));
  assert.equal(rateOf(typed.find((n) => n.id === 'signup') as never, 'all', { nodes: typed, edges }).from, 'page', 'a share typed on the page is its conversion too');
  const res = simulate(nodes, edges, { people: 0, days: 30 });
  const clicks = [...res.clicks.values()].reduce((a, b) => a + b, 0);
  const expected = clicks * 0.3 * r('pricing').value;
  assert.ok(res.leads > expected * 0.8 && res.leads < expected * 1.2, `leads follow clicks x 30% x the landing figure (${res.leads} vs ${expected.toFixed(1)})`);
});

test('a loop back is the way back for whoever does not go on: who goes on takes the plain arrows, who fails a form is no lead', () => {
  const at = (id: string, kind: string, extra = {}): AppNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', ...extra } } as AppNode);
  // ad -> pricing page (retarget loop back to the ad) -> form (try-again loop back to the page) -> goal
  const nodes = [at('ad', 'ad', { platform: 'googleads', reach: { budget: 1500 } }), at('pricing', 'page'), at('form', 'form', { rate: 0.5 }), at('won', 'goal')];
  const plain = [makeEdge({ source: 'ad', target: 'pricing' }), makeEdge({ source: 'pricing', target: 'form' }), makeEdge({ source: 'form', target: 'won' })];
  const loops = [...plain, { ...makeEdge({ source: 'pricing', target: 'ad', label: 'Retarget' }), data: { dashed: true } }, { ...makeEdge({ source: 'form', target: 'pricing', label: 'Try again' }), data: { dashed: true } }];
  const run = (edges: typeof plain) => simulate(nodes, edges, { people: 0, days: 30 });
  const without = run(plain), withLoops = run(loops);
  assert.ok(withLoops.leads >= without.leads, `a loop never takes people who went on away from the way on (${withLoops.leads} vs ${without.leads})`);
  const clicks = [...without.clicks.values()].reduce((a, b) => a + b, 0);
  const pageRate = rateOf(nodes[1] as never, 'all', { nodes, edges: plain }).value;
  assert.ok(Math.abs(without.leads - clicks * pageRate * 0.5) <= clicks * pageRate * 0.5 * 0.2 + 1, 'without loops: clicks x the page x the form');
  assert.ok(withLoops.visits.get('ad')! > without.visits.get('ad')!, 'who leaves the pricing page goes back along the retarget loop');
  const failedOnly = withLoops.journeys.filter((j) => j.hops.some((h) => h.from === 'form' && h.to === 'pricing') && !j.hops.some((h) => h.from === 'form' && h.to === 'won'));
  assert.ok(failedOnly.length > 0 && failedOnly.every((j) => j.lead === undefined), 'who only ever failed the form and looped back is no lead');
});
