import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { feedOrder } from './flow.ts';
import { toPrompt } from './prompt.ts';
import { withRootSections } from './model.ts';

test('the build prompt lists the pages in reading order, with their sections, and the journey as context', () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  const landing = doc.nodes.find((n) => n.type === 'step' && n.data.label === 'Landing page')!;
  if (landing.type === 'step') landing.data.site = withRootSections(undefined, 'Landing page', [{ title: 'Hero' }, { title: 'What you get' }, { title: 'FAQ' }]);
  const prompt = toPrompt(doc, feedOrder(doc.nodes, doc.edges))!;
  assert.ok(prompt.startsWith('Build the pages of "Pre-launch growth engine"'));
  assert.match(prompt, /### 1\. Landing page[\s\S]*- Hero\n- Features: What you get\n- FAQ/);
  assert.ok(prompt.indexOf('Landing page') < prompt.indexOf('Questionnaire page'), 'pages follow the order people reach them');
  assert.match(prompt, /## The rest of the journey[\s\S]*Decision "Qualified\?": .*\(if yes\)/);
});

test('the build prompt carries the whole website of a page: every page as a tree, sections with copy and buttons, standard pages last', () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  const landing = doc.nodes.find((n) => n.type === 'step' && n.data.label === 'Landing page')!;
  if (landing.type !== 'step') throw new Error('no landing page');
  landing.data.site = { pages: [
    { id: 'home', title: 'Landing page', parentId: null, goal: 'Get people on the waiting list', sections: [
      { id: 'a', type: 'hero', title: 'The promise', copy: 'Plan your launch in one sitting.', visual: 'Screenshot of the map', cta: { text: 'See pricing', to: 'pricing' } },
    ] },
    { id: 'pricing', title: 'Pricing', kind: 'pricing', parentId: 'home', sections: [{ id: 'b', type: 'pricing', title: 'Plans', cta: { text: 'Docs', to: 'https://example.com/docs' } }] },
    { id: 'faq', title: 'Pricing FAQ', parentId: 'pricing', sections: [{ id: 'c', type: 'faq', title: 'FAQ' }] },
    { id: 'priv', title: 'Privacy policy', parentId: null, utility: 'privacy', sections: [{ id: 'd', type: 'custom', title: 'Your rights' }] },
  ] };
  const prompt = toPrompt(doc, feedOrder(doc.nodes, doc.edges))!;
  assert.match(prompt, /What this page must get done: Get people on the waiting list/);
  assert.match(prompt, /- Hero: The promise\n {2}Copy: Plan your launch in one sitting\.\n {2}Visual: Screenshot of the map\n {2}Button: "See pricing" → the Pricing page/);
  assert.match(prompt, /Other pages of this website[^\n]*\n- Pricing \(pricing\)\n {2}- Pricing: Plans\n {4}Button: "Docs" → https:\/\/example\.com\/docs\n {2}- Pricing FAQ\n {4}- FAQ/);
  assert.match(prompt, /Standard pages of this website:\n- Privacy: Privacy policy\n {2}- Custom: Your rights/);
  assert.ok(prompt.indexOf('Standard pages') > prompt.indexOf('Pricing FAQ'), 'standard pages come after the tree');
});

test('the build prompt carries the plan\'s audience and strategy', () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  doc.topic = 'A launch for a design course';
  const order = feedOrder(doc.nodes, doc.edges);
  assert.match(toPrompt(doc, order)!, /\nTopic and audience: A launch for a design course\n/, 'no audience set: the topic line stands for both');
  doc.plan = { audience: 'Freelance designers', strategy: 'Ads feed the waiting list.\n- Posts warm it up.', target: 50 };
  const prompt = toPrompt(doc, order)!;
  assert.match(prompt, /\nTopic: A launch for a design course\nAudience: Freelance designers\n/);
  assert.match(prompt, /\n## The strategy behind it \(context only\)\nAds feed the waiting list\.\n- Posts warm it up\.\n\n## How to build it\n/);
  assert.ok(!/^Target|^Niche|cost per/im.test(prompt), 'the target and the costs stay out: the prompt is for building pages');
});

test('a map without pages gives no prompt', () => {
  const doc = TEMPLATES.find((t) => t.id === 'delivery')!.build();
  assert.equal(toPrompt(doc, feedOrder(doc.nodes, doc.edges)), null);
});
