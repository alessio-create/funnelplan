import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capturesLead, makeEdge, needsLead, sanitize, type AppNode, type Kind, type StepData, type StepNode } from './model.ts';
import { checkMap } from './health.ts';
import { TEMPLATES } from './templates.ts';

const step = (id: string, kind: Kind, data: Partial<StepData> = {}): StepNode =>
  ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', ...data } });

test('where people become leads: the default for each step, and the step\'s own switch over it', () => {
  const on = (kind: Kind, data: Partial<StepData> = {}) => capturesLead(step('x', kind, data));
  assert.deepEqual((['form', 'booking', 'payment'] as Kind[]).map((k) => on(k)), [true, true, true]);
  assert.deepEqual((['start', 'ad', 'social', 'content', 'page', 'community', 'data', 'system', 'task', 'goal'] as Kind[]).map((k) => on(k)), Array(10).fill(false));
  assert.equal(on('page', { sections: [{ id: 'a', type: 'hero', title: 'Hero' }, { id: 'b', type: 'form', title: 'Sign up' }] }), true, 'a page with a form section');
  assert.equal(on('page', { sections: [{ id: 'a', type: 'hero', title: 'Hero' }] }), false);
  assert.equal(on('page', { page: { kind: 'thank-you' } }), true, 'you only get to a thank-you page by sending the form');
  assert.equal(on('page', { page: { kind: 'pricing' } }), false);
  // The step's own switch wins, both ways.
  assert.equal(on('form', { lead: false }), false);
  assert.equal(on('page', { lead: false, page: { kind: 'thank-you' } }), false);
  assert.equal(on('page', { lead: true }), true);
  assert.equal(on('community', { lead: true }), true);
  // An email, a message or a call needs a lead: it never makes one.
  assert.deepEqual((['email', 'message', 'call'] as Kind[]).map((k) => [needsLead(step('x', k)), on(k), on(k, { lead: true })]), Array(3).fill([true, false, false]));
  assert.equal(needsLead(step('x', 'form')), false);
  const decision: AppNode = { id: 'd', type: 'decision', position: { x: 0, y: 0 }, data: { label: '?' } };
  assert.deepEqual([capturesLead(decision), needsLead(decision), capturesLead(undefined)], [false, false, false]);
});

test('a map keeps `lead` only as true or false', () => {
  const doc = sanitize({
    nodes: [step('a', 'page', { lead: true }), step('b', 'form', { lead: false }), step('c', 'page'), { ...step('d', 'page'), data: { label: 'd', kind: 'page', color: 'blue', lead: 'yes' } }],
    edges: [makeEdge({ source: 'a', target: 'b' })],
  });
  assert.deepEqual(doc.nodes.map((n) => (n.type === 'step' ? n.data.lead : null)), [true, false, undefined, undefined]);
  assert.equal('lead' in doc.nodes[2].data, false, 'unset stays out of the file');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'saving it again changes nothing');
});

// ---------- Health: his map. Posts lead to the site; from there people go to GitHub, or sign up and get the emails. ----------
const arrows = (...pairs: [string, string][]) => pairs.map(([source, target]) => makeEdge({ id: `${source}-${target}`, source, target }));
const HIS = (): AppNode[] => [
  step('posts', 'social', { label: 'Posts' }), step('site', 'page', { label: 'sitemapstudio.xyz' }), step('gh', 'page', { label: 'GitHub repo' }),
  step('form', 'form', { label: 'Starter kit sign-up' }), step('e1', 'email', { label: 'Email 1' }), step('e2', 'email', { label: 'Email 2' }), step('g', 'goal', { label: 'Uses the tool' }),
];
const HIS_ARROWS = () => arrows(['posts', 'site'], ['site', 'gh'], ['gh', 'g'], ['site', 'form'], ['form', 'e1'], ['e1', 'e2'], ['e2', 'g']);
const NO_ADDRESS = /can reach people who never left their address/;
const leadIssues = (nodes: AppNode[], edges: ReturnType<typeof arrows>) => checkMap(nodes, edges).issues.filter((i) => NO_ADDRESS.test(i.title));

test('health: an email after the sign-up form is fine; an arrow from GitHub to it is one serious issue naming both', () => {
  assert.deepEqual(leadIssues(HIS(), HIS_ARROWS()), []);
  const bad = leadIssues(HIS(), [...HIS_ARROWS(), ...arrows(['gh', 'e1'])]);
  assert.deepEqual(bad, [{
    level: 'high', title: 'This email can reach people who never left their address', ids: ['e1', 'gh'],
    why: 'It can be reached through GitHub repo without an opt-in. Emails only go to leads: put a form, a booking or a thank-you page before it, or move the arrow.',
  }], 'one issue for Email 1; Email 2 after it is not blamed again');
  assert.equal(checkMap(HIS(), [...HIS_ARROWS(), ...arrows(['gh', 'e1'])]).score, checkMap(HIS(), HIS_ARROWS()).score! - 20);
  // One issue per email, whatever the number of ways in: the nearest step on the shortest way is named.
  assert.deepEqual(leadIssues(HIS(), [...HIS_ARROWS(), ...arrows(['gh', 'e1'], ['site', 'e1'])]).map((i) => i.ids), [['e1', 'site']]);
  // A dashed loop back is not a way in.
  assert.deepEqual(leadIssues(HIS(), [...HIS_ARROWS(), makeEdge({ source: 'gh', target: 'e1', dashed: true })]), []);
  // Each email people can get to without an opt-in is named once.
  assert.deepEqual(leadIssues(HIS(), [...HIS_ARROWS(), ...arrows(['gh', 'e1'], ['gh', 'e2'])]).map((i) => i.ids), [['e1', 'gh'], ['e2', 'gh']]);
});

