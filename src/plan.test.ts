import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitize } from './model.ts';
import { decodeMap, encodeMap } from './share.ts';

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
