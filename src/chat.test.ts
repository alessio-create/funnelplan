import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { capTurns, chat, chatKey, chatRequest, writeRequest, describeChange, keepRest, parseChat, sayOf, storedTurns, toDoc, type AiMap, type ChatTurn } from './studio.ts';
import { briefOf, sanitize, type StepData } from './model.ts';

const doc = () => ({ ...TEMPLATES.find((t) => t.id === 'flow')!.build(), goal: 'Pre-orders before launch day', topic: 'A map tool for marketers' });
const you = (i: number, text = `question ${i}`): ChatTurn => ({ id: `y${i}`, role: 'you', text, at: i });
const claude = (i: number, text = `answer ${i}`, more: Partial<Extract<ChatTurn, { role: 'claude' }>> = {}): ChatTurn => ({ id: `c${i}`, role: 'claude', text, at: i, state: 'done', ...more });
const aiMap = (d = doc()): AiMap => ({
  name: d.name, description: d.description ?? '',
  nodes: d.nodes.flatMap((n): AiMap['nodes'] => (n.type === 'step' ? [{ id: n.id, label: n.data.label, kind: n.data.kind, description: n.data.note ?? '', platform: '', sections: [] }]
    : n.type === 'decision' ? [{ id: n.id, label: n.data.label, kind: 'decision', description: '', platform: '', sections: [] }] : [])),
  edges: d.edges.map((e) => ({ source: e.source, target: e.target, label: typeof e.label === 'string' ? e.label : '', dashed: !!e.data?.dashed })),
});

test('the chat request carries the plan fields, the map outline, the card in context, the last turns and the message', () => {
  const d = { ...doc(), plan: { audience: 'Marketing leads at software companies', target: 120, days: 45 } };
  const pls = d.nodes.find((n) => n.id === 'pls')!;
  pls.data = { ...pls.data, fields: { subject: 'You are on the list' }, body: 'Here is what happens next.' } as never;
  const turns = Array.from({ length: 5 }, (_, i) => [you(i), claude(i)]).flat();
  const req = chatRequest(d, turns, 'Make the second email shorter', 'pls');
  // The plan fields and the outline, as the map request sends them.
  assert.match(req.prompt, /"goal":"Pre-orders before launch day"/);
  assert.match(req.prompt, /"topic":"A map tool for marketers"/);
  assert.match(req.prompt, /Audience: Marketing leads at software companies/);
  assert.match(req.prompt, /Target: 120 people reach the goal in 45 days/);
  assert.match(req.prompt, /"id":"lp1","label":"Landing page","kind":"page"/);
  assert.match(req.prompt, /"source":"cta","target":"qp","label":"Yes"/);
  // The card in context, with its content, its neighbours and the format Keep reads.
  assert.match(req.prompt, /The card in context \(id "pls"\) is the piece "Pre-launch sequence" \(email\)/);
  assert.match(req.prompt, /Its words now:\nSubject: You are on the list\n\nHere is what happens next\./);
  assert.match(req.prompt, /Just before it, people see:\n- "Hand-raised email campaign"/);
  assert.match(req.prompt, /This is email 2 of 2 in a sequence/);
  assert.match(req.prompt, /If you write it\. Format: a line "Subject: …"/);
  // The last 6 turns only, oldest first, then the message.
  assert.doesNotMatch(req.prompt, /question 1\n/);
  assert.match(req.prompt, /The conversation so far:\nYou: question 2\nClaude: answer 2\nYou: question 3\nClaude: answer 3\nYou: question 4\nClaude: answer 4\n\nThe person now says:\nMake the second email shorter$/);
  // The rules and the three answers.
  assert.match(req.system, /Answer questions without changing anything/);
  assert.match(req.system, /Change the map only when asked/);
  assert.match(req.system, /Write for the card in context unless the person names another one/);
  assert.match(req.system, /Never invent a number, a price or a result/);
  assert.deepEqual((req.schema as { required: string[] }).required, ['say', 'map', 'write']);
});

test('with no card in context the request says so; a turn that failed is left out; a change is read back with its summary', () => {
  const turns = [you(1, 'Add a webinar'), claude(1, 'Added it.', { change: { summary: 'Added Webinar: +1 step, +2 arrows', undo: -1 } }), you(2), claude(2, 'Claude could not answer (500). Try again.', { state: 'error' })];
  const req = chatRequest(doc(), turns, 'What is missing?', null);
  assert.match(req.prompt, /No card is in context\./);
  assert.doesNotMatch(req.prompt, /The card in context/);
  assert.match(req.prompt, /Claude: Added it\. \[It changed the map: Added Webinar: \+1 step, \+2 arrows, and the person undid it\]/);
  assert.doesNotMatch(req.prompt, /could not answer/);
  assert.doesNotMatch(chatRequest(doc(), [], 'Hi', 'gone-id').prompt, /The card in context/, 'a card that is no longer on the map is no context');
});

