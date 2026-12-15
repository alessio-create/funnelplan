import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addDays, asChannel, channelName, cleanPosts, hasCalendar, makeEdge, mergePosts, monthDays, ownLabel, planWindow, postsInWindow, postsLine, postsOf, sanitize, trafficOf, validDay,
  type AppNode, type Kind, type MapDoc, type Post, type StepData, type StepNode,
} from './model.ts';
import { decodeMap, encodeMap } from './share.ts';
import { forecast, reachOf, simulate } from './sim.ts';
import { budgetLine, planLines } from './planText.ts';
import { platformOf } from './platforms.ts';
import { TEMPLATES } from './templates.ts';
import { mapRequest, parsePost, postRequest, postsRequest, strategyRequest, toDoc, toPosts } from './studio.ts';
import { toPrompt } from './prompt.ts';
import { estimateHeight, feedOrder } from './flow.ts';

const step = (id: string, data: object) => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind: 'social', color: 'pink', ...data } });
const dataOf = (doc: ReturnType<typeof sanitize>, id: string) => doc.nodes.find((n) => n.id === id)!.data as StepData;
const d = (label: string, kind: Kind, more: Partial<StepData> = {}): StepData => ({ label, kind, color: 'pink', ...more });

test('a channel is paid or organic by its kind, and named by its platform', () => {
  assert.deepEqual((['ad', 'social', 'content', 'email', 'page', 'community'] as Kind[]).map(trafficOf), ['Paid', 'Organic', 'Organic', undefined, undefined, undefined]);
  assert.equal(channelName({ label: 'Instagram reels' }), 'Instagram', 'the platform its words name');
  assert.equal(channelName({ label: 'Weekly tips', platform: 'tiktok' }), 'TikTok', 'the platform picked');
  assert.equal(channelName({ label: 'Newsletter swaps' }), 'Newsletter swaps', 'no platform: its own label');
  assert.equal(channelName({ label: 'Instagram reels', platform: 'none' }), 'Instagram reels', 'platform turned off: its own label');
});

test('the label moves to the description once and is never lost', () => {
  const once = asChannel(d('Instagram reels', 'social'));
  assert.deepEqual(once, { label: 'Instagram', kind: 'social', color: 'pink', note: 'Instagram reels', platform: 'instagram' });
  assert.deepEqual(asChannel(once), once, 'a second time changes nothing');
  // A description is already there: the label stays where it is (the card shows the channel's name over it).
  const kept = d('Reddit posts', 'social', { note: 'Answers in three subreddits' });
  assert.equal(asChannel(kept), kept);
  // Nothing to move: the label is the channel's name already, or the kind's own word, or the step is no channel, or has no platform.
  for (const same of [d('Meta', 'ad'), d('meta', 'ad'), d('Social', 'social', { platform: 'instagram' }), d('Instagram story', 'page'), d('Partner blogs', 'content'), d('Instagram reels', 'social', { platform: 'none' })]) assert.equal(asChannel(same), same);
  assert.equal(ownLabel(d('Social', 'social', { platform: 'instagram' })), '', 'the kind word a new card starts with is not the person\'s own label');
  assert.equal(ownLabel(d('Reddit posts', 'social')), 'Reddit posts');
  // The platform the words named stays picked, so the new title cannot change it ("Google" + "ads…" would read as Google Ads).
  assert.equal(channelName(asChannel(d('Ads glossary for SEO', 'content'))), 'Google');

  const doc = sanitize({ version: 1, name: 'm', edges: [], nodes: [step('a', { label: 'Instagram reels' }), step('b', { label: 'LinkedIn posts', note: 'Twice a week' }), step('c', { label: 'Meta ads', kind: 'ad' }), step('p', { label: 'Instagram landing', kind: 'page' })] });
  assert.deepEqual(doc.nodes.map((n) => [(n.data as StepData).label, (n.data as StepData).note]),[['Instagram', 'Instagram reels'], ['LinkedIn posts', 'Twice a week'], ['Meta', 'Meta ads'], ['Instagram landing', undefined]]);
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'opening the saved map again moves nothing more');
});

