import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { feedOrder } from './flow.ts';
import { toPrompt } from './prompt.ts';
import { makeEdge, toSections, type AppNode, type StepNode } from './model.ts';

const flow = () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  return { doc, landing: doc.nodes.find((n): n is StepNode => n.type === 'step' && n.data.label === 'Landing page')! };
};

test('the build prompt lists the pages in reading order, with their sections, and the journey as context', () => {
  const { doc, landing } = flow();
  landing.data.sections = toSections([{ title: 'Hero' }, { title: 'What you get' }, { title: 'FAQ' }]);
  const prompt = toPrompt(doc, feedOrder(doc.nodes, doc.edges))!;
  assert.ok(prompt.startsWith('Build the pages of "Pre-launch growth engine"'));
  assert.match(prompt, /### 1\. Landing page[\s\S]*- Hero\n- Features: What you get\n- FAQ/);
  assert.ok(prompt.indexOf('Landing page') < prompt.indexOf('Questionnaire page'), 'pages follow the order people reach them');
  assert.doesNotMatch(prompt, /Standard pages/, 'a page on its own lists no standard pages');
  assert.match(prompt, /## The rest of the journey[\s\S]*Decision "Qualified\?": .*\(if yes\)/);
});

test('the build prompt reads a site from its cards: the tree on the home, every page its own entry, buttons by page name, what fires, standard pages', () => {
  const { doc, landing } = flow();
  const page = (id: string, label: string, data: Partial<StepNode['data']>): AppNode => ({ id, type: 'step', position: { x: landing.position.x, y: landing.position.y + 400 }, data: { label, kind: 'page', color: 'yellow', ...data } });
  Object.assign(landing.data, {
    sections: [{ id: 'a', type: 'hero', title: 'The promise', copy: 'Plan your launch in one sitting.', visual: 'Screenshot of the map', cta: { text: 'See pricing', to: 'pricing' } },
      { id: 'z', type: 'footer', title: 'Footer', cta: { text: 'Privacy', to: 'priv' } }],
    site: { standard: [{ id: 'priv', utility: 'privacy', title: 'Privacy policy', sections: [{ id: 'd', type: 'custom', title: 'Your rights' }] }] },
  });
  doc.nodes.push(
    page('pricing', 'Pricing', { page: { site: landing.id, kind: 'pricing' }, sections: [{ id: 'b', type: 'pricing', title: 'Plans', cta: { text: 'Docs', to: 'https://example.com/docs' } }] }),
    page('faq', 'Pricing FAQ', { page: { site: landing.id, parent: 'pricing' }, sections: [{ id: 'c', type: 'faq', title: 'FAQ' }] }),
    page('ty', 'Thank-you page', { page: { site: landing.id, kind: 'thank-you' }, fires: ['Meta Pixel: Lead', 'CRM: save the contact'], sections: [{ id: 'e', type: 'hero', title: 'Thank you', cta: { text: 'Back', to: landing.id } }] }),
  );
  doc.edges.push(makeEdge({ source: landing.id, target: 'ty' }));
  const prompt = toPrompt(doc, feedOrder(doc.nodes, doc.edges))!;
  assert.match(prompt, /- Hero: The promise\n {2}Copy: Plan your launch in one sitting\.\n {2}Visual: Screenshot of the map\n {2}Button: "See pricing" → the Pricing page/);
  assert.match(prompt, /Button: "Privacy" → the Privacy policy page/);
  assert.match(prompt, /Pages of this website[^\n]*\n- Pricing \(pricing\)\n {2}- Pricing FAQ\n- Thank-you page \(thank-you\)/);
  // A site of two pages or more lists its four standard pages: the edited one as it is, the others from their outline.
  assert.match(prompt, /Standard pages of this website:\n- 404: Page not found\n {2}- Hero: This page does not exist\n {4}Copy: The link may be old or mistyped\.\n {4}Button: "Back to the home page" → the Landing page page\n- Privacy: Privacy policy\n {2}- Custom: Your rights\n- Cookies: Cookie policy\n/);
  assert.match(prompt, /\n- Terms: Terms of use\n {2}- Custom: Who runs this site/);
  assert.match(prompt, /### \d+\. Pricing\nA page of the website "Landing page"\.\nSections, top to bottom:\n- Pricing: Plans\n {2}Button: "Docs" → https:\/\/example\.com\/docs/);
  assert.match(prompt, /### \d+\. Pricing FAQ\nA page of the website "Landing page", under "Pricing"\./);
  assert.match(prompt, /### \d+\. Thank-you page\nA page of the website "Landing page"\.\nVisitors arrive from: Landing page\n[\s\S]*Button: "Back" → the Landing page page\n[\s\S]*When someone gets here, this is tracked or triggered:\n- Meta Pixel: Lead\n- CRM: save the contact/);
  assert.ok(prompt.indexOf('Standard pages') > prompt.indexOf('- Thank-you page (thank-you)'), 'standard pages come after the tree');
  assert.equal(prompt.includes('## The rest of the journey') && prompt.slice(prompt.indexOf('## The rest of the journey')).includes('Pricing FAQ'), false, 'a page of a site is a page to build, not context');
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
