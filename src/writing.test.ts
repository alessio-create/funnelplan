import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { parseDraft, splitVariants, writeRequest, writeStep } from './studio.ts';
import { isWritten, rootSections, sanitize, takesContent, wordsOf, type StepData } from './model.ts';
import { emailChain, feedOrder } from './flow.ts';
import { checkMap } from './health.ts';
import { toPrompt } from './prompt.ts';

const doc = () => TEMPLATES.find((t) => t.id === 'flow')!.build();
const stepId = (label: string) => doc().nodes.find((n) => n.type === 'step' && n.data.label === label)!.id;
const withFetch = async (fake: typeof fetch, run: () => Promise<unknown>) => {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await run(); } finally { globalThis.fetch = real; }
};

test('a failed write says what failed, not "Claude is not connected"', async () => {
  const id = stepId('Landing page');
  const errorOf = (fake: typeof fetch) => withFetch(fake, () => writeStep(doc(), id, '', new AbortController().signal, () => {})).then(() => '', (e: Error) => e.message);
  const net = await errorOf(async () => { throw new TypeError('Failed to fetch'); });
  assert.match(net, /Failed to fetch/);
  assert.doesNotMatch(net, /not connected/);
  const http = await errorOf(async () => new Response('Forbidden', { status: 403 }));
  assert.match(http, /403/);
  assert.match(http, /Forbidden/);
});

