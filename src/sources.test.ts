import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEdge, type AppNode, type Kind, type Reach, type StepData, type StepNode } from './model.ts';
import { forecast, noClicks, rateOf, reachOf, simulate } from './sim.ts';

const step = (id: string, kind: Kind, data: Partial<StepData> = {}): StepNode =>
  ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', days: 0, ...data } });
const chain = (...ids: string[]) => ids.slice(1).map((t, i) => makeEdge({ source: ids[i], target: t }));
const near = (got: number, want: number, within = 0.01) => assert.ok(Math.abs(got - want) <= Math.abs(want) * within, `got ${got}, want ${want}`);
const meta = (reach: Reach, data: Partial<StepData> = {}) => step('meta', 'ad', { platform: 'meta', reach, ...data });

test('a rate comes from the person, else a published benchmark, else the example', () => {
  assert.deepEqual(rateOf(step('p', 'page', { rate: 0.4 })), { value: 0.4, from: 'yours' });
  const page = rateOf(step('p', 'page'), 'legal');
  assert.deepEqual([page.value, page.from, page.bench?.source.short], [6.3 / 100, 'benchmark', 'Unbounce 2024']);
  assert.equal(rateOf(step('e', 'email'), 'saas').value, 1.15 / 100);
  assert.equal(rateOf(step('a', 'ad', { label: 'Meta ads' })).value, 1.93 / 100, 'the platform is read from the words');
  assert.deepEqual(rateOf(step('a', 'ad')), { value: 0.02, from: 'example' }, 'an ad on no known platform has no published click rate');
  assert.deepEqual(rateOf(step('f', 'form')), { value: 0.5, from: 'example' });
  assert.deepEqual(rateOf({ id: 'd', type: 'decision', position: { x: 0, y: 0 }, data: { label: '?' } }), { value: 0.5, from: 'example' });
});

test('views come from the budget and the posts', () => {
  // Paid: budget / CPM x 1,000, then the click rate. 400 / 19.72 x 1,000 = 20,283.98 views; x 1.93% = 391.48 clicks.
  const paid = reachOf(meta({ budget: 400 }));
  near(paid.views, 20283.98, 1e-6);
  near(paid.clicks, 391.48, 1e-4);
  assert.deepEqual([paid.cost?.value, paid.cost?.from, paid.cost?.bench?.source.short, paid.byClick], [19.72, 'benchmark', 'Superads 2026', false]);
  near(reachOf(meta({ budget: 400, cpm: 10 })).views, 40000, 1e-9);
  assert.equal(reachOf(meta({ budget: 400, cpm: 10 })).cost?.from, 'yours');
  // Bought by the click (search): clicks = budget / CPC, views = clicks / rate. 300 / 5.42 = 55.35 clicks; / 6.64% = 833.6 views.
  const search = reachOf(step('g', 'ad', { platform: 'googleads', reach: { budget: 300 } }));
  assert.equal(search.byClick, true);
  near(search.clicks, 300 / 5.42, 1e-9);
  near(search.views, 300 / 5.42 / 0.0664, 1e-9);
  // Organic: posts x views per post, by follower bracket. 12 x 3,225 = 38,700.
  const posts = reachOf(step('ig', 'social', { platform: 'instagram', reach: { posts: 12, followers: 12000 } }));
  assert.deepEqual([posts.views, posts.perPost?.value, posts.perPost?.from], [38700, 3225, 'benchmark']);
  // No click rate is published for organic posts: a gap, not a guess. No clicks until one is typed.
  assert.deepEqual([posts.clicks, posts.rateGap], [0, true]);
  near(reachOf(step('ig', 'social', { platform: 'instagram', rate: 0.01, reach: { posts: 12, followers: 12000 } })).clicks, 387, 1e-9);
  assert.equal(reachOf(step('ig', 'social', { platform: 'instagram', reach: { posts: 12, followers: 12000, views: 500 } })).views, 6000, 'your own views per post win');
  assert.equal(reachOf(step('ig', 'social', { platform: 'instagram', reach: { posts: 12, followers: 300 } })).views, 0, 'under 1,000 followers nothing is published: no views until you type yours');
  // With no posts, `views` alone: people reached once. Paid and organic add up.
  assert.equal(reachOf(step('list', 'email', { reach: { views: 2000 } })).views, 2000);
  near(reachOf(meta({ budget: 400, cpm: 10, posts: 2, views: 500 })).views, 41000, 1e-9);
  // A gap stays a gap: money on a channel with no published cost buys no views until a cost is typed.
  const youtube = reachOf(step('yt', 'ad', { platform: 'youtube', reach: { budget: 500 } }));
  assert.deepEqual([youtube.views, youtube.cost, youtube.spend], [0, undefined, 500]);
});