test('sanitize keeps real days, known formats and statuses, and cuts what is too long', () => {
  const posts = [
    { id: 'a', date: '2026-12-16', title: 'Five mistakes', format: 'reel', status: 'draft', body: 'Script', url: 'https://instagram.com/p/x', evil: '<script>' },
    { id: 'a', date: '2026-12-17', title: 'Same id' },
    { date: '2026-12-18', title: 'x'.repeat(200), format: 'hologram', status: 'idea', body: 'y'.repeat(6000), url: 'http://not-https.example' },
    { id: 'gone1', date: '2026-02-30', title: 'No such day' },
    { id: 'gone2', date: '16/12/2026', title: 'Not a day' },
    { id: 'gone3', title: 'No day at all' },
    'junk', null, 7,
  ];
  const doc = sanitize({ version: 1, name: 'm', edges: [], plan: { start: '2026-12-01', days: 30 }, nodes: [step('ig', { posts }), step('none', { posts: 'lots' }), step('empty', { posts: [] })] });
  const kept = dataOf(doc, 'ig').posts!;
  assert.deepEqual(kept[0], { id: 'a', date: '2026-12-16', title: 'Five mistakes', format: 'reel', status: 'draft', body: 'Script', url: 'https://instagram.com/p/x' });
  assert.deepEqual(kept[1], { id: 'ax', date: '2026-12-17', title: 'Same id' }, 'a second post with the same id gets its own');
  assert.equal(kept.length, 3);
  assert.deepEqual([kept[2].title.length, kept[2].body!.length, kept[2].format, kept[2].status, kept[2].url], [140, 5000, undefined, undefined, undefined]);
  assert.equal(dataOf(doc, 'none').posts, undefined);
  assert.equal(dataOf(doc, 'empty').posts, undefined);
  assert.equal(doc.plan?.start, '2026-12-01');
  assert.equal(sanitize({ version: 1, name: 'm', edges: [], nodes: [], plan: { start: 'tomorrow', days: 30 } }).plan?.start, undefined);
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'saving it again changes nothing');
});

test('a calendar holds 400 posts at most, and survives a share link', async () => {
  const many = Array.from({ length: 450 }, (_, i) => ({ id: `p${i}`, date: addDays('2026-01-01', i % 300), title: `Post ${i}` }));
  assert.equal(cleanPosts(many)!.length, 400);
  const doc = sanitize({ version: 1, name: 'm', edges: [], nodes: [step('ig', { posts: many.slice(0, 12) })] });
  assert.deepEqual(await decodeMap(await encodeMap(doc)), doc);
});

test('days: real ones only, counted in the person\'s own calendar', () => {
  assert.deepEqual(['2026-12-31', '2026-02-29', '2028-02-29', '2026-13-01', '1999-01-01', '2026-1-5', 20261231].map(validDay), ['2026-12-31', undefined, '2028-02-29', undefined, undefined, undefined, undefined]);
  assert.deepEqual([addDays('2026-12-30', 3), addDays('2026-03-01', -1), addDays('2026-10-24', 2)], ['2027-01-02', '2026-02-28', '2026-10-26'], 'across a year, a month and a clock change');
  assert.deepEqual(planWindow({ start: '2026-12-01', days: 30 }), { start: '2026-12-01', last: '2026-12-30' });
  assert.deepEqual(planWindow({ days: 7 }, '2026-12-14'), { start: '2026-12-14', last: '2026-12-20' }, 'no start: the window opens today');
  assert.deepEqual(planWindow({}, '2026-12-14'), { start: '2026-12-14', last: '2027-01-12' }, 'no days: 30');
});

test('the posts in the window are the ones dated from its first day to its last', () => {
  const posts: Post[] = ['2026-11-30', '2026-12-01', '2026-12-15', '2026-12-30', '2026-12-31'].map((date, i) => ({ id: `p${i}`, date, title: date }));
  assert.deepEqual(postsInWindow({ kind: 'social', posts }, { start: '2026-12-01', days: 30 }).map((p) => p.date), ['2026-12-01', '2026-12-15', '2026-12-30']);
  assert.deepEqual(postsInWindow({ kind: 'content', posts }, { days: 2 }, '2026-12-30').map((p) => p.date), ['2026-12-30', '2026-12-31']);
  assert.deepEqual(postsInWindow({ kind: 'social' }, { start: '2026-12-01' }), []);
});

