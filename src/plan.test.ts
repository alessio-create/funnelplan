import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEdge, sanitize, type AppNode, type Kind, type MapDoc, type StepData, type StepNode } from './model.ts';
import { decodeMap, encodeMap } from './share.ts';
import { forecast, isChannel, simulate } from './sim.ts';
import { count, gapLine, missingInputs, missingLine, money, pct, planLines, shortBy } from './planText.ts';
import { TEMPLATES } from './templates.ts';
import { strategyRequest } from './studio.ts';

const step = (id: string, data: object) => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind: 'ad', color: 'blue', ...data } });

test('the plan and a step\'s reach survive saving and sharing', async () => {
  const raw = {
    version: 1, name: 'm', edges: [],
    plan: { audience: 'Solo lawyers in Italy', niche: 'legal', days: 45, currency: '€', target: 50, strategy: 'Ads feed the page; posts warm it up.' },
    nodes: [step('meta', { reach: { budget: 400, cpm: 12.5 } }), step('ig', { kind: 'social', reach: { posts: 12, followers: 12000, views: 3000 } }), step('g', { reach: { budget: 300, cpc: 2.4 } })],
  };
  const doc = sanitize(raw);
  assert.deepEqual(doc.plan, raw.plan);
  assert.deepEqual(doc.nodes.map((n) => (n.type === 'step' ? n.data.reach : null)), [{ budget: 400, cpm: 12.5 }, { posts: 12, followers: 12000, views: 3000 }, { budget: 300, cpc: 2.4 }]);
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'saving it again changes nothing');
  assert.deepEqual(await decodeMap(await encodeMap(doc)), doc, 'a share link carries it');
});

test('sanitize keeps only valid plan and reach numbers', () => {
  const doc = sanitize({
    version: 1, name: 'm', edges: [],
    plan: { audience: 7, niche: 'crypto', days: 0, currency: 'USD', target: -3, strategy: '', evil: '<script>' },
    nodes: [
      step('a', { reach: { budget: -5, cpm: 0, cpc: '2', posts: 1.5, views: Infinity, followers: null, style: 'x' } }),
      step('b', { reach: { budget: 0, cpm: 0.5, posts: 3, extra: 1 } }),
      step('c', { reach: 'lots' }),
    ],
  });
  assert.equal(doc.plan, undefined, 'a plan with nothing valid is no plan');
  const [a, b, c] = doc.nodes.map((n) => (n.type === 'step' ? n.data : null));
  assert.equal('reach' in a!, false, 'a cost of zero would divide the budget by zero; negative, fractional and text values go too');
  assert.deepEqual(b!.reach, { budget: 0, cpm: 0.5, posts: 3 });
  assert.equal('reach' in c!, false);
  // The window: whole days, 1 to 365.
  const days = (d: unknown) => sanitize({ nodes: [], edges: [], plan: { days: d } }).plan?.days;
  assert.deepEqual([1, 30, 365, 366, 2.5, '30'].map(days), [1, 30, 365, undefined, undefined, undefined]);
  assert.deepEqual(sanitize({ nodes: [], edges: [], plan: { niche: 'saas', currency: '£', target: 0 } }).plan, { niche: 'saas', currency: '£', target: 0 });
});

const node = (id: string, kind: Kind, data: Partial<StepData> = {}): AppNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', ...data } });
const arrows = (...pairs: [string, string][]) => pairs.map(([source, target]) => makeEdge({ source, target }));

test('the channels of a plan: ads and posts anywhere, a list when it opens the journey or has reach', () => {
  const nodes = [
    node('s', 'start'), node('ad', 'ad'), node('posts', 'social'), node('blog', 'content'), node('list', 'email'), node('page', 'page'),
    node('follow', 'email'), node('retarget', 'ad'), node('nurture', 'email', { reach: { views: 500 } }), node('g', 'goal'),
  ];
  const edges = arrows(['s', 'ad'], ['s', 'list'], ['ad', 'page'], ['posts', 'page'], ['list', 'page'], ['page', 'follow'], ['page', 'retarget'], ['page', 'nurture'], ['follow', 'g']);
  const channels = nodes.filter((n) => isChannel(n, nodes, edges)).map((n) => n.id);
  assert.deepEqual(channels, ['ad', 'posts', 'blog', 'list', 'retarget', 'nurture'], 'the follow-up email after the page is part of the journey, not a channel; the same email with reach numbers is one');
});

