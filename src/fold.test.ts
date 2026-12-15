import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POST, withPostRows, arrange, channelBoxes, feedOrder, folded, freeSpot, planSite, siteBoxes, sizeOf, untangle } from './flow.ts';
import { buildSite } from './library.ts';
import { foldNote, foldedAway, makeEdge, sanitize, siteFolds, treeLinks, withFold, type AppEdge, type AppNode, type StepData, type StepNode } from './model.ts';
import { toPrompt } from './prompt.ts';

const step = (id: string, extra: Partial<StepData> = {}, at = { x: 0, y: 0 }): AppNode => ({ id, type: 'step', position: at, data: { label: id, kind: 'page', color: 'yellow', ...extra } });
const page = (id: string, parent?: string, extra: Partial<StepData> = {}, at = { x: 0, y: 0 }) => step(id, { ...extra, page: { site: 'home', parent, ...extra.page } }, at);
const arrow = (source: string, target: string, dashed = false) => makeEdge({ id: `${source}-${target}`, source, target, dashed });
const data = (nodes: AppNode[], id: string) => (nodes.find((n) => n.id === id) as StepNode).data;
const hidden = (nodes: AppNode[]) => nodes.filter((n) => n.hidden).map((n) => n.id).sort();
const unfold = (nodes: AppNode[]) => nodes.map((n) => (n.id === 'home' && n.type === 'step' ? { ...n, data: withFold(n.data, false) } : n));
const overlaps = (nodes: AppNode[]) => {
  const on = nodes.filter((n) => !n.hidden && n.type === 'step');
  return on.flatMap((a, i) => on.slice(i + 1).filter((b) => {
    const p = sizeOf(a), q = sizeOf(b);
    return a.position.x < b.position.x + q.w && b.position.x < a.position.x + p.w && a.position.y < b.position.y + q.h && b.position.y < a.position.y + p.h;
  }).map((b) => `${a.id} on ${b.id}`));
};

/**
 * An ad leads to the home of a site of seven pages, and the form after it is no page of the site. In the site: pricing
 * (an arrow leaves it), blog with a post under it and a comment page under the post, about (marked to stay), and legal,
 * which a dashed loop comes back to.
 */
const site = (fold = true): { nodes: AppNode[]; edges: AppEdge[] } => ({
  nodes: [
    step('ad', { kind: 'ad', color: 'blue' }, { x: -400, y: 0 }),
    step('home', { site: { fold: fold || undefined, project: 'website' } }, { x: 0, y: 0 }),
    page('pricing', undefined, {}, { x: 0, y: 300 }),
    page('blog', undefined, {}, { x: 300, y: 300 }),
    page('post', 'blog', {}, { x: 300, y: 600 }),
    page('comment', 'post', {}, { x: 300, y: 900 }),
    page('about', undefined, { page: { keep: true } }, { x: 600, y: 300 }),
    page('legal', undefined, {}, { x: 900, y: 300 }),
    step('form', { kind: 'form' }, { x: 400, y: 0 }),
  ],
  edges: [arrow('ad', 'home'), arrow('home', 'form'), arrow('pricing', 'form'), arrow('form', 'legal', true)],
});

test('a folded site keeps its entry page, the pages an arrow touches and the pages marked to stay', () => {
  const { nodes, edges } = site();
  assert.deepEqual(siteFolds(nodes, edges), [{ id: 'home', pages: 7, side: ['blog', 'post', 'comment'], folded: true }]);
  assert.deepEqual([...foldedAway(nodes, edges)], ['blog', 'post', 'comment'], 'pricing (an arrow out), legal (a dashed loop in) and about (kept) stay');
  assert.deepEqual([...foldedAway(site(false).nodes, edges)], [], 'not folded: nothing is off the map');
  assert.deepEqual(siteFolds(site(false).nodes, edges)[0].side, ['blog', 'post', 'comment'], 'and it still knows what folding would take off');
  // An arrow to a page deep in the tree shows that page alone: the pages above it stay off.
  assert.deepEqual([...foldedAway(nodes, [...edges, arrow('ad', 'comment')])], ['blog', 'post']);
  // Whatever leads to a page selects it: it shows while it is the one picked, and the fold stays.
  assert.deepEqual([...foldedAway(nodes.map((n) => (n.id === 'post' ? { ...n, selected: true } : n)), edges)], ['blog', 'comment']);
  // A site whose pages are all main ones has nothing to fold.
  const all = [...edges, arrow('home', 'blog'), arrow('blog', 'post'), arrow('post', 'comment')];
  assert.deepEqual(siteFolds(nodes, all)[0].side, []);
  // A page on its own is no site.
  assert.deepEqual(siteFolds([step('lone', { site: { fold: true } })], []), []);
});