test('posts and the calendar belong to the organic channels: a paid one has neither', () => {
  assert.deepEqual((['ad', 'social', 'content', 'email', 'page', 'community'] as Kind[]).map(hasCalendar), [false, true, true, false, false, false]);
  const posts = dated('2026-12-10', '2026-12-16');
  assert.deepEqual(postsOf({ kind: 'social', posts }), posts);
  assert.deepEqual(postsOf({ kind: 'ad', posts }), [], 'posts saved on an ad are not read');
  assert.deepEqual(postsInWindow({ kind: 'ad', posts }, WIN), []);
  assert.equal(budgetLine({ reach: { budget: 1500 } }, { currency: '$', days: 14 }), '$1,500 over 14 days');
  assert.equal(budgetLine({ reach: { budget: 0 } }), '€0.00 over 30 days', 'a typed zero is a typed number');
  assert.equal(budgetLine({ reach: { cpm: 9 } }), '', 'no budget typed: nothing is shown, never a made-up figure');
  assert.equal(budgetLine({}), '');
  // The card is laid out as tall as it will be: an organic channel's posts chip is its footer's state (no row of its own); a paid one's budget is a chip row, once typed.
  const [organic, paid, funded] = [node('a', 'social'), node('a', 'ad'), node('a', 'ad', { reach: { budget: 500 } })].map(estimateHeight);
  assert.deepEqual([organic - paid, funded - paid], [0, 32]);
});

test('posts a map already has on a paid card are kept in the file, and nothing reads them', async () => {
  const old = { id: 'm', date: '2026-12-02', title: 'Creative A', format: 'ad', status: 'out' };
  const raw = { version: 1, name: 'm', plan: WIN, edges: [{ source: 'meta', target: 'g' }], nodes: [step('meta', { label: 'Meta', kind: 'ad', posts: [old] }), step('g', { kind: 'goal' })] };
  const doc = sanitize(raw);
  assert.deepEqual(dataOf(doc, 'meta').posts, [old], 'opening the map keeps them');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'saving it again changes nothing');
  assert.deepEqual(await decodeMap(await encodeMap(doc)), doc, 'and they survive a share link');
  // The forecast: no views from them, with a budget or without.
  assert.equal(simulate(doc.nodes, doc.edges, { people: 0, days: 30, start: WIN.start }).seen.size, 0, 'posts alone make a paid channel no source');
  const funded = doc.nodes.map((n) => (n.id === 'meta' ? node('meta', 'ad', { ...(n.data as StepData), rate: 0.01, reach: { budget: 500, cpm: 10 } }) : n));
  assert.equal(simulate(funded, doc.edges, { people: 0, days: 30, start: WIN.start }).seen.get('meta'), 50000, 'its budget counts, the posts add nothing');
  // Claude is not offered them: not in the plan in words, not to write, not to plan.
  assert.doesNotMatch(planLines(doc).lines.join('\n'), /Editorial calendar|Creative A/);
  assert.throws(() => postRequest(doc, 'meta', 'm'), /That post is gone/);
  assert.throws(() => postsRequest(doc, 'meta'), /Meta is a paid channel: it has a budget in the Plan, not a calendar\. Posts go on an organic channel\.$/);
  // Made organic again, the card has its posts back.
  assert.deepEqual(postsOf({ ...dataOf(doc, 'meta'), kind: 'social' }), [old]);
});

test('posts laid on a calendar: a known id changes that post, the rest are added', () => {
  const have: Post[] = [{ id: 'a', date: '2026-12-16', title: 'Five mistakes', format: 'reel', body: 'Script' }];
  const out = mergePosts(have, [
    { id: 'a', status: 'ready' },
    { date: '2026-12-18', title: 'Behind the scenes', format: 'story' },
    { id: 'mine', date: '2026-12-20', title: 'Client question', format: 'carousel' },
    { date: 'soon', title: 'No day' },
  ]);
  assert.deepEqual([out.added, out.updated, out.skipped], [2, 1, 1]);
  assert.deepEqual(out.posts[0], { id: 'a', date: '2026-12-16', title: 'Five mistakes', format: 'reel', status: 'ready', body: 'Script' }, 'only the fields given change');
  assert.deepEqual([out.posts[1].date, out.posts[1].title, out.posts[1].format], ['2026-12-18', 'Behind the scenes', 'story']);
  assert.match(out.posts[1].id, /^[\w-]{8}$/, 'a new post gets an id');
  assert.equal(out.posts[2].id, 'mine');
  assert.deepEqual(have, [{ id: 'a', date: '2026-12-16', title: 'Five mistakes', format: 'reel', body: 'Script' }], 'the list given is not changed');
  const full = Array.from({ length: 400 }, (_, i) => ({ id: `p${i}`, date: '2026-12-16', title: '' }));
  assert.deepEqual(mergePosts(full, [{ date: '2026-12-17', title: 'One too many' }, { id: 'p3', title: 'Renamed' }]).skipped, 1, 'the 401st is skipped; a change still lands');
});