test('fields, headlines and subheads survive sanitize; junk keys and empty values go', () => {
  const d = doc();
  const raw = JSON.parse(JSON.stringify(d));
  const email = raw.nodes.find((n: { id: string }) => n.id === 'pls');
  email.data.fields = { subject: 'You are on the list', preview: '', 'Bad Key': 'x', style: { color: 'red' } };
  const lp = raw.nodes.find((n: { id: string }) => n.id === 'lp1');
  lp.data.site = { pages: [{ id: 'home', title: 'Landing page', parentId: null, sections: [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map', subhead: 'Four weeks early', copy: 'Join.' }] }] };
  const clean = sanitize(raw);
  const get = (id: string) => clean.nodes.find((n) => n.id === id)!.data as StepData;
  assert.deepEqual(get('pls').fields, { subject: 'You are on the list' });
  assert.deepEqual(rootSections(get('lp1'))[0], { id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map', subhead: 'Four weeks early', copy: 'Join.' });
});

test('written means any words: body, a field, or a page section; lists and systems are not asked for content', () => {
  const base: StepData = { label: 'x', kind: 'email', color: 'blue' };
  assert.equal(isWritten(base), false);
  assert.equal(isWritten({ ...base, fields: { subject: 'Hi' } }), true);
  const page: StepData = { label: 'p', kind: 'page', color: 'yellow', site: { pages: [{ id: 'h', title: 'p', parentId: null, sections: [{ id: 'a', type: 'hero', title: 'Hero' }] }] } };
  assert.equal(isWritten(page), false, 'a section title alone is not content');
  assert.equal(isWritten({ ...page, site: { pages: [{ ...page.site!.pages[0], sections: [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Big promise' }] }] } }), true);
  assert.equal(wordsOf({ ...base, fields: { subject: 'Two words' }, body: 'and three more' }), 5);
  assert.equal(takesContent('data'), false);
  assert.equal(takesContent('system'), false);
  const d = doc();
  const h = checkMap(d.nodes, d.edges);
  assert.equal(h.content.total, d.nodes.filter((n) => n.type === 'step' && takesContent(n.data.kind)).length);
  assert.ok(!d.nodes.some((n) => n.type === 'step' && n.data.kind === 'data' && h.issues.some((i) => i.content && i.ids.includes(n.id))), 'the list is never "to write"');
});

test('Copy as prompt reads the fields and the section headlines', () => {
  const d = doc();
  const set = (id: string, patch: Partial<StepData>) => { const n = d.nodes.find((x) => x.id === id)!; n.data = { ...n.data, ...patch } as never; };
  set('meta', { fields: { headline: 'Map it first', button: 'Sign up' } });
  set('lp1', { site: { pages: [{ id: 'home', title: 'Landing page', parentId: null, sections: [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map', subhead: 'Four weeks early', copy: 'Join.' }] }] } });
  const p = toPrompt(d, feedOrder(d.nodes, d.edges))!;
  assert.match(p, /- Hero\n {2}Headline: Launch with a map\n {2}Subhead: Four weeks early\n {2}Copy: Join\./);
  assert.match(p, /- Meta ads \(ad[^\n]*Headline "Map it first", Button "Sign up"/);
  assert.doesNotMatch(p, /### 1\. Landing page[^#]*Copy: write it to fit/, 'a page with section copy is not "to write"');
});

test('the email sequence follows plain email-to-email arrows both ways', () => {
  const d = doc();
  assert.deepEqual(emailChain(d.nodes, d.edges, 'pls'), ['hr', 'pls']);
  assert.deepEqual(emailChain(d.nodes, d.edges, 'hr'), ['hr', 'pls']);
  assert.deepEqual(emailChain(d.nodes, d.edges, 'meta'), ['meta']);
});

test('Claude writes with the neighbours in view: before and after, the sequence, the page an ad leads to', () => {
  const d = doc();
  const set = (id: string, patch: Partial<StepData>) => { const n = d.nodes.find((x) => x.id === id)!; n.data = { ...n.data, ...patch } as never; };
  set('hr', { fields: { subject: 'Want early access?' }, body: 'Reply yes and you are in.' });
  set('lp1', { site: { pages: [{ id: 'home', title: 'Landing page', parentId: null, sections: [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map' }] }] } });
  const email = writeRequest(d, 'pls', '').prompt;
  assert.match(email, /Just before it, people see:\n- "Hand-raised email campaign" \(email\)[\s\S]*Subject: Want early access\?/);
  assert.match(email, /email 2 of 2 in a sequence[\s\S]*1\. "Hand-raised email campaign", subject "Want early access\?"/);
  assert.match(email, /Next they go to:\n- "Landing page" \(page\)/);
  assert.match(email, /"Subject: …"/);
  const ad = writeRequest(d, 'meta', 'shorter', { variants: true }).prompt;
  assert.match(ad, /sends people to the page "Landing page", whose headline is "Launch with a map"/);
  assert.match(ad, /exactly 3 different variants/);
  assert.match(ad, /Instruction: shorter/);
});

test('Keep reads Claude back into fields, body and sections', () => {
  const d = doc();
  const get = (id: string) => (d.nodes.find((n) => n.id === id)!.data as StepData);
  assert.deepEqual(parseDraft(get('pls'), 'Subject: You are in\nPreview: What happens next\n\nHi {first_name},\n\nThanks.'),
    { body: 'Hi {first_name},\n\nThanks.', fields: { subject: 'You are in', preview: 'What happens next' } });
  assert.deepEqual(parseDraft(get('meta'), 'Headline: Map it first\nButton: Sign up\n\nPrimary text: Every step, in order.'),
    { body: 'Every step, in order.', fields: { headline: 'Map it first', button: 'Sign up' } });
  assert.deepEqual(parseDraft(get('hl'), 'Just text'), { body: 'Just text' });
  const lp = { ...get('lp1'), site: { pages: [{ id: 'home', title: 'Landing page', parentId: null, sections: [{ id: 'a', type: 'hero' as const, title: 'Hero', cta: { text: 'Old', to: 'home' } }] }] } };
  const one = rootSections({ ...lp, ...parseDraft(lp, 'Headline: Big\nSubhead: Small\nButton: Join now\n\nThe words.', 'a') } as StepData)[0];
  assert.deepEqual(one, { id: 'a', type: 'hero', title: 'Hero', headline: 'Big', subhead: 'Small', copy: 'The words.', cta: { text: 'Join now', to: 'home' } });
  const all = rootSections({ ...lp, ...parseDraft(lp, '## a | hero | Hero\nHeadline: H1\n\nBody one\n\n## new | faq | Questions\nHeadline: Asked\n\nQ and A') } as StepData);
  assert.deepEqual(all.map((s) => [s.type, s.title, s.headline, s.copy]), [['hero', 'Hero', 'H1', 'Body one'], ['faq', 'Questions', 'Asked', 'Q and A']]);
  assert.deepEqual(splitVariants('One\n---\nTwo\n\n---\nThree'), ['One', 'Two', 'Three']);
});