test('numbers read the same everywhere', () => {
  // People are whole from 1 up; under 1 a forecast keeps one figure.
  assert.deepEqual([count(20283.98), count(391.48), count(41.8), count(3.72), count(1.4), count(0.72), count(0.04), count(0), count(100)], ['20,284', '391', '42', '4', '1', '0.7', '0.04', '0', '100']);
  // Target 40, forecast 5.5: shown as 6, so short by 34 (the three numbers add up); 39.6 shows as 40 and is on track.
  assert.deepEqual([shortBy(40, 5.5), shortBy(40, 39.6), shortBy(40, 0.4), shortBy(40, 52)], [34, 0, 39.6, 0]);
  // Under one person the forecast shows one figure: the shortfall is taken from that figure, so the line adds up.
  assert.deepEqual([count(0.96), shortBy(1, 0.96)], ['1', 0], 'shown as 1: on track, not short by 0.04');
  assert.deepEqual([count(0.44), shortBy(5, 0.44)], ['0.4', 4.6], '0.4 + 4.6 = 5');
  assert.deepEqual([money(31.757), money(400), money(1500, '$'), money(0.6, '£')], ['€31.76', '€400', '$1,500', '£0.60']);
  assert.deepEqual([pct(0.0193), pct(0.066), pct(0.5), pct(0.003)], ['1.93%', '6.6%', '50%', '0.3%']);
});

const PLAN: MapDoc = {
  version: 1, name: 'Law firm intake', goal: 'Booked first calls', topic: 'Employment law', plan: { audience: 'Owners of small companies', niche: 'legal', target: 80, strategy: 'Ads first.' },
  nodes: [
    node('s', 'start'), node('meta', 'ad', { label: 'Meta ads', reach: { budget: 400 } }), node('ig', 'social', { label: 'Instagram posts', reach: { posts: 12, followers: 12000 } }),
    node('tt', 'ad', { label: 'TikTok ads' }), node('page', 'page', { label: 'Landing page' }), node('form', 'form', { label: 'Intake form', rate: 0.4 }), node('g', 'goal'),
  ],
  edges: arrows(['s', 'meta'], ['s', 'ig'], ['meta', 'page'], ['ig', 'page'], ['tt', 'page'], ['page', 'form'], ['form', 'g']),
};

test('the plan in words, for Claude: every number with where it comes from', () => {
  const { lines, forecast } = planLines(PLAN);
  const text = lines.join('\n');
  assert.match(text, /^Project: Law firm intake\nGoal: Booked first calls\nTarget: 80 people reach the goal in 30 days\nTopic: Employment law\nAudience: Owners of small companies\nNiche: Legal\. Window: 30 days\./);
  // Meta in the legal niche: CPM has no legal figure (all industries), the click rate has one (1.77%).
  assert.match(text, /- Meta ads \(ad on Meta\): budget €400; cost per 1,000 views 19\.72 \(published: Superads 2026, all industries\); views 20,284; click rate 1\.77% \(published: LocaliQ 2026\); clicks 359; reach the goal /);
  assert.match(text, /- Instagram posts \(social on Instagram\): posts 12; followers 12,000; views per post 3,225 \(published: Socialinsider 2026, all industries\); views 38,700; click rate unknown \(no published figure, none typed: it adds no clicks to the forecast\); clicks 0; reach the goal 0\n/);
  assert.match(text, /- TikTok ads \(ad on TikTok\): budget not set; cost per 1,000 views 4\.8 \(published: Lebesgue 2026, e-commerce data, no sample size\); views 0;/);
  assert.match(text, /Totals: views 58,984; clicks 359; reach the goal [\d.]+; cost €400; cost per result €[\d.]+\nAgainst the target of 80: short by [\d.]+/);
  assert.match(text, /- Landing page \(page\): 6\.3% \(published: Unbounce 2024\); 0\.2 days \(example assumption\)\n- Intake form \(form\): 40% \(yours\); 0\.2 days \(example assumption\)/);
  assert.deepEqual(forecast.rows.map((r) => r.id), ['meta', 'ig']);
  // 359 clicks (Instagram has no click rate yet, so it adds none), 6.3% through the page, 40% through the form: 9.05, less the few still on their way when the window closes.
  assert.ok(forecast.total.reached > 8.5 && forecast.total.reached < 9.06, String(forecast.total.reached));
});