test('a month shows whole weeks, Monday first', () => {
  const dec = monthDays('2026-12-01');
  assert.deepEqual([dec[0], dec[1], dec.at(-1), dec.length], ['2026-11-30', '2026-12-01', '2027-01-03', 35]);
  assert.deepEqual([monthDays('2027-02-01')[0], monthDays('2027-02-01').length], ['2027-02-01', 28], 'February 2027 starts on a Monday and fills four weeks');
  assert.equal(monthDays('2026-08-01').length, 42, 'a month across six weeks');
});

test('a calendar in a few words, for the card', () => {
  const posts = dated('2026-12-10', '2026-12-22', '2026-12-16');
  assert.equal(postsLine(posts, '2026-12-14'), '3 posts · next Wed 16', 'the first post from today on, whatever their order');
  assert.equal(postsLine(posts, '2026-12-16'), '3 posts · next Wed 16', 'today counts');
  assert.equal(postsLine(posts, '2026-12-23'), '3 posts', 'nothing ahead');
  assert.equal(postsLine(dated('2026-12-15'), '2026-12-14'), '1 post · next Tue 15');
  assert.equal(postsLine([], '2026-12-14'), 'No posts yet');
  assert.equal(postsLine(undefined, '2026-12-14'), 'No posts yet');
  // With the plan's window: posts before it are on the calendar but not counted, and the line says how many are in it.
  const early = dated('2026-12-08', '2026-12-12');
  assert.equal(postsLine(early, '2026-12-14', { start: '2026-12-15', days: 30 }), '2 posts · 0 in the window');
  assert.equal(postsLine(posts, '2026-12-14', { start: '2026-12-15', days: 30 }), '3 posts · 2 in the window');
  assert.equal(postsLine(posts, '2026-12-14', { start: '2026-12-01', days: 30 }), '3 posts · next Wed 16', 'all inside: as before');
  assert.equal(postsInWindow({ kind: 'social', posts: early }, { start: '2026-12-15', days: 30 }).length, 0, 'and the forecast counts none of them');
});

test('the templates and Claude name a channel by its channel', () => {
  for (const t of TEMPLATES) {
    for (const n of t.build().nodes) {
      if (n.type === 'step' && trafficOf(n.data.kind) && platformOf(n.data)) assert.equal(n.data.label, channelName(n.data), `${t.id}: ${n.data.label}`);
    }
  }
  assert.match(mapRequest('a funnel', null).system, /is a channel, never a single post: one node per channel, labelled with the channel's name alone/);
  assert.match(mapRequest('a funnel', null).system, /The single posts go on the calendar of an organic channel \(social, content\), not on the map: never draw one node per post\. A paid channel \(ad\) has no posts and no calendar: it has a budget in the plan\./);
  // Claude named one by its posts all the same: the map opens with the channel's name, and Claude's label kept.
  const doc = toDoc({ name: 'm', description: '', edges: [], nodes: [
    { id: 'a', label: 'Instagram reels', kind: 'social', description: '', platform: 'instagram' },
    { id: 'b', label: 'Meta ads', kind: 'ad', description: 'Cold audiences', platform: 'meta' },
  ] }, []);
  assert.deepEqual(doc.nodes.map((n) => [(n.data as StepData).label, (n.data as StepData).note]), [['Instagram', 'Instagram reels'], ['Meta ads', 'Cold audiences']]);
});

// ---------- The forecast counts the calendar ----------
const WIN = { start: '2026-12-01', days: 30 };
const dated = (...dates: string[]): Post[] => dates.map((date, i) => ({ id: `p${i}`, date, title: `Post ${i}` }));
const node = (id: string, kind: Kind, more: Partial<StepData> = {}): StepNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'pink', ...more } });
const IN_AND_OUT = dated('2026-11-30', '2026-12-01', '2026-12-10', '2026-12-30', '2026-12-31'); // three inside the window

test('the posts in the window feed the forecast, and a typed number wins', () => {
  const ig = node('ig', 'social', { platform: 'instagram', rate: 0.02, reach: { views: 1000 }, posts: IN_AND_OUT });
  const fromCalendar = reachOf(ig, 'all', WIN);
  assert.deepEqual([fromCalendar.calendar, fromCalendar.views, fromCalendar.clicks], [3, 3000, 60], 'three posts inside the window x 1,000 views each');
  assert.equal(reachOf(ig, 'all', { start: '2026-12-25', days: 30 }).views, 2000, 'the window moves: two of them are inside it now');
  const typed = reachOf(node('ig', 'social', { ...ig.data, reach: { views: 1000, posts: 10 } }), 'all', WIN);
  assert.deepEqual([typed.calendar, typed.views], [3, 10000], 'the person typed 10 posts: their number, with the calendar\'s count still told');
  // The published views per post, picked by the followers, count the calendar too.
  assert.equal(reachOf(node('ig', 'social', { platform: 'instagram', reach: { followers: 12000 }, posts: IN_AND_OUT }), 'all', WIN).views, 3 * 3225);
});