test('with a source on the map, people enter there: only the clickers, each journey standing for `scale` people', () => {
  const nodes: AppNode[] = [step('s', 'start', { rate: 1 }), meta({ budget: 400 }), step('p', 'page', { rate: 0.5 }), step('g', 'goal')];
  const edges = chain('s', 'meta', 'p', 'g');
  const r = simulate(nodes, edges, { people: 10, days: 30 });
  near(r.seen.get('meta')!, 20283.98, 1e-6);
  near(r.clicks.get('meta')!, 391.48, 1e-4);
  assert.equal(r.journeys.length, 20000);
  assert.ok(r.journeys.every((j) => j.start === 'meta'), 'nobody starts at the start');
  near(r.scale, 391.48 / 20000, 1e-4);
  assert.equal(r.entered, 391);
  assert.equal(r.visits.get('s'), undefined);
  assert.equal(r.visits.get('p'), 391, 'every clicker is past the ad: its click rate is not rolled a second time');
  near(r.converted, 391.48 * 0.5, 0.01);
  // A source that needs no arrow from the start, and a step that cannot be one (a page) even with numbers on it.
  const loose = simulate([meta({ budget: 400 }), step('p', 'page', { rate: 1, reach: { views: 9999 } }), step('g', 'goal')], chain('meta', 'p', 'g'), { people: 10, days: 30 });
  assert.deepEqual([...loose.seen.keys()], ['meta']);
  // No source: the People number works as before.
  const plain = simulate([step('s', 'start', { rate: 1 }), meta({}), step('g', 'goal')], chain('s', 'meta', 'g'), { people: 500, days: 30 });
  assert.deepEqual([plain.entered, plain.scale, plain.seen.size], [500, 1, 0]);
});

test('a big campaign is capped at 20,000 journeys, with one scale on every count', () => {
  const nodes: AppNode[] = [meta({ budget: 4_000_000 }), step('p', 'page', { rate: 1 }), step('g', 'goal')];
  const r = simulate(nodes, chain('meta', 'p', 'g'), { people: 10, days: 30 });
  assert.equal(r.journeys.length, 20000);
  near(r.scale, 3914807.3 / 20000, 1e-4);
  near(r.entered, 3914807, 1e-4);
  // Everyone but the few who clicked in the window's last minutes, still on their way when it closes.
  near(r.visits.get('p')!, r.entered, 0.003);
  near(r.converted, r.entered, 0.003);
  assert.equal(r.visits.get('p')! % 1, 0, 'counts are whole people');
});

test('the forecast: a row per channel, totals, and the target', () => {
  const nodes: AppNode[] = [
    meta({ budget: 400 }), step('ig', 'social', { platform: 'instagram', rate: 0.03, reach: { posts: 12, followers: 12000 } }),
    step('yt', 'ad', { platform: 'youtube', reach: { budget: 100 } }), step('p', 'page', { rate: 0.1 }), step('g', 'goal'),
  ];
  const edges = [...chain('meta', 'p', 'g'), ...chain('ig', 'p'), ...chain('yt', 'p')];
  const f = forecast(simulate(nodes, edges, { people: 10, days: 30 }), nodes, { target: 500 });
  const [m, ig, yt] = f.rows;
  assert.deepEqual(f.rows.map((r) => r.id), ['meta', 'ig', 'yt']);
  near(m.views, 20283.98, 1e-6);
  near(m.clicks, 391.48, 1e-4);
  near(m.reached, 39.148, 0.01); // a tenth of its clickers: the share is dealt evenly, so the forecast follows the arithmetic
  near(m.perResult!, 400 / m.reached, 1e-9);
  assert.deepEqual([ig.views, ig.cost, ig.perResult], [38700, 0, null]);
  near(ig.clicks, 1161, 1e-9);
  near(ig.reached, 116.1, 0.01);
  assert.deepEqual([yt.views, yt.clicks, yt.reached, yt.cost, yt.perResult], [0, 0, 0, 100, null], 'money with no published cost: it costs, it brings nobody yet');
  near(f.total.views, 58983.98, 1e-6);
  assert.equal(f.total.cost, 500);
  near(f.total.reached, m.reached + ig.reached, 1e-9);
  near(f.total.perResult!, 500 / f.total.reached, 1e-9);
  near(f.short!, 500 - f.total.reached, 1e-9);
  assert.equal(forecast(simulate(nodes, edges, { people: 10, days: 30 }), nodes, { target: 100 }).short, 0, 'on track');
  assert.equal(forecast(simulate(nodes, edges, { people: 10, days: 30 }), nodes).short, null, 'no target set');
});