test('folded marks the pages off the map, and marks nothing twice', () => {
  const { nodes, edges } = site();
  const on = folded(nodes, edges);
  assert.deepEqual(hidden(on), ['blog', 'comment', 'post']);
  assert.equal(folded(on, edges), on, 'the same array when nothing changes');
  assert.equal(folded(site(false).nodes, edges).some((n) => n.hidden), false);
  assert.equal(on.find((n) => n.id === 'home')!.position, nodes.find((n) => n.id === 'home')!.position, 'no card moves when a site folds');
});

test('on the map a page that shows under a hidden one hangs from the nearest page above it that shows', () => {
  const { nodes, edges } = site();
  const deep = [...edges, arrow('ad', 'comment')];
  const on = folded(nodes, deep);
  const pairs = (list: { source: string; target: string }[]) => list.map((l) => `${l.source}>${l.target}`).sort();
  assert.deepEqual(pairs(treeLinks(on, deep, true)), ['home>about', 'home>comment', 'home>legal', 'home>pricing'], 'blog and post are off the map: comment hangs from the home');
  assert.deepEqual(pairs(treeLinks(on, deep)), ['blog>post', 'home>about', 'home>blog', 'home>legal', 'home>pricing', 'post>comment'], 'the site itself keeps its tree: the site board draws all of it');
  // One step up is enough when that page shows.
  const post = folded(nodes, [...edges, arrow('ad', 'comment'), arrow('ad', 'blog')]);
  assert.ok(pairs(treeLinks(post, [], true)).includes('blog>comment'));
  // No tree line where an arrow already joins the two.
  assert.equal(pairs(treeLinks(on, [...deep, arrow('home', 'comment')], true)).includes('home>comment'), false);
});

test('the frame of a folded site wraps the pages that show and still counts them all', () => {
  const { nodes, edges } = site();
  const [open] = siteBoxes(nodes);
  const [box] = siteBoxes(folded(nodes, edges));
  assert.deepEqual([open.pages, open.shown, box.pages, box.shown], [7, 7, 7, 4]);
  assert.ok(open.y + open.h > 900, 'unfolded, the frame reaches the comment page');
  assert.ok(box.y + box.h < 600, 'folded, it ends under the first row');
  assert.equal(box.x + box.w, open.x + open.w, 'legal, at the right end, still shows');
  // Folded to its entry page alone, the site still has its frame: that is where the way back is.
  const alone = folded(nodes.map((n) => (n.id === 'about' ? step('about', { page: { site: 'home' } }, n.position) : n)), [arrow('ad', 'home')]);
  assert.deepEqual(siteBoxes(alone).map((b) => [b.shown, b.w]), [[1, sizeOf(alone[1]).w + 28]]);
});

test('a hidden page is in nobody\'s way: a new card, the untangling and the channel frames ignore it', () => {
  const { nodes, edges } = site();
  const on = folded(nodes, edges);
  assert.deepEqual(freeSpot(on, { x: 300, y: 600 }), { x: 300, y: 600 }, 'where the post page sits, hidden, a new card is free to go');
  assert.notDeepEqual(freeSpot(nodes, { x: 300, y: 600 }), { x: 300, y: 600 }, 'unfolded, that place is taken');
  // A card put where a hidden page sits is not pushed off it, and the hidden page stays where it was.
  const put = [...on, step('mine', { kind: 'email', color: 'blue' }, { x: 300, y: 600 })];
  const calm = untangle(put);
  assert.deepEqual(calm.map((n) => n.position), put.map((n) => n.position));
  // Two channels with a hidden page between them share a frame, as if it were not there.
  const organic = [...on, step('ig', { kind: 'social', color: 'pink' }, { x: 300, y: 480 }), step('yt', { kind: 'content', color: 'gray' }, { x: 300, y: 800 })];
  const frames = (list: AppNode[]) => channelBoxes(list).filter((b) => b.traffic === 'Organic').length;
  assert.equal(frames(organic), 1);
  assert.equal(frames(organic.map((n) => ({ ...n, hidden: false }) as AppNode)), 2, 'shown, the page between them splits the frame');
});