test('with no post on the calendar nothing changes', () => {
  for (const data of [{ reach: { posts: 12, views: 500 } }, { reach: { views: 800 } }, { reach: { budget: 400, cpm: 10 } }, {}] as Partial<StepData>[]) {
    for (const kind of ['social', 'ad'] as Kind[]) {
      const { calendar, ...now } = reachOf(node('x', kind, { rate: 0.05, ...data }), 'all', WIN);
      const { calendar: _, ...empty } = reachOf(node('x', kind, { rate: 0.05, ...data, posts: [] }));
      assert.equal(calendar, 0);
      assert.deepEqual(now, empty);
    }
  }
  // Posts outside the window count for nothing: a channel that reaches 800 people once still does.
  assert.equal(reachOf(node('x', 'social', { reach: { views: 800 }, posts: dated('2027-03-01') }), 'all', WIN).views, 800);
});

test('an ad is planned by its budget: posts saved on it add no views', () => {
  const ad = (posts?: Post[]) => reachOf(node('meta', 'ad', { platform: 'meta', rate: 0.01, reach: { budget: 500, cpm: 10 }, posts }), 'all', WIN);
  assert.deepEqual([ad(IN_AND_OUT).calendar, ad(IN_AND_OUT).views], [0, 50000]);
  assert.equal(ad(IN_AND_OUT).views, ad().views);
});

test('the simulation and the plan in words count the calendar inside the plan\'s window', () => {
  const nodes: AppNode[] = [node('s', 'start'), node('ig', 'social', { label: 'Instagram', rate: 0.02, reach: { views: 1000 }, posts: IN_AND_OUT }), node('g', 'goal')];
  const edges = [makeEdge({ source: 's', target: 'ig' }), makeEdge({ source: 'ig', target: 'g' })];
  const r = simulate(nodes, edges, { people: 0, days: 30, start: '2026-12-01' });
  assert.deepEqual([r.seen.get('ig'), r.clicks.get('ig')], [3000, 60]);
  assert.equal(forecast(r, nodes).rows[0].views, 3000);
  assert.equal(simulate(nodes, edges, { people: 0, days: 5, start: '2026-12-01' }).seen.get('ig'), 1000, 'a window of five days holds one of them');
  const text = planLines({ version: 1, name: 'm', plan: WIN, nodes, edges }).lines.join('\n');
  assert.match(text, /- Instagram \(social on Instagram\): posts 3 \(on its calendar, inside the window\); views per post 1,000 \(yours\); views 3,000; click rate 2% \(yours\); clicks 60;/);
  const own = nodes.map((n) => (n.id === 'ig' ? node('ig', 'social', { ...(n.data as StepData), reach: { views: 1000, posts: 8 } }) : n));
  assert.match(planLines({ version: 1, name: 'm', plan: WIN, nodes: own, edges }).lines.join('\n'), /posts 8 \(yours; its calendar has 3 inside the window\); views per post 1,000 \(yours\); views 8,000;/);
});

// ---------- Claude in the calendar ----------
const CAL: MapDoc = {
  version: 1, name: 'Law firm intake', description: 'From a post to a booked call.', goal: 'Booked first calls', topic: 'Contracts for freelancers',
  plan: { audience: 'Freelancers in Italy', niche: 'legal', days: 30, start: '2026-12-01', target: 40, strategy: 'Teach first.' },
  nodes: [
    node('s', 'start'),
    node('ig', 'social', { label: 'Instagram', note: 'Reels that teach one clause at a time', posts: [
      { id: 'a', date: '2026-12-10', title: 'Three clauses every contract needs', format: 'carousel', body: 'Old draft.' },
      { id: 'b', date: '2026-12-16', title: '', format: 'reel' },
      { id: 'c', date: '2027-02-01', title: 'Far away' },
    ] }),
    node('lp', 'page', { label: 'Landing page' }),
  ],
  edges: [makeEdge({ source: 's', target: 'ig' }), makeEdge({ source: 'ig', target: 'lp' })],
};