test('the same plan gives the same forecast, it follows the arithmetic, and a bigger budget never gives a smaller one', () => {
  const build = (budget: number): [AppNode[], ReturnType<typeof chain>] =>
    [[meta({ budget }), step('p', 'page', { rate: 0.07 }), step('f', 'form', { rate: 0.4 }), step('g', 'goal')], chain('meta', 'p', 'f', 'g')];
  const reached = (budget: number) => { const [n, e] = build(budget); return forecast(simulate(n, e, { people: 10, days: 30 }), n).total.reached; };
  assert.equal(reached(400), reached(400));
  near(reached(800), reached(400) * 2, 1e-9); // the same 20,000 journeys, each standing for twice the people
  let last = 0;
  for (const budget of [100, 150, 400, 410, 900, 5000]) { const now = reached(budget); assert.ok(now > last, `${budget}: ${now} after ${last}`); last = now; }
  near(reached(400), 391.48 * 0.07 * 0.4, 0.01); // 10.96 people: clicks x 7% x 40%
});

test('three emails at 2% each send about 5.9% on, not 0.0008%', () => {
  const emails = ['e1', 'e2', 'e3'].map((id) => step(id, 'email', { rate: 0.02 }));
  const nodes: AppNode[] = [step('s', 'start', { rate: 1 }), ...emails, step('p', 'page', { rate: 1 }), step('g', 'goal')];
  const edges = chain('s', 'e1', 'e2', 'e3', 'p', 'g');
  const r = simulate(nodes, edges, { people: 100000, days: 365 });
  near(r.converted / r.entered, 1 - 0.98 ** 3, 0.05); // 5.88%
  near(r.visits.get('e2')! / r.entered, 0.98, 0.01); // the people who did not click the first one receive the second
  near(r.visits.get('e3')! / r.entered, 0.98 ** 2, 0.01);
  // An email with its own arrow out: its clickers take it, the rest receive the next email.
  const own = simulate(nodes, [...edges, makeEdge({ source: 'e1', target: 'g' })], { people: 100000, days: 365 });
  near(own.converted / own.entered, 1 - 0.98 ** 3, 0.05);
  // The same sequence sent to a list of 10,000: 588 of them click one of the three emails.
  const list = [emails[0], emails[1], emails[2]].map((e, i) => (i ? e : step('e1', 'email', { rate: 0.02, reach: { views: 10000 } })));
  const sent = simulate([list[0], list[1], list[2], nodes[4], nodes[5]], chain('e1', 'e2', 'e3', 'p', 'g'), { people: 10, days: 365 });
  near(sent.clicks.get('e1')!, 10000 * (1 - 0.98 ** 3), 1e-9);
  near(sent.converted, 588, 0.01);
  near(sent.visits.get('e3')! / sent.entered, (0.98 ** 2 * 0.02) / (1 - 0.98 ** 3), 0.05); // of the clickers, the share that clicked the third email
});

test('organic posts with views but no click rate bring nobody in, and are named for it', () => {
  // LinkedIn posts: 4 posts x 600 views, no click rate typed and none published for organic posts.
  const li = (data: Partial<StepData> = {}) => step('li', 'social', { platform: 'linkedin', reach: { posts: 4, views: 600 }, ...data });
  const run = (n: StepNode) => simulate([n, step('p', 'page', { rate: 1 }), step('g', 'goal')], chain('li', 'p', 'g'), { people: 10, days: 30 });
  const off = run(li());
  assert.equal(off.seen.get('li'), 2400, 'its views count');
  assert.equal(off.clicks.get('li'), 0, 'they turn into no clicks');
  assert.equal(off.converted, 0);
  assert.deepEqual(noClicks(off), ['li'], 'Simulate names it');
  const on = run(li({ rate: 0.01 }));
  near(on.clicks.get('li')!, 24);
  assert.deepEqual(noClicks(on), [], 'with a click rate typed it sends people on');
});