test('unfolding puts nothing on top of anything: the pages that come back move, the cards placed meanwhile do not', () => {
  const { nodes, edges } = site();
  const on = folded(nodes, edges);
  const mine = step('mine', { kind: 'email', color: 'blue' }, { x: 310, y: 590 });
  const also = step('also', { kind: 'email', color: 'blue' }, { x: 290, y: 880 });
  const open = folded(unfold([...on, mine, also]), edges);
  assert.deepEqual(hidden(open), []);
  assert.deepEqual(overlaps(open), []);
  for (const id of ['mine', 'also', 'home', 'pricing', 'about', 'legal', 'ad', 'form']) assert.deepEqual(open.find((n) => n.id === id)!.position, [...on, mine, also].find((n) => n.id === id)!.position, `${id} stays`);
  assert.deepEqual(open.find((n) => n.id === 'blog')!.position, { x: 300, y: 300 }, 'a page with nothing on it comes back where it was');
  assert.notDeepEqual(open.find((n) => n.id === 'post')!.position, { x: 300, y: 600 });
  // Two pages that come back onto each other part too.
  const stacked = folded(unfold(on.map((n) => (n.id === 'comment' ? { ...n, position: { x: 300, y: 600 } } : n))), edges);
  assert.deepEqual(overlaps(stacked), []);
  // One page that comes back alone (an arrow drawn to it) moves the same way.
  const one = folded([...on, mine], [...edges, arrow('ad', 'post')]);
  assert.deepEqual(hidden(one), ['blog', 'comment']);
  assert.deepEqual(overlaps(one), []);
  assert.deepEqual(one.find((n) => n.id === 'mine')!.position, mine.position);
});

test('fold and keep are saved with the map: they survive a round trip, and anything else is dropped', () => {
  const { nodes, edges } = site();
  const d = sanitize({ version: 1, name: 'm', nodes: folded(nodes, edges), edges });
  assert.equal(data(d.nodes, 'home').site!.fold, true);
  assert.equal(data(d.nodes, 'about').page!.keep, true);
  assert.equal(d.nodes.some((n) => 'hidden' in n), false, 'what is off the map is worked out, never stored');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(d))), d);
  assert.deepEqual(hidden(folded(d.nodes, d.edges)), ['blog', 'comment', 'post'], 'and it folds the same way when opened again');
  // Unknown values go; a fold on a page that is no home goes; a mark to stay on a page of no site goes.
  const odd = sanitize({ version: 1, name: 'm', edges: [], nodes: [
    step('home', { site: { fold: 'yes' } as never }),
    step('a', { page: { site: 'home', keep: 1 } as never, site: { fold: true } }),
    step('lone', { page: { keep: true, kind: 'landing' } }),
  ] });
  assert.equal(data(odd.nodes, 'home').site, undefined);
  assert.deepEqual(data(odd.nodes, 'a').page, { site: 'home' });
  assert.equal(data(odd.nodes, 'a').site, undefined);
  assert.deepEqual(data(odd.nodes, 'lone').page, { kind: 'landing' });
  // A map saved before sites could fold loads as it was.
  const old = sanitize({ version: 1, name: 'm', nodes: site(false).nodes.map((n) => (n.id === 'about' ? step('about', { page: { site: 'home' } }) : n)), edges });
  assert.equal(JSON.stringify(old).includes('fold') || JSON.stringify(old).includes('keep'), false);
  assert.deepEqual(withFold(withFold(data(old.nodes, 'home'), true), false), data(old.nodes, 'home'), 'folding and unfolding leaves the home as it was');
  assert.equal(withFold({ label: 'x', kind: 'page', color: 'yellow', site: { fold: true } }, false).site, undefined);
});

test('Claude and the build prompt are told a site is folded, and still get every page', () => {
  const { nodes, edges } = site();
  assert.match(foldNote(nodes, edges), /"home" shows 4 of its 7 pages .* No page is missing/);
  assert.equal(foldNote(site(false).nodes, edges), '');
  assert.equal(foldNote(nodes, [...edges, arrow('home', 'blog'), arrow('blog', 'post'), arrow('post', 'comment')]), '', 'folded with nothing off the map: nothing to say');
  const prompt = toPrompt({ version: 1, name: 'm', nodes, edges }, feedOrder(nodes, edges))!;
  assert.ok(prompt.includes(foldNote(nodes, edges)));
  for (const id of ['blog', 'post', 'comment']) assert.ok(prompt.includes(`. ${id}\n`), `${id} is still a page to build`);
  assert.equal(toPrompt({ version: 1, name: 'm', nodes: site(false).nodes, edges }, feedOrder(nodes, edges))!.includes('Folded'), false);
});