test('writing a post: Claude gets the goal, the topic, the audience and the channel, and is told to invent nothing', () => {
  const req = postRequest(CAL, 'ig', 'b', 'Keep it under 30 seconds');
  assert.match(req.system, /Never invent prices, numbers, results, client names or testimonials/);
  for (const part of [
    /Goal of the whole journey: Booked first calls/, /Topic: Contracts for freelancers/, /Audience: Freelancers in Italy/, /Niche: Legal/,
    /The channel: Instagram, organic social\. What it is for: Reels that teach one clause at a time/, /From this channel people go to: Landing page\./,
    /The post: a reel, going out on 2026-12-16\. It has no hook yet\./, /Around it on the calendar \(do not repeat them\):\n- 2026-12-10 carousel: Three clauses every contract needs/,
    /Format: a line "Hook: …"/, /Instruction: Keep it under 30 seconds$/,
  ]) assert.match(req.prompt, part);
  assert.doesNotMatch(req.prompt, /Far away/, 'a post months away is not around it');
  assert.equal(req.schema, undefined, 'a post is text, streamed');
  const improve = postRequest(CAL, 'ig', 'a').prompt;
  assert.match(improve, /Its hook: "Three clauses every contract needs"/);
  assert.match(improve, /Current draft, to improve:\nOld draft\./);
  assert.match(improve, /the hook is given/);
  assert.throws(() => postRequest(CAL, 'ig', 'gone'), /That post is gone/);
});

test('Keep reads Claude back into the post: the hook only where there was none', () => {
  const answer = 'Hook: "A handshake deal still binds you."\n\nMost freelancers think no paper means no contract.\n- Save the messages';
  const body = 'Most freelancers think no paper means no contract.\n- Save the messages';
  assert.deepEqual(parsePost({ id: 'b', date: '2026-12-16', title: '' }, answer), { title: 'A handshake deal still binds you.', body });
  assert.deepEqual(parsePost({ id: 'a', date: '2026-12-10', title: 'Mine' }, answer), { body }, 'the person\'s own title is never written over');
  assert.deepEqual(parsePost({ id: 'a', date: '2026-12-10', title: 'Mine' }, 'Just the caption.'), { body: 'Just the caption.' });
  assert.deepEqual(parsePost({ id: 'a', date: '2026-12-10', title: '' }, '  '), {}, 'an empty answer changes nothing');
  // A quote inside the hook is not a wrapper (this came from the real Claude): it stays whole.
  assert.equal(parsePost({ id: 'a', date: '2026-12-10', title: '' }, 'Hook: "Just one small change?" That message can cost you a week.\n\nText.').title, '"Just one small change?" That message can cost you a week.');
  const long = parsePost({ id: 'a', date: '2026-12-10', title: '' }, `Hook: ${'x'.repeat(300)}\n\n${'y'.repeat(6000)}`);
  assert.deepEqual([long.title!.length, long.body!.length], [140, 5000]);
});

test('planning posts: Claude gets the window, the target and what is already there; only real days inside the window come back', () => {
  const req = postsRequest(CAL, 'ig');
  assert.match(req.system, /Never invent a result, a number, a price, a client name or a testimonial, and promise no outcome/);
  for (const part of [
    /Target: 40 people reach the goal in 30 days/, /Audience: Freelancers in Italy/, /Niche: Legal/, /The plan's strategy:\nTeach first\./,
    /The window: 2026-12-01 to 2026-12-30 \(30 days\)\. Every date must be inside it\./, /The plan sets no number of posts for this channel/,
    /Already on the calendar in the window:\n- 2026-12-10 carousel: Three clauses every contract needs\n- 2026-12-16 reel: \(no title yet\)\n\n/,
    /Formats to choose from: reel, carousel, image, text, video, story, thread, article, ad\./,
  ]) assert.match(req.prompt, part);
  assert.ok(req.schema, 'the schedule comes back as data');
  const typed = { ...CAL, nodes: CAL.nodes.map((n) => (n.id === 'ig' ? node('ig', 'social', { ...(n.data as StepData), reach: { posts: 12 } }) : n)) };
  assert.match(postsRequest(typed, 'ig').prompt, /The plan counts 12 posts for this channel in the window\./);
  assert.match(postsRequest({ ...CAL, plan: { days: 7 } }, 'ig', '2026-12-14').prompt, /The window: 2026-12-14 to 2026-12-20 \(7 days\)\. Every date must be inside it\.\n/, 'no start: the window opens today');
  assert.match(postsRequest(CAL, 'ig', '2026-12-14').prompt, /Every date must be inside it\. Today is 2026-12-14: the days before it are gone, plan from today on\./, 'part of the window is behind: Claude plans what is left');
  assert.doesNotMatch(postsRequest(CAL, 'ig', '2027-03-01').prompt, /Today is/, 'a window in the past or the future is planned whole');
  assert.throws(() => postsRequest(CAL, 'lp'), /Pick an organic channel first: a social or content step\./);
  assert.doesNotMatch(req.system, /paid|ad creative/i, 'only an organic channel is planned');

  const win = { start: '2026-12-01', last: '2026-12-30' };
  const out = toPosts({ text: '', structured: { posts: [
    { date: '2026-12-20', title: 'Second', format: 'reel', status: 'out', body: 'sneaked in', url: 'https://x.example', id: 'a' },
    { date: '2026-12-05', title: 'First', format: 'hologram' },
    { date: '2027-01-15', title: 'Outside the window', format: 'reel' },
    { date: '2026-12-32', title: 'No such day', format: 'reel' },
    { date: '2026-12-06', title: '  ', format: 'reel' }, 'junk', null,
  ] } }, win);
  assert.deepEqual(out.map(({ id: _, ...p }) => p), [{ date: '2026-12-05', title: 'First' }, { date: '2026-12-20', title: 'Second', format: 'reel' }], 'in day order; nothing but the day, the title and a known format');
  assert.ok(out.every((p) => /^[\w-]{8}$/.test(p.id)) && out[0].id !== out[1].id, 'each gets an id of its own');
  assert.deepEqual(toPosts({ text: 'Here it is: {"posts":[{"date":"2026-12-07","title":"From the text","format":"story"}]} Done.' }, win).map((p) => p.title), ['From the text']);
  assert.deepEqual(toPosts({ text: 'no schedule here' }, win), []);
});