test('health: the step\'s own switch, a thank-you page, a decision on the way, and the words for a message and a call', () => {
  const edges = [...HIS_ARROWS(), ...arrows(['gh', 'e1'])];
  const set = (id: string, data: Partial<StepData>) => HIS().map((n) => (n.id === id && n.type === 'step' ? { ...n, data: { ...n.data, ...data } } : n));
  assert.deepEqual(leadIssues(set('gh', { lead: true }), edges), [], 'people leave their contact on the GitHub page: fixed');
  assert.deepEqual(leadIssues(set('form', { lead: false }), HIS_ARROWS()).map((i) => i.ids), [['e1', 'form']], 'a form that takes no contact is no opt-in');
  assert.deepEqual(leadIssues(set('gh', { page: { kind: 'thank-you' } }), edges), []);
  assert.deepEqual(leadIssues(set('gh', { sections: [{ id: 's1', type: 'form', title: 'Sign up' }] }), edges), []);
  for (const kind of ['message', 'call'] as const) {
    const [issue] = leadIssues(set('e1', { kind }), edges);
    assert.equal(issue.title, `This ${kind} can reach people who never left their address`);
    assert.match(issue.why, kind === 'call' ? /Calls only go to leads/ : /Messages only go to leads/);
  }
  const ask: AppNode = { id: 'ask', type: 'decision', position: { x: 0, y: 0 }, data: { label: 'Wants the kit?' } };
  const viaDecision = leadIssues([...HIS(), ask], [...HIS_ARROWS(), ...arrows(['gh', 'ask'], ['ask', 'e1'])]);
  assert.deepEqual([viaDecision[0].ids, /through Wants the kit\? without/.test(viaDecision[0].why)], [['e1', 'ask'], true]);
});

test('health: a list the person owns raises nothing', () => {
  // An email that opens the journey (nothing leads to it but the start) is sent to a list: its people are leads.
  const nodes = [step('s', 'start'), step('news', 'email'), step('follow', 'email'), step('p', 'page'), step('g', 'goal')];
  assert.deepEqual(leadIssues(nodes, arrows(['s', 'news'], ['news', 'follow'], ['follow', 'p'], ['p', 'g'])), []);
  assert.deepEqual(leadIssues(nodes.slice(1), arrows(['news', 'follow'], ['follow', 'p'], ['p', 'g'])), [], 'with no start piece too');
  // After a page, the same email needs an opt-in; with the people it reaches typed in, it is a list again.
  const after = arrows(['s', 'p'], ['p', 'news'], ['news', 'g']);
  assert.deepEqual(leadIssues(nodes, after).map((i) => i.ids), [['news', 'p']]);
  const withReach = nodes.map((n) => (n.id === 'news' ? step('news', 'email', { reach: { views: 2000 } }) : n));
  assert.deepEqual(leadIssues(withReach, after), []);
  // Cold outreach to a list they own: the step says so itself.
  assert.deepEqual(leadIssues(nodes.map((n) => (n.id === 'news' ? step('news', 'call', { lead: true }) : n)), after), []);
  for (const id of ['system', 'flow', 'touch', 'delivery']) {
    const doc = TEMPLATES.find((t) => t.id === id)!.build();
    assert.deepEqual(leadIssues(doc.nodes, doc.edges), [], id);
  }
});

test('health: a thank-you page nothing leads to is a small issue', () => {
  const ty = step('ty', 'page', { label: 'Thank you', page: { kind: 'thank-you', site: 'site' } });
  const title = 'Nothing leads to this thank-you page';
  const find = (edges: ReturnType<typeof arrows>, nodes: AppNode[] = [...HIS(), ty]) => checkMap(nodes, edges).issues.find((i) => i.title.startsWith('Nothing leads to'));
  assert.deepEqual(find([...HIS_ARROWS(), ...arrows(['ty', 'e1'])]), { level: 'low', title, ids: ['ty'], why: 'People get here after sending a form: connect the form to it, and it to what comes next.' });
  assert.deepEqual(find(HIS_ARROWS())?.ids, ['ty'], 'held by its site, with no arrow at all');
  assert.equal(find([...arrows(['posts', 'site'], ['site', 'gh'], ['gh', 'g'], ['site', 'form'], ['form', 'ty'], ['ty', 'e1'], ['e1', 'e2'], ['e2', 'g'])]), undefined);
  assert.deepEqual(leadIssues([...HIS(), ty], arrows(['posts', 'site'], ['site', 'gh'], ['gh', 'g'], ['ty', 'e1'], ['e1', 'e2'], ['e2', 'g'])), [], 'whoever is on a thank-you page left their address');
  assert.equal(find(HIS_ARROWS(), [...HIS(), step('ty', 'page', { page: { kind: 'thank-you' } })]), undefined, 'a loose page is already named as not connected');
  assert.equal(find(HIS_ARROWS(), [...HIS(), ty, step('ty2', 'page', { page: { kind: 'thank-you', site: 'site' } })])?.title, 'Nothing leads to 2 thank-you pages');
});