test('arrange lays out the cards that show; a hidden page stays where it was from its entry page', () => {
  const { nodes, edges } = site();
  const on = folded(nodes, edges);
  const out = arrange(on, edges, 'LR');
  const at = (list: AppNode[], id: string) => list.find((n) => n.id === id)!.position;
  const moved = { x: at(out.nodes, 'home').x - at(on, 'home').x, y: at(out.nodes, 'home').y - at(on, 'home').y };
  for (const id of ['blog', 'post', 'comment']) assert.deepEqual(at(out.nodes, id), { x: at(on, id).x + moved.x, y: at(on, id).y + moved.y }, id);
  assert.deepEqual(overlaps(out.nodes), []);
  assert.deepEqual(hidden(out.nodes), ['blog', 'comment', 'post']);
  // The pages that show are still laid out as one site: its frame holds them and no other card.
  const [box] = siteBoxes(out.nodes);
  for (const id of ['ad', 'form']) { const p = at(out.nodes, id); assert.ok(p.x + 264 <= box.x || p.x >= box.x + box.w || p.y >= box.y + box.h || p.y + 100 <= box.y, `${id} is outside the site's frame`); }
});

test('the order of the steps counts every page, shown or not, and a site Claude or the library builds is not folded', () => {
  const { nodes, edges } = site();
  assert.deepEqual(feedOrder(folded(nodes, edges), edges), feedOrder(site(false).nodes, edges));
  const built = buildSite([step('home')], [], 'home', 'website', 'general')!;
  assert.equal(data(built.nodes, 'home').site?.fold, undefined);
  assert.equal(folded(built.nodes, built.edges), built.nodes);
  // Planned again, a folded site stays folded and a page marked to stay keeps its mark.
  const again = planSite(nodes, edges, 'home', [{ title: 'Home', sections: [] }, { id: 'about', title: 'About us', sections: [] }, { title: 'New page', sections: [] }])!;
  assert.equal(data(again.nodes, 'home').site!.fold, true);
  assert.equal(data(again.nodes, 'about').page!.keep, true);
});

test('All organic contents: the posts under each organic channel, and the map makes room for them in the view', () => {
  const post = (id: string, date: string) => ({ id, date, title: id });
  const five = [post('c', '2027-01-19'), post('a', '2027-01-12'), post('e', '2027-01-26'), post('b', '2027-01-15'), post('d', '2027-01-22')];
  const li = step('li', { kind: 'social', color: 'pink', posts: five }, { x: 0, y: 0 });
  const go = step('go', { kind: 'content', color: 'pink' }, { x: 0, y: 300 });
  const land = step('land', {}, { x: 200, y: 100 }); // beside LinkedIn, over where its posts go
  const far = step('far', {}, { x: 900, y: 100 });
  const lane: AppNode = { id: 'lane', type: 'lane', position: { x: -40, y: -60 }, width: 1400, height: 600, data: { label: 'Organic', color: 'gray' } } as AppNode;
  const nodes = [lane, li, go, land, far];
  const { nodes: out, rows } = withPostRows(nodes);
  const two = 2 * POST.h + POST.gap, one = POST.h;
  assert.deepEqual(rows.map((r) => [r.channel, r.posts.map((p) => p.id), r.more, r.h, r.w]), [['li', ['a', 'b', 'c'], 2, two, sizeOf(li).w], ['go', [], 0, one, sizeOf(go).w]],
    'date order, three and "+2" past four, two lines of two; a channel with none has its one card; as wide as the channel');
  const at = (id: string) => out.find((n) => n.id === id)!.position.y;
  assert.equal(at('li'), 0, 'the channel stays');
  assert.equal(at('go'), 300 + POST.up + two, 'what starts below it goes down by the posts');
  assert.equal(rows[0].y + rows[0].h + POST.up, at('land'), 'the card beside it, over where the posts lie, goes down until it clears them');
  assert.equal(at('far'), 100, 'beside it, away from the posts: stays');
  assert.equal(out.find((n) => n.id === 'lane')!.height, 600 + 2 * POST.up + two + one, 'a lane the posts sit in grows');
  assert.deepEqual(nodes.map((n) => n.position.y), [-60, 0, 300, 100, 100], 'the map itself is never changed');
});