// ---------- The calendar for Claude outside the app: the plan in words, Copy as prompt, the MCP server ----------
test('the plan in words lists each channel\'s posts inside the window, with their ids', () => {
  const text = planLines(CAL).lines.join('\n');
  assert.match(text, /\n\nEditorial calendar, the posts inside the window \(2026-12-01 to 2026-12-30\):\n- Instagram \(organic\) \[ig\]: 2 inside the window, 3 on its calendar in all\n {2}- 2026-12-10 carousel: Three clauses every contract needs \[a\]\n {2}- 2026-12-16 reel: \(no title yet\) \[b\]\n/);
  assert.doesNotMatch(text, /Far away/, 'a post outside the window is counted, not listed');
  assert.match(strategyRequest(CAL).prompt, /Editorial calendar, the posts inside the window/, 'the strategy draft sees the rhythm');
  assert.doesNotMatch(planLines({ ...CAL, nodes: CAL.nodes.map((n) => (n.id === 'ig' ? node('ig', 'social', { label: 'Instagram' }) : n)) }).lines.join('\n'), /Editorial calendar/, 'no post anywhere: no calendar section');
});

const META_POST: Post = { id: 'm', date: '2026-12-02', title: 'Creative A', format: 'ad', status: 'out' };
/** The same map with a paid channel that still carries a post from when ads had a calendar. */
const WITH_META: MapDoc = { ...CAL, nodes: [...CAL.nodes, node('meta', 'ad', { label: 'Meta', posts: [META_POST] })] };

test('Copy as prompt lists, per organic channel, its posts with their dates', () => {
  const p = toPrompt(WITH_META, feedOrder(WITH_META.nodes, WITH_META.edges))!;
  assert.match(p, /- Instagram \(social on Instagram\): Reels that teach one clause at a time\n {2}Its posts, by the day they go out \(organic traffic\):\n {2}- 2026-12-10 carousel: Three clauses every contract needs\n {2}- 2026-12-16 reel: \(no title yet\)\n {2}- 2027-02-01: Far away\n/);
  assert.match(p, /- Meta \(ad on Meta\)\n/);
  assert.doesNotMatch(p, /Creative A|paid traffic/, 'a paid channel lists no posts');
});