test('on the site board the request adds the website and the site answer', () => {
  const req = chatRequest(doc(), [], 'Add an about page', 'lp1', { site: 'lp1' });
  assert.match(req.prompt, /The website that is open starts from the page "Landing page" \(page, id "lp1"\)/);
  assert.match(req.system, /Change its pages with "site", never with "map"/);
  assert.match(req.system, /Never invent prices, numbers, results, client names or testimonials/);
  assert.deepEqual((req.schema as { required: string[] }).required, ['say', 'map', 'write', 'site']);
  assert.doesNotMatch(chatRequest(doc(), [], 'Hi', null).system, /"site"/);
});

test('the three answers: words only, words and a map, words and a step', () => {
  const none = { map: null, write: null, site: null };
  // Words only: structured, JSON inside the text, or plain words with no JSON around them.
  assert.deepEqual(parseChat({ text: '', structured: { say: ' The form has no follow-up. ', map: null, write: null } }), { say: 'The form has no follow-up.', ...none });
  assert.deepEqual(parseChat({ text: '```json\n{"say":"Two steps have no content.","map":null,"write":null}\n```' }), { say: 'Two steps have no content.', ...none });
  assert.deepEqual(parseChat({ text: 'Use {name} in the subject line.' }), { say: 'Use {name} in the subject line.', ...none });
  // Words and a map.
  const map = aiMap();
  const withMap = parseChat({ text: '', structured: { say: 'Added a webinar.', map, write: null } });
  assert.equal(withMap.say, 'Added a webinar.');
  assert.equal(withMap.map, map);
  assert.equal(withMap.write, null);
  assert.equal(parseChat({ text: '', structured: { say: 'Nothing to change.', map: { name: '', description: '', nodes: [], edges: [] }, write: null } }).map, null, 'an empty map is no map');
  // Words and a step.
  const withWrite = parseChat({ text: JSON.stringify({ say: 'Here is the email.', map: null, write: { step: 'pls', text: 'Subject: Welcome\n\nHello.\n' } }) });
  assert.deepEqual(withWrite, { say: 'Here is the email.', map: null, write: { step: 'pls', text: 'Subject: Welcome\n\nHello.' }, site: null });
  assert.equal(parseChat({ text: '', structured: { say: 'x', map: null, write: { step: 'pls', text: '  ' } } }).write, null, 'a write with no text is no write');
  // A site plan keeps only the pages with a title.
  assert.deepEqual(parseChat({ text: '', structured: { say: 'Planned.', map: null, write: null, site: { pages: [{ title: 'Home', sections: [{ type: 'hero', title: 'Hero' }, 7] }, { title: ' ' }] } } }).site,
    [{ title: 'Home', sections: [{ type: 'hero', title: 'Hero' }] }]);
  // Nothing at all, or JSON cut half way, is an error with its own words.
  assert.throws(() => parseChat({ text: '  ' }), /ended without an answer/);
  assert.throws(() => parseChat({ text: '{"say":"It was cut he' }), /could not be read/);
});

test('the words so far are read from an answer while it streams', () => {
  assert.equal(sayOf('The landing page '), 'The landing page ');
  assert.equal(sayOf('{"sa'), '');
  assert.equal(sayOf('{"say":"Two steps'), 'Two steps');
  assert.equal(sayOf('{"say": "He said \\"go\\"\\nthen'), 'He said "go"\nthen');
  assert.equal(sayOf('{"say":"Done.","map":{"name":"x"'), 'Done.');
  assert.equal(sayOf('{"say":"caf\\u00'), '', 'an escape cut in half waits for the next chunk');
});