test('what would close the gap comes only from the plan\'s own numbers, or says what to type', () => {
  const row = { id: 'meta', label: 'Meta', views: 30000, clicks: 500, leads: 30, reached: 5, cost: 600, perResult: 120 as number | null };
  const of = (rows: (typeof row)[], target: number | null) => {
    const sum = (k: 'views' | 'clicks' | 'leads' | 'reached' | 'cost') => rows.reduce((a, r) => a + r[k], 0);
    return { rows, target, short: null, total: { views: sum('views'), clicks: sum('clicks'), leads: sum('leads'), reached: sum('reached'), cost: sum('cost'), perResult: null } };
  };
  // 35 short at €120 a result is €4,200; 5 of 500 clicks reach the goal, so 40 take 4,000 clicks.
  assert.equal(gapLine(of([row], 40)), 'To close the gap at today\'s rates: about €4,200 more budget (at €120 per result), or 4,000 clicks instead of 500 (1 click in 100 reaches the goal).');
  // An organic channel has no budget to scale: only the clicks. The paid cost per result counts the paid channels alone.
  const posts = { ...row, id: 'ig', cost: 0, perResult: null };
  assert.equal(gapLine(of([posts], 40)), 'To close the gap at today\'s rates: about 4,000 clicks instead of 500 (1 click in 100 reaches the goal).');
  assert.match(gapLine(of([row, posts], 40))!, /about €3,600 more budget \(at €120 per result\), or 4,000 clicks instead of 1,000 /);
  assert.equal(gapLine(of([row], null)), null, 'no target, no gap');
  assert.equal(gapLine(of([row], 5)), null, 'on track');
  assert.match(gapLine(of([{ ...row, views: 0, clicks: 0, reached: 0 }], 40))!, /^Nothing to scale yet: give a channel a budget/);
  assert.match(gapLine(of([{ ...row, clicks: 0, reached: 0 }], 40))!, /type a click rate/);
  assert.match(gapLine(of([{ ...row, reached: 0 }], 40))!, /^Nobody reaches the goal yet/);
});

test('the strategy request gives Claude the plan, the map and the current text, and forbids invented numbers', () => {
  const req = strategyRequest(PLAN);
  assert.match(req.system, /Never invent a price, a result, a rate or a benchmark, and never promise an outcome/);
  assert.match(req.system, /what each channel is for; why the budget is split this way; the content rhythm.*what to measure each week; the weakest assumption/);
  assert.ok(req.prompt.startsWith('Project: Law firm intake\n'));
  assert.match(req.prompt, /\n\nThe map:\n\{"name":"Law firm intake"/);
  assert.match(req.prompt, /\n\nCurrent strategy, to improve:\nAds first\.$/);
  assert.equal(req.schema, undefined);
});

test('a forecast of 0 names the inputs the channels lack (the example map, before any budget or post)', () => {
  const doc = TEMPLATES.find((t) => t.id === 'touch')!.build();
  const channels = doc.nodes.filter((n) => isChannel(n, doc.nodes, doc.edges)) as StepNode[];
  const win = { start: '2026-12-01', days: 30 };
  assert.equal(forecast(simulate(doc.nodes, doc.edges, { people: 0, days: 30, start: win.start }), doc.nodes).total.reached, 0, 'no budget, no posts: nobody comes in');
  assert.equal(missingLine(missingInputs(channels, 'all', win)),
    'no budget on Google Ads, Meta and Retargeting ads; no cost per 1,000 views on Retargeting ads; no posts on Google and LinkedIn; no click rate on Google, LinkedIn and Retargeting ads');
  // Posts dated before the window are on the calendar but not counted: the line says so rather than "no posts".
  const li = { ...channels.find((n) => n.id === 'li')!, data: { ...channels.find((n) => n.id === 'li')!.data, posts: [{ id: 'p1', date: '2026-11-20', title: 'Early' }] } } as StepNode;
  assert.deepEqual(missingInputs([li], 'all', win).map((x) => x.input), ['every post outside the window', 'no click rate']);
  // Everything typed: nothing is missing.
  const full = { ...li, data: { ...li.data, rate: 0.01, reach: { posts: 4, views: 500 } } } as StepNode;
  assert.deepEqual(missingInputs([full], 'all', win), []);
  assert.deepEqual(missingInputs([step('m', { platform: 'meta', reach: { budget: 300 } }) as StepNode], 'all', win), [], 'a budget on Meta has a published cost and click rate');
});
