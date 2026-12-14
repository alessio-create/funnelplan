import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { capturesLead, makeEdge, needsLead, sanitize, type AppEdge, type AppNode, type Kind, type MapDoc, type StepData, type StepNode } from './model.ts';
import { estimateHeight, feedOrder } from './flow.ts';
import { planLines } from './planText.ts';
import { toPrompt } from './prompt.ts';
import { checkMap } from './health.ts';
import { biggestDrop, forecast, simulate, visitsAt, type Journey, type SimResult } from './sim.ts';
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
  for (const { id, build } of TEMPLATES) {
    const doc = build();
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

// ---------- Simulation: his map with numbers. 10 posts x 1,000 views = 10,000 views; 2% click: 200 people. ----------
const near = (got: number, want: number, within = 0.02) => assert.ok(Math.abs(got - want) <= Math.abs(want) * within, `got ${got}, want ${want}`);
const RATES: Record<string, Partial<StepData>> = {
  posts: { platform: 'instagram', rate: 0.02, reach: { posts: 10, views: 1000 } }, site: { rate: 0.5 }, gh: { rate: 1 }, form: { rate: 0.4 }, e1: { rate: 0.3 }, e2: { rate: 0.3 },
};
const HIS_SIM = (): AppNode[] => HIS().map((n) => (n.type === 'step' ? { ...n, data: { ...n.data, days: 0, ...RATES[n.id] } } : n));
const lastAt = (j: Journey) => (j.hops.length ? j.hops[j.hops.length - 1].to : j.start);

test('simulation: people become leads at the form; whoever did not is stopped at the email', () => {
  // Half of the 200 go on from the site, half of those to the form, 40% send it: 20 leads. They get the emails.
  const ok = simulate(HIS_SIM(), HIS_ARROWS(), { people: 10, days: 30 });
  near(ok.leads, 20);
  assert.equal(ok.journeys.some((j) => j.lead === undefined && j.hops.some((h) => h.to === 'e1')), false, 'only leads arrive at Email 1');
  near(ok.converted, 50 + 20 * (0.3 + 0.7 * 0.3)); // the 50 who go on from GitHub, and the leads who click one of the two emails
  // With an arrow from GitHub to Email 1, half of GitHub's 50 are sent to an email that cannot reach them: they stop there.
  const bad = simulate(HIS_SIM(), [...HIS_ARROWS(), ...arrows(['gh', 'e1'])], { people: 10, days: 30 });
  const stopped = bad.journeys.filter((j) => j.dropped && j.lead === undefined && lastAt(j) === 'e1');
  near(stopped.length * bad.scale, 25);
  near(bad.leads, 20);
  assert.ok(bad.journeys.every((j) => j.lead !== undefined || !j.hops.some((h) => h.from === 'e1')), 'nobody who is not a lead gets past Email 1');
  near(bad.visits.get('e2')!, 20 * 0.7); // the leads who did not click the first email, and nobody else
  near(bad.converted, 25 + 20 * (0.3 + 0.7 * 0.3));
  // Leads grow over the window and end at the total.
  assert.deepEqual([visitsAt(bad, 0).leads, visitsAt(bad, 30).leads], [0, bad.leads]);
  assert.ok(visitsAt(bad, 10).leads > 0 && visitsAt(bad, 10).leads < visitsAt(bad, 20).leads);
  // The same seed, the same numbers.
  assert.deepEqual(simulate(HIS_SIM(), [...HIS_ARROWS(), ...arrows(['gh', 'e1'])], { people: 10, days: 30 }), bad);
});

test('simulation: with a plain number of people, "where most people leave" names the email nobody could receive', () => {
  const nodes = [step('s', 'start', { rate: 1, days: 0 }), step('p', 'page', { rate: 1, days: 0 }), step('e', 'email', { rate: 1, days: 0 }), step('g', 'goal')];
  const r = simulate(nodes, arrows(['s', 'p'], ['p', 'e'], ['e', 'g']), { people: 1000, days: 365 });
  assert.deepEqual([r.converted, r.leads, r.visits.get('e')], [0, 0, 1000]);
  assert.deepEqual(biggestDrop(r), { id: 'e', left: 1000, reached: 1000 });
  // A form before it: the half who send it are leads and get the email.
  const withForm = [...nodes.slice(0, 2), step('f', 'form', { rate: 0.5, days: 0 }), ...nodes.slice(2)];
  const fixed = simulate(withForm, arrows(['s', 'p'], ['p', 'f'], ['f', 'e'], ['e', 'g']), { people: 10000, days: 365 });
  near(fixed.leads, 5000, 0.03);
  assert.equal(fixed.converted, fixed.leads);
  // A thank-you page: whoever arrives there is a lead (the form is behind them), also the ones who read no further.
  const ty = withForm.map((n) => (n.id === 'f' ? step('f', 'page', { rate: 0.2, days: 0, page: { kind: 'thank-you' } }) : n));
  const thanks = simulate(ty, arrows(['s', 'p'], ['p', 'f'], ['f', 'e'], ['e', 'g']), { people: 10000, days: 365 });
  assert.equal(thanks.leads, 10000);
  near(thanks.converted, 2000, 0.05);
  // With no goal on the map, the step where the arrows end counts as reached: on a booking, those people are leads.
  const noGoal = simulate([nodes[0], nodes[1], step('b', 'booking')], arrows(['s', 'p'], ['p', 'b']), { people: 500, days: 365 });
  assert.deepEqual([noGoal.converted, noGoal.leads], [500, 500]);
});

test('simulation: a list the person owns is made of leads; they are not counted as new ones', () => {
  const nodes = [step('news', 'email', { rate: 0.1, days: 0, reach: { views: 1000 } }), step('p', 'page', { rate: 0.5, days: 0 }), step('f', 'form', { rate: 1, days: 0 }), step('follow', 'email', { rate: 1, days: 0 }), step('g', 'goal')];
  const r = simulate(nodes, arrows(['news', 'p'], ['p', 'f'], ['f', 'follow'], ['follow', 'g']), { people: 10, days: 30 });
  near(r.clicks.get('news')!, 100);
  near(r.converted, 50);
  assert.equal(r.leads, 0, 'they were leads before the form');
  // The same list straight into a later email: nobody is stopped.
  const direct = simulate(nodes, arrows(['news', 'p'], ['p', 'follow'], ['follow', 'g']), { people: 10, days: 30 });
  near(direct.converted, 50);
  // Cold outreach that says its people are contacts: the call goes through, after a page too.
  const cold = (lead?: boolean) => simulate([step('s', 'start', { rate: 1, days: 0 }), step('p', 'page', { rate: 1, days: 0 }), step('c', 'call', { rate: 1, days: 0, lead }), step('g', 'goal')], arrows(['s', 'p'], ['p', 'c'], ['c', 'g']), { people: 100, days: 365 });
  assert.deepEqual([cold(true).converted, cold(true).leads, cold().converted], [100, 0, 0]);
});

test('forecast: every channel row and the totals carry the leads', () => {
  const nodes = [...HIS_SIM(), step('meta', 'ad', { platform: 'meta', rate: 0.01, days: 0, reach: { budget: 400, cpm: 10 } })];
  const r = simulate(nodes, [...HIS_ARROWS(), ...arrows(['meta', 'site'])], { people: 10, days: 30 });
  const f = forecast(r, nodes);
  assert.deepEqual(f.rows.map((x) => x.id), ['posts', 'meta']);
  near(f.rows[0].leads, 20); // 200 clicks
  near(f.rows[1].leads, 40); // 400 clicks
  near(f.total.leads, 60);
  assert.equal(Math.round(f.total.leads), r.leads);
  assert.ok(f.rows.every((x) => x.leads > 0 && x.leads < x.clicks));
});

test('simulation: a map with no email, message or call gives the numbers it gave before leads existed', () => {
  // The digests of these two runs on the commit before leads (0e83da0): every journey, hop and time, every count.
  const digest = (r: SimResult) => createHash('sha256').update(JSON.stringify([
    r.journeys.map((j) => [j.start, j.entered, j.hops.map((h) => [h.edge, h.from, h.to, h.t0, h.t1]), j.converted, j.dropped]),
    [...r.visits], r.entered, r.converted, r.medianDays, [...r.goals], r.scale, [...r.seen], [...r.clicks],
  ])).digest('hex').slice(0, 16);
  const map = (reach: boolean): [AppNode[], AppEdge[]] => {
    const nodes: AppNode[] = [
      step('s', 'start'), step('ad', 'ad', { platform: 'meta', ...(reach && { reach: { budget: 400 } }) }), step('p', 'page', { rate: 0.3, days: 1 }),
      { id: 'd', type: 'decision', position: { x: 0, y: 0 }, data: { label: 'Ready?', rate: 0.6 } },
      step('f', 'form', { rate: 0.5 }), step('b', 'booking'), step('rt', 'ad', { rate: 0.2 }), step('g', 'goal'),
    ];
    const e = (source: string, target: string, o: { label?: string; dashed?: boolean } = {}) => makeEdge({ id: `${source}-${target}`, source, target, ...o });
    return [nodes, [e('s', 'ad'), e('ad', 'p'), e('p', 'd'), e('d', 'f', { label: 'Yes' }), e('d', 'rt', { label: 'No' }), e('rt', 'p', { dashed: true }), e('f', 'b'), e('b', 'g')]];
  };
  const people = simulate(...map(false), { people: 3000, days: 45 });
  const plan = simulate(...map(true), { people: 10, days: 30, niche: 'legal' });
  assert.deepEqual([digest(people), people.entered, people.converted], ['e5f4c1c091f4375b', 3000, 3]);
  assert.deepEqual([digest(plan), plan.entered, plan.converted], ['66e9ed7e7a666cd3', 359, 17]);
  assert.ok(plan.leads > plan.converted, 'and it now counts the people who sent the form');
});

// ---------- For Claude and for the builder: the plan in words, the build prompt, a card's height ----------
test('the plan in words counts the leads and says where they are captured; the build prompt names those steps', () => {
  const doc = (nodes: AppNode[]): MapDoc => ({ version: 1, name: 'Sitemap Studio launch', nodes, edges: HIS_ARROWS() });
  const text = planLines(doc(HIS_SIM())).lines.join('\n');
  assert.ok(text.includes('\nLeads (people who leave their contact: only they can get an email, a message or a call): 20 in 30 days. Captured at: Starter kit sign-up.'), text);
  const none = planLines(doc(HIS_SIM().map((n) => (n.id === 'form' && n.type === 'step' ? { ...n, data: { ...n.data, lead: false } } : n)))).lines.join('\n');
  assert.ok(none.includes('\nLeads: 0. No step captures a contact yet (a form, a booking, a payment or a thank-you page).'), none);
  const prompt = toPrompt(doc(HIS()), feedOrder(HIS(), HIS_ARROWS()))!;
  assert.ok(prompt.includes('\n- People leave their contact at: Starter kit sign-up. Save it there: the emails, messages and calls of this journey only go to the people who did.\n'), prompt);
  const noForm = HIS().filter((n) => n.id !== 'form');
  assert.equal(toPrompt({ ...doc(noForm), edges: [] }, noForm.map((n) => n.id))!.includes('leave their contact'), false, 'nothing to say where nobody does');
});

test('a card\'s height: leads and what fires are marks in the footer, so they never add a row to a card that has one', () => {
  const plain = estimateHeight(step('p', 'page'));
  for (const extra of [{ fires: ['CRM: save the contact'] }, { lead: true }, { lead: true, fires: ['CRM: save the contact'] }]) assert.equal(estimateHeight(step('p', 'page', extra)), plain);
  assert.equal(estimateHeight(step('f', 'form')), plain);
  assert.equal(estimateHeight(step('f', 'form', { lead: false })), plain);
  // A list has no state to show: what fires there is what draws its footer.
  assert.equal(estimateHeight(step('l', 'data', { fires: ['CRM: save the contact'] })) - estimateHeight(step('l', 'data')), 34);
  assert.equal(estimateHeight(step('e', 'email', { lead: true })), estimateHeight(step('e', 'email')), 'an email shows no chip');
});