test('chat() sends one structured request and reports progress as it streams', async () => {
  const real = globalThis.fetch;
  const sent: { system: string; prompt: string; schema?: object }[] = [];
  const answer = JSON.stringify({ say: 'The form has no follow-up.', map: null, write: null });
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    const lines = [...answer.match(/.{1,12}/gs)!.map((t) => JSON.stringify({ t })), JSON.stringify({ done: true, text: answer })];
    return new Response(lines.join('\n') + '\n', { status: 200 });
  }) as never;
  try {
    const seen: string[] = [];
    const a = await chat(doc(), [], 'What is missing?', null, new AbortController().signal, (p) => { if (p.say) seen.push(p.say); });
    assert.deepEqual(a, { say: 'The form has no follow-up.', map: null, write: null, site: null });
    assert.equal(sent.length, 1);
    assert.ok(sent[0].schema, 'one structured call');
    assert.ok(seen.length > 2 && seen[0].length < seen[seen.length - 1].length, 'the words grow as they stream');
    assert.equal(seen[seen.length - 1], 'The form has no follow-up.');
  } finally { globalThis.fetch = real; }
});

test('each map keeps its own chat: the key reads the map id, and a map with none shares the open one', () => {
  assert.equal(chatKey(doc()), 'sitemap-studio:chat:open');
  assert.equal(chatKey({ ...doc(), id: 'm-42' }), 'sitemap-studio:chat:m-42');
});

test('a chat holds its last 50 turns; a draft waiting for Keep and a turn caught mid-answer are not kept as they were', () => {
  const turns = Array.from({ length: 30 }, (_, i) => [you(i), claude(i)]).flat();
  const capped = capTurns(turns);
  assert.equal(capped.length, 50);
  assert.equal(capped[0].id, 'y5');
  assert.equal(capped[49].id, 'c29');
  assert.equal(capTurns(turns.slice(0, 7)).length, 7);
  const draft = { id: 'pls', instruction: 'Write it', variants: false, texts: ['Subject: Hi'], done: true };
  const stored = storedTurns([you(1), claude(1, 'Here it is.', { draft }), you(2), claude(2, 'Two st', { state: 'working' })]);
  assert.deepEqual(stored, [you(1), claude(1, 'Here it is.'), you(2), claude(2, 'Two st', { state: 'stopped' })]);
  assert.equal(storedTurns(turns).length, 50);
});

test('a change to the map is told in words and counts', () => {
  const d = doc();
  const before = { nodes: d.nodes, edges: d.edges };
  assert.equal(describeChange(before, toDoc(aiMap(), d.nodes)), null, 'the same map back is no change');
  // Three emails after the questionnaire.
  const more = aiMap();
  for (const i of [1, 2, 3]) more.nodes.push({ id: `e${i}`, label: `Email ${i}`, kind: 'email', description: '', platform: '', sections: [] });
  more.edges.push({ source: 'qp', target: 'e1', label: '', dashed: false }, { source: 'e1', target: 'e2', label: '', dashed: false }, { source: 'e2', target: 'e3', label: '', dashed: false });
  const grown = toDoc(more, d.nodes);
  assert.equal(describeChange(before, grown), 'Added Email 1, Email 2 and Email 3: +3 steps, +3 arrows');
  // What was written on a step that stays is still there.
  const written = structuredClone(d);
  (written.nodes.find((n) => n.id === 'pls')!.data as StepData).body = 'Hello.';
  assert.equal((toDoc(more, written.nodes).nodes.find((n) => n.id === 'pls')!.data as StepData).body, 'Hello.');
  // A page Claude sends back with its sections keeps the words written in them; a section it adds gets an id of its own.
  (written.nodes.find((n) => n.id === 'lp1')!.data as StepData).sections = [{ id: 's1', type: 'hero', title: 'Hero', headline: 'Launch with a map', copy: 'Join the list.' }, { id: 'x9', type: 'faq', title: 'Questions' }];
  const echo = aiMap(written);
  echo.nodes.find((n) => n.id === 'lp1')!.sections = [{ type: 'hero', title: 'Hero' }, { type: 'steps', title: 'How it works' }, { type: 'faq', title: 'questions' }];
  assert.deepEqual((toDoc(echo, written.nodes).nodes.find((n) => n.id === 'lp1')!.data as StepData).sections, [
    { id: 's1', type: 'hero', title: 'Hero', headline: 'Launch with a map', copy: 'Join the list.' }, { id: 's2', type: 'steps', title: 'How it works' }, { id: 'x9', type: 'faq', title: 'Questions' },
  ]);
  echo.nodes.find((n) => n.id === 'lp1')!.sections = [{ type: 'cta', title: 'Book a call' }, { type: 'hero', title: 'Hero' }];
  assert.deepEqual((toDoc(echo, written.nodes).nodes.find((n) => n.id === 'lp1')!.data as StepData).sections!.map((s) => s.id), ['s1-2', 's1'], 'no two sections share an id');
  // Removed, renamed, rewired.
  const less = aiMap();
  less.nodes = less.nodes.filter((n) => n.id !== 'rt').map((n) => (n.id === 'lp1' ? { ...n, label: 'Waiting list page' } : n));
  less.edges = less.edges.filter((e) => e.source !== 'rt' && e.target !== 'rt');
  assert.equal(describeChange(before, toDoc(less, d.nodes)), 'Removed Retargeting campaign. Changed Waiting list page: -1 step, 1 changed, -4 arrows');
  const rewired = aiMap();
  rewired.edges = rewired.edges.filter((e) => !(e.source === 'qp' && e.target === 'rt'));
  assert.equal(describeChange(before, toDoc(rewired, d.nodes)), 'Rewired the arrows: -1 arrow');
  // Drawn on an empty map.
  assert.equal(describeChange({ nodes: [], edges: [] }, toDoc(aiMap(), [])), `Drew the map: ${d.nodes.length} steps, ${d.edges.length} arrows`);
});