test('MCP: plan_posts adds posts to an organic channel and changes one by its id; update_step replaces the calendar; get_map lists it; a paid channel is refused', async () => {
  // The server only ever reads and writes the folder it is given here: a fresh one.
  const home = mkdtempSync(join(tmpdir(), 'funnelplan-test-'));
  writeFileSync(join(home, 'map.json'), JSON.stringify({ rev: 1, by: 'app', doc: WITH_META }));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server/mcp.ts', import.meta.url))], { env: { ...process.env, FUNNELPLAN_HOME: home }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map<number, (r: { result?: { content: { text: string }[]; isError?: boolean; tools?: { name: string }[] } }) => void>();
  let buf = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); waiting.get(m.id)?.(m); }
  });
  let seq = 0;
  const rpc = (method: string, params: object) => new Promise<{ content: { text: string }[]; isError?: boolean; tools?: { name: string }[] }>((ok) => {
    const id = ++seq;
    waiting.set(id, (m) => ok(m.result!));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const call = async (name: string, args: object) => { const r = await rpc('tools/call', { name, arguments: args }); return { text: r.content[0].text, error: !!r.isError }; };
  const stored = (id = 'ig') => (sanitize(JSON.parse(readFileSync(join(home, 'map.json'), 'utf8')).doc).nodes.find((n) => n.id === id)!.data as StepData).posts ?? [];
  try {
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    assert.ok((await rpc('tools/list', {})).tools!.some((t) => t.name === 'plan_posts'));

    const added = await call('plan_posts', { step: 'ig', posts: [
      { date: '2026-12-18', title: 'How a first call works', format: 'reel' },
      { id: 'b', title: 'Five mistakes in a non-compete clause', status: 'draft' },
    ] });
    assert.equal(added.error, false, added.text);
    assert.match(added.text, /^1 post added and 1 changed on the calendar of "Instagram": 4 in all\./);
    assert.match(added.text, /Editorial calendar, the posts inside the window \(2026-12-01 to 2026-12-30\):\n- Instagram \(organic\) \[ig\]: 3 inside the window, 4 on its calendar in all/);
    const posts = stored();
    assert.deepEqual(posts.find((p) => p.id === 'b'), { id: 'b', date: '2026-12-16', title: 'Five mistakes in a non-compete clause', format: 'reel', status: 'draft' }, 'changed by its id, only in the fields given');
    assert.deepEqual(posts.find((p) => p.title === 'How a first call works')?.date, '2026-12-18');
    assert.equal(posts.length, 4);

    const map = await call('get_map', {});
    assert.match(map.text, /social on Instagram: Instagram \(Reels that teach one clause at a time\), no content yet, a channel \(organic\) with 4 posts on its calendar/);
    assert.match(map.text, / {2}- 2026-12-16 reel: Five mistakes in a non-compete clause \(draft\) \[b\]\n {2}- 2026-12-18 reel: How a first call works \[/);

    // Nothing half done: a post with no real day changes nothing; a step that is no channel has no calendar.
    const bad = await call('plan_posts', { step: 'ig', posts: [{ date: '2026-12-20', title: 'Fine' }, { date: '2026-02-30', title: 'No such day' }] });
    assert.deepEqual([bad.error, stored().length], [true, 4], bad.text);
    assert.match(bad.text, /1 of the posts had no real day/);
    assert.match((await call('plan_posts', { step: 'lp', posts: [{ date: '2026-12-20', title: 'On a page' }] })).text, /only an organic channel \(a social or content step\) has a calendar/);

    // A paid channel has a budget, not a calendar: both ways in are refused in a plain sentence, and what the file holds is left alone.
    assert.match(map.text, /ad on Meta: Meta, no content yet, a channel \(paid\): a budget, no calendar/);
    assert.doesNotMatch(map.text, /Creative A/, 'posts saved on a paid card are not offered');
    for (const refused of [await call('plan_posts', { step: 'meta', posts: [{ date: '2026-12-20', title: 'An ad creative' }] }), await call('update_step', { id: 'meta', posts: [{ date: '2026-12-20', title: 'An ad creative' }] })]) {
      assert.equal(refused.error, true);
      assert.match(refused.text, /^"Meta" is a paid channel \(an ad step\): it has a budget, not a calendar, so nothing was changed\. Set its budget with update_step \(reach\.budget\); posts go on an organic channel \(a social or content step\)\./);
    }
    assert.deepEqual(stored('meta'), [META_POST], 'kept, not shown');
    // What an old map left on a paid card can be cleared, and only that: an empty replace.
    const cleared = await call('update_step', { id: 'meta', posts: [] });
    assert.notEqual(cleared.error, true, cleared.text);
    assert.deepEqual(stored('meta'), [], 'an empty replace clears the leftovers');

    const replaced = await call('update_step', { id: 'ig', posts: [{ date: '2026-12-03', title: 'Only this one', format: 'story' }] });
    assert.equal(replaced.error, false, replaced.text);
    assert.deepEqual(stored().map(({ id: _, ...p }) => p), [{ date: '2026-12-03', title: 'Only this one', format: 'story' }], 'update_step replaces the whole calendar');
    await call('update_step', { id: 'ig', posts: [] });
    assert.deepEqual(stored(), [], '[] removes every post');
  } finally {
    child.kill();
    rmSync(home, { recursive: true, force: true });
  }
});
