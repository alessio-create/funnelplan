import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, asChannel, channelName, cleanPosts, mergePosts, ownLabel, planWindow, postsInWindow, sanitize, trafficOf, validDay,
  type Kind, type Post, type StepData,
} from './model.ts';
import { decodeMap, encodeMap } from './share.ts';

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
  assert.deepEqual(postsInWindow({ posts }, { start: '2026-12-01', days: 30 }).map((p) => p.date), ['2026-12-01', '2026-12-15', '2026-12-30']);
  assert.deepEqual(postsInWindow({ posts }, { days: 2 }, '2026-12-30').map((p) => p.date), ['2026-12-30', '2026-12-31']);
  assert.deepEqual(postsInWindow({}, { start: '2026-12-01' }), []);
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