test('a change Claude makes from the chat is laid over the open map: its goal, topic and plan are still there', () => {
  const open = { ...doc(), plan: { audience: 'Marketing leads', target: 120, days: 45 } };
  const more = aiMap(open);
  more.name = 'Pre-launch engine, with a webinar';
  more.nodes.push({ id: 'web', label: 'Free webinar', kind: 'content', description: 'A live session', platform: '', sections: [] });
  more.edges.push({ source: 'lp1', target: 'web', label: '', dashed: false });
  const answer = parseChat({ text: '', structured: { say: 'Added a webinar.', map: more, write: null } });
  const after = keepRest(open, toDoc(answer.map!, open.nodes));
  assert.equal(after.goal, 'Pre-orders before launch day');
  assert.equal(after.topic, 'A map tool for marketers');
  assert.deepEqual(after.plan, { audience: 'Marketing leads', target: 120, days: 45 });
  assert.equal(after.name, 'Pre-launch engine, with a webinar');
  assert.equal(after.nodes.length, open.nodes.length + 1);
  // A map drawn with nothing open is the whole map.
  const drawn = toDoc(more, []);
  assert.equal(keepRest(null, drawn), drawn);
});

test('the chat asks for formatted, map-specific answers; a draft is read back so it can be reworked; each piece carries its guide', () => {
  const d = doc();
  const draft = { id: 'pls', instruction: '', variants: false, texts: ['Subject: Doors open Monday\n\nThe body.'], done: true };
  const req = chatRequest(d, [you(1, 'write it'), claude(1, 'Here is a draft.', { draft })], 'Shorter', 'pls');
  assert.match(req.system, /Name a card of the map in \*\*bold\*\* with its exact name/);
  assert.match(req.system, /at most 3 changes, each naming the card/);
  assert.match(req.prompt, /\[It wrote a draft that waits for Keep:\nSubject: Doors open Monday\n\nThe body\.\]/);
  assert.match(req.prompt, /If you write it\. Format: a line "Subject: …".* What works: one reader, one idea, one ask/s);
});

test('a step brief is saved clean and read by Claude: in the card in context, in a write, and across the map in the chat', () => {
  const raw = doc();
  const step = raw.nodes.find((n) => n.id === 'pls')!;
  (step.data as StepData).brief = { job: '  Get the call   booked ', moment: 'Just signed up', doubt: '', action: 'Book a call' };
  const d = sanitize(JSON.parse(JSON.stringify(raw)));
  const kept = d.nodes.find((n) => n.id === 'pls')!.data as StepData;
  assert.deepEqual(kept.brief, { job: 'Get the call booked', moment: 'Just signed up', action: 'Book a call' });
  assert.equal(briefOf({ job: '', doubt: 42 }), undefined);
  const chatReq = chatRequest(d, [], 'Is this good?', 'pls');
  assert.match(chatReq.prompt, /Its brief, which the words must serve:\n- Its job: Get the call booked\n- Their moment: Just signed up\n- The one action: Book a call/);
  assert.match(chatReq.prompt, /The briefs written on its steps:\n- "Pre-launch sequence": its job: Get the call booked; their moment: Just signed up; the one action: Book a call/);
  assert.match(writeRequest(d, 'pls', '').prompt, /Its brief, which the words must serve:\n- Its job: Get the call booked/);
  assert.doesNotMatch(chatRequest(doc(), [], 'Hi', null).prompt, /briefs written/);
});
