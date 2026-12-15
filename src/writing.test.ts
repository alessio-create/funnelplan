import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { briefRequest, parseDraft, splitVariants, writeBrief, writeRequest, writeStep } from './studio.ts';
import { cardDesc, cardHook, isWritten, sanitize, stepState, takesContent, wordsOf, type StepData } from './model.ts';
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
  lp.data.sections = [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map', subhead: 'Four weeks early', copy: 'Join.' }];
  const clean = sanitize(raw);
  const get = (id: string) => clean.nodes.find((n) => n.id === id)!.data as StepData;
  assert.deepEqual(get('pls').fields, { subject: 'You are on the list' });
  assert.deepEqual(get('lp1').sections![0], { id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map', subhead: 'Four weeks early', copy: 'Join.' });
});

test('written means any words: body, a field, or a page section; lists and systems are not asked for content', () => {
  const base: StepData = { label: 'x', kind: 'email', color: 'blue' };
  assert.equal(isWritten(base), false);
  assert.equal(isWritten({ ...base, fields: { subject: 'Hi' } }), true);
  const page: StepData = { label: 'p', kind: 'page', color: 'yellow', sections: [{ id: 'a', type: 'hero', title: 'Hero' }] };
  assert.equal(isWritten(page), false, 'a section title alone is not content');
  assert.equal(isWritten({ ...page, sections: [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Big promise' }] }), true);
  assert.equal(wordsOf({ ...base, fields: { subject: 'Two words' }, body: 'and three more' }), 5);
  assert.equal(takesContent('data'), false);
  assert.equal(takesContent('system'), false);
  const d = doc();
  const h = checkMap(d.nodes, d.edges);
  assert.equal(h.content.total, d.nodes.filter((n) => n.type === 'step' && takesContent(n.data.kind)).length);
  assert.ok(!d.nodes.some((n) => n.type === 'step' && n.data.kind === 'data' && h.issues.some((i) => i.content && i.ids.includes(n.id))), 'the list is never "to write"');
});

test('the hook of a card is the step\'s real words: a headline, a subject, the next post, else the first line written', () => {
  const s = (kind: StepData['kind'], more: Partial<StepData> = {}): StepData => ({ label: 'x', kind, color: 'blue', ...more });
  const TODAY = '2026-12-14';
  const hook = (d: StepData) => cardHook(d, TODAY);
  assert.deepEqual(hook(s('ad', { fields: { headline: ' AI for your firm ', button: 'Save my seat' }, body: 'Most firms lose ten hours.' })), { what: 'Headline', text: 'AI for your firm' });
  assert.deepEqual(hook(s('ad', { fields: { button: 'Save my seat' }, body: '\n\nMost firms lose ten hours.\nIn two hours we show you which.' })), { what: 'First line', text: 'Most firms lose ten hours.' }, 'no headline yet: the first line of the ad, never its button');
  assert.deepEqual(hook(s('email', { fields: { subject: 'Your seat is held', preview: 'Two minutes' }, body: 'Hi' })), { what: 'Subject', text: 'Your seat is held' });
  const sections = [{ id: 'a', type: 'hero' as const, title: 'Hero', subhead: 'A live workshop' }, { id: 'b', type: 'cta' as const, title: 'Call to action', headline: 'Save your seat' }];
  assert.deepEqual(hook(s('page', { sections })), { what: 'Headline', text: 'Save your seat' }, 'the first headline down the page');
  assert.deepEqual(hook(s('form', { sections: [sections[0]] })), { what: 'First line', text: 'A live workshop' }, 'no headline anywhere: the first words on the page');
  assert.deepEqual(hook(s('page', { sections: [{ id: 'a', type: 'hero', title: 'Hero' }] })).text, '', 'a section\'s name is structure, not words');
  for (const kind of ['message', 'call', 'booking', 'task'] as const) assert.deepEqual(hook(s(kind, { body: 'Hi, your seat is still held.\nReply here.' })), { what: 'First line', text: 'Hi, your seat is still held.' });
  assert.equal(hook(s('email', { note: 'One day after the form' })).text, '', 'the description is not the hook: nothing written, no hook');
  // An organic channel: the next post from today on, with its day. Past posts and a post with no title yet are not it; posts saved on an ad are never read.
  const posts = [{ id: 'p0', date: '2026-12-01', title: 'Gone out' }, { id: 'p2', date: '2026-12-22', title: 'Later' }, { id: 'p1', date: '2026-12-15', title: 'The clause your intern misses' }];
  assert.deepEqual(hook(s('social', { posts, body: 'About the channel' })), { what: 'Next post', text: 'The clause your intern misses', day: 'Tue 15' });
  assert.deepEqual(hook(s('content', { posts: [posts[0]] })).text, '');
  assert.deepEqual(hook(s('social', { posts: [{ id: 'p', date: '2026-12-15', title: '' }], body: 'Three reels a week' })), { what: 'First line', text: 'Three reels a week' });
  assert.deepEqual(hook(s('ad', { posts })).text, '');
  // The description under it: on a channel the person's own label leads, where it says more than the channel's name.
  assert.equal(cardDesc(s('social', { label: 'Instagram reels', platform: 'instagram', note: 'Three a week' })), 'Instagram reels · Three a week');
  assert.equal(cardDesc(s('social', { label: 'Instagram', note: 'Three a week' })), 'Three a week');
  assert.equal(cardDesc(s('ad', { label: 'Meta ads', platform: 'meta' })), 'Meta ads');
  assert.equal(cardDesc(s('email', { label: 'Reminder', note: 'One day after' })), 'One day after');
  assert.equal(cardDesc(s('email')), '');
});

test('where a step stands: one rule for the card, the Feed and Health', () => {
  const s = (kind: StepData['kind'], more: Partial<StepData> = {}): StepData => ({ label: 'x', kind, color: 'blue', ...more });
  const WIN = { start: '2026-12-01', days: 30 }, TODAY = '2026-12-01';
  const state = (d: StepData) => stepState(d, WIN, TODAY);
  assert.deepEqual(state(s('email')), { is: 'todo', text: 'To write' });
  assert.deepEqual(state(s('email', { fields: { subject: 'Two words' }, body: 'and three more' })), { is: 'written', text: '5 words' });
  assert.deepEqual(state(s('ad', { body: 'One' })), { is: 'written', text: '1 word' });
  assert.equal(state(s('goal')), null, 'nothing to write there');
  assert.deepEqual(state(s('data', { body: 'A note on the list' })), { is: 'written', text: '5 words' }, 'words written anyway still count');
  assert.equal(state(s('task')), null);
  assert.deepEqual(state(s('task', { done: true, body: 'Call the venue' })), { is: 'done', text: 'Done' });
  // An organic channel stands by its posts: the ones inside the plan's window are the ones the forecast counts.
  const post = (id: string, date: string) => ({ id, date, title: 'A post' });
  assert.deepEqual(state(s('social')), { is: 'todo', posts: true, text: 'No posts yet' });
  assert.deepEqual(state(s('social', { body: 'Words about the channel' })), { is: 'todo', posts: true, text: 'No posts yet' }, 'its content is its posts, not a note typed on it');
  assert.deepEqual(state(s('content', { posts: [post('a', '2026-12-05')] })), { is: 'written', posts: true, text: '1 post in plan' });
  assert.deepEqual(state(s('social', { posts: [post('a', '2026-12-05'), post('b', '2026-12-30')] })), { is: 'written', posts: true, text: '2 posts in plan' });
  assert.deepEqual(state(s('social', { posts: [post('a', '2026-12-05'), post('b', '2026-12-31'), post('c', '2026-11-30')] })), { is: 'written', posts: true, text: '1 of 3 in plan' }, 'the window is 1 to 30 December');
  assert.deepEqual(state(s('social', { posts: [post('b', '2027-02-01')] })), { is: 'todo', posts: true, text: '0 of 1 in plan' });
  assert.deepEqual(state(s('ad', { posts: [post('a', '2026-12-05')] })), { is: 'todo', text: 'To write' }, 'a paid channel is written by its ad copy');
});

test('Copy as prompt reads the fields and the section headlines', () => {
  const d = doc();
  const set = (id: string, patch: Partial<StepData>) => { const n = d.nodes.find((x) => x.id === id)!; n.data = { ...n.data, ...patch } as never; };
  set('meta', { fields: { headline: 'Map it first', button: 'Sign up' } });
  set('lp1', { sections: [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map', subhead: 'Four weeks early', copy: 'Join.' }] });
  const p = toPrompt(d, feedOrder(d.nodes, d.edges))!;
  assert.match(p, /- Hero\n {2}Headline: Launch with a map\n {2}Subhead: Four weeks early\n {2}Copy: Join\./);
  assert.match(p, /- Meta \(ad[^\n]*Headline "Map it first", Button "Sign up"/);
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
  set('lp1', { sections: [{ id: 'a', type: 'hero', title: 'Hero', headline: 'Launch with a map' }] });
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
  const lp = { ...get('lp1'), sections: [{ id: 'a', type: 'hero' as const, title: 'Hero', cta: { text: 'Old', to: 'home' } }] };
  const one = parseDraft(lp, 'Headline: Big\nSubhead: Small\nButton: Join now\n\nThe words.', 'a').sections![0];
  assert.deepEqual(one, { id: 'a', type: 'hero', title: 'Hero', headline: 'Big', subhead: 'Small', copy: 'The words.', cta: { text: 'Join now', to: 'home' } });
  const all = parseDraft(lp, '## a | hero | Hero\nHeadline: H1\n\nBody one\n\n## new | faq | Questions\nHeadline: Asked\n\nQ and A').sections!;
  assert.deepEqual(all.map((s) => [s.type, s.title, s.headline, s.copy]), [['hero', 'Hero', 'H1', 'Body one'], ['faq', 'Questions', 'Asked', 'Q and A']]);
  assert.deepEqual(splitVariants('One\n---\nTwo\n\n---\nThree'), ['One', 'Two', 'Three']);
});

test('Claude fills a brief: the empty lines only, the person\'s kept; all four anew when asked; the request carries the step and its neighbours', async () => {
  const d = doc();
  const id = stepId('Landing page');
  const step = d.nodes.find((n) => n.id === id)!;
  (step.data as StepData).brief = { job: 'Get the email', doubt: '' };
  const answer = { job: 'Claude job', moment: 'Saw the ad', doubt: 'Is it spam?', action: 'Leave your email' };
  const fake = (async () => new Response(JSON.stringify({ done: true, text: JSON.stringify(answer), structured: answer }) + '\n', { status: 200 })) as unknown as typeof fetch;
  const kept = await withFetch(fake, () => writeBrief(d, id, new AbortController().signal));
  assert.deepEqual(kept, { job: 'Get the email', moment: 'Saw the ad', doubt: 'Is it spam?', action: 'Leave your email' });
  const anew = await withFetch(fake, () => writeBrief(d, id, new AbortController().signal, true));
  assert.deepEqual(anew, answer);
  const req = briefRequest(d, id);
  assert.match(req.prompt, /The step: the piece "Landing page" \(page\)/);
  assert.match(req.prompt, /Just before it, people see:/);
  assert.match(req.prompt, /Lines the person already wrote \(return them as they are\):\n- Its job: Get the email/);
  assert.doesNotMatch(req.prompt, /Its brief, which the words must serve/);
  assert.match(req.system, /never a description of the step/);
});
