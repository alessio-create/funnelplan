import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { TAB_UP, arrange, channelBoxes, estimateHeight, frames as drawnFrames, layout, siteBoxes, sizeOf, trafficGroups, untangle, type Box } from './flow.ts';
import { toDoc } from './studio.ts';
import { makeEdge, sanitize, type AppNode, type Kind, type StepData } from './model.ts';

const card = (id: string, kind: Kind, x: number, y: number, extra: Partial<StepData> = {}): AppNode => ({ id, type: 'step', position: { x, y }, data: { label: id, kind, color: 'blue', ...extra } });
const frames = (nodes: AppNode[]) => channelBoxes(nodes).map((b) => `${b.traffic}[${b.ids.join(',')}]`).sort();
const touch = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('a paid card between two organic ones in a column: three frames, none holding a card that is not its own', () => {
  const column = [card('ig', 'social', 0, 0), card('meta', 'ad', 0, 200), card('li', 'social', 0, 400)];
  assert.deepEqual(frames(column), ['Organic[ig]', 'Organic[li]', 'Paid[meta]']);
  // The same with a step or a decision in the middle: a frame never swallows it.
  assert.deepEqual(frames([column[0], card('lp', 'page', 0, 200), column[2]]), ['Organic[ig]', 'Organic[li]']);
  assert.deepEqual(frames([column[0], { id: 'q', type: 'decision', position: { x: 60, y: 200 }, data: { label: 'ok?' } }, column[2]]), ['Organic[ig]', 'Organic[li]']);
});

test('channels of the same traffic side by side share one frame, 14px around them and 26px above; a card alone still gets its own', () => {
  const two = [card('ig', 'social', 0, 0), card('blog', 'content', 300, 20)];
  const [box] = channelBoxes(two);
  assert.deepEqual([box.traffic, box.ids], ['Organic', ['ig', 'blog']], 'in reading order');
  assert.deepEqual([box.x, box.y, box.w, box.h], [-14, -26, 300 + 264 + 28, 20 + estimateHeight(two[1]) + 26 + 14]);
  assert.deepEqual(frames([card('meta', 'ad', 0, 0)]), ['Paid[meta]']);
  assert.deepEqual(frames([card('lp', 'page', 0, 0), card('mail', 'email', 300, 0)]), [], 'no channel, no frame');
  // Neighbours only: further apart than a card is wide, each keeps its own frame rather than one box across the map.
  assert.deepEqual(frames([card('ig', 'social', 0, 0), card('blog', 'content', 264 + 265, 0)]), ['Organic[blog]', 'Organic[ig]']);
  assert.deepEqual(frames([card('ig', 'social', 0, 0), card('blog', 'content', 264 + 264, 0)]), ['Organic[ig,blog]']);
  // A row of three joins through its middle card, and a grid of four is one frame.
  assert.deepEqual(frames([card('a', 'ad', 0, 0), card('b', 'ad', 300, 0), card('c', 'ad', 600, 0)]), ['Paid[a,b,c]']);
  assert.deepEqual(frames([card('a', 'social', 0, 0), card('b', 'social', 300, 0), card('c', 'social', 0, 200), card('d', 'social', 300, 200)]), ['Organic[a,b,c,d]']);
});

test('lanes and notes are not foreign: a frame may lie over them', () => {
  const lane: AppNode = { id: 'L', type: 'lane', position: { x: -40, y: -60 }, width: 700, height: 300, zIndex: -1, data: { label: 'Awareness', color: 'gray' } };
  const note: AppNode = { id: 'N', type: 'note', position: { x: 270, y: 10 }, width: 20, height: 60, data: { text: 'Twice a week' } };
  assert.deepEqual(frames([lane, note, card('ig', 'social', 0, 0), card('li', 'social', 300, 0)]), ['Organic[ig,li]']);
});

test('a channel card inside a website\'s frame is framed there, on its own: no frame crosses a site\'s outline', () => {
  const site = [card('home', 'page', 0, 0), card('about', 'page', 600, 300, { page: { site: 'home' } })];
  const inside = card('blog', 'content', 300, 150);
  const outside = card('ig', 'social', 300, 470); // right under it, and under the site's outline
  const nodes = [...site, inside, outside];
  const [outline] = siteBoxes(nodes);
  assert.deepEqual([outline.id, outline.pages, outline.name], ['home', 2, 'home']);
  const boxes = channelBoxes(nodes);
  assert.deepEqual(frames(nodes), ['Organic[blog]', 'Organic[ig]'], 'neighbours, but one frame around both would cut the outline');
  const [blog, ig] = ['blog', 'ig'].map((id) => boxes.find((b) => b.ids[0] === id)!);
  assert.ok(blog.x > outline.x && blog.x + blog.w < outline.x + outline.w && blog.y >= outline.y && blog.y + blog.h <= outline.y + outline.h, 'the inner frame is inside the outline');
  assert.equal(touch(ig, outline), false, 'the outer frame stays outside it');
  // Two channels inside the same site share their frame.
  assert.deepEqual(frames([...site, inside, card('news', 'content', 300, 0)]), ['Organic[news,blog]']);
});

test('frames that would touch step back from each other: canvas shows between them, and no tab sits on another frame\'s line', () => {
  // Two paid cards 40px over two organic ones: the room the "+" leaves between two cards that follow the same card.
  const h = estimateHeight(card('meta', 'ad', 0, 0));
  const stack = (gap: number) => [card('meta', 'ad', 0, 0), card('gads', 'ad', 284, 0), card('ig', 'social', 0, h + gap), card('yt', 'content', 284, h + gap)];
  const pair = <T extends { traffic: string }>(boxes: T[]) => ['Paid', 'Organic'].map((t) => boxes.find((b) => b.traffic === t)!);
  const [rawPaid, rawOrganic] = pair(channelBoxes(stack(40)));
  assert.ok(rawOrganic.y - TAB_UP < rawPaid.y + rawPaid.h, 'around their cards as they are, the lower frame\'s tab lies on the upper frame\'s line');
  const [paid, organic] = pair(drawnFrames(stack(40)).channels);
  assert.ok(organic.y - TAB_UP - (paid.y + paid.h) >= 4, 'the tab of the lower frame stands 4px clear of the line of the upper one');
  assert.ok(paid.y + paid.h >= h + 2, 'the upper frame still holds its card');
  assert.ok(organic.y + TAB_UP + 2 <= h + 40, 'and the tab, which hangs 12px under its edge, stays off the card below');
  assert.deepEqual([paid.x, paid.y, paid.w, organic.x, organic.w, organic.y + organic.h], [rawPaid.x, rawPaid.y, rawPaid.w, rawOrganic.x, rawOrganic.w, rawOrganic.y + rawOrganic.h], 'only the two edges that face each other move');
  // Side by side, 20px apart: each pulls its side back.
  const row = [card('meta', 'ad', 0, 0), card('gads', 'ad', 0, h + 40), card('ig', 'social', 264 + 20, 0), card('yt', 'content', 264 + 20, h + 40)];
  const [rawLeft, rawRight] = pair(channelBoxes(row));
  assert.ok(touch(rawLeft, rawRight));
  const [left, right] = pair(drawnFrames(row).channels);
  assert.ok(right.x - (left.x + left.w) >= 4 && left.x + left.w >= 264 + 2 && right.x <= 264 + 20 - 2);
  // 20px apart, as cards pushed off each other stand: no room for a tab, so the lower frame's name alone sits on its edge, 7px over it.
  // (Two channels that close never share a frame, its tab would lie on the cards above: two sites' frames can stand so.)
  const close = drawnFrames([card('a', 'page', 0, 0), card('a2', 'page', 284, 0, { page: { site: 'a' } }), card('b', 'page', 0, h + 20), card('b2', 'page', 284, h + 20, { page: { site: 'b' } })]);
  const [over, under] = close.sites;
  assert.deepEqual([paid.up, organic.up, over.up, under.up], [TAB_UP, TAB_UP, TAB_UP, 7]);
  assert.ok(under.y - (over.y + over.h) >= 4 && under.y - under.up - (over.y + over.h) >= 2, 'canvas between the frames, and the name clear of the line above');
  assert.ok(over.y + over.h >= h + 2 && under.y + under.up + 2 <= h + 20);
  // With room between them nothing moves, and a channel's frame inside a site's frame is left where it is.
  const tabbed = <T,>(boxes: T[]) => boxes.map((b) => ({ ...b, up: TAB_UP }));
  assert.deepEqual(drawnFrames(stack(56)).channels, tabbed(channelBoxes(stack(56))));
  const site = [card('home', 'page', 0, 0), card('about', 'page', 600, 300, { page: { site: 'home' } }), card('blog', 'content', 300, 150)];
  assert.deepEqual(drawnFrames(site), { sites: tabbed(siteBoxes(site)), channels: [] }, 'and a channel alone is drawn with no frame');
  assert.equal(channelBoxes(site).length, 1, 'though it is still a set of its own');
  assert.deepEqual(drawnFrames([card('meta', 'ad', 0, 0), card('ig', 'social', 0, 300)]).channels, [], 'a lone paid and a lone organic card: no frame');
});

test('the channels laid out together: the same traffic, joined by an arrow or sharing the step before or after', () => {
  const pieces = [['s', 'start'], ['meta', 'ad'], ['gads', 'ad'], ['ig', 'social'], ['yt', 'content'], ['lp', 'page'], ['rt', 'ad'], ['q', 'decision']].map(([id, kind]) => ({ id, kind: kind as Kind | 'decision' }));
  const edges = [['s', 'meta'], ['s', 'ig'], ['meta', 'lp'], ['gads', 'lp'], ['ig', 'yt'], ['lp', 'q'], ['q', 'rt']].map(([source, target]) => ({ source, target }));
  const g = trafficGroups(pieces, [...edges, { source: 'rt', target: 'lp', dashed: true }]);
  assert.deepEqual(Object.keys(g).sort(), ['gads', 'ig', 'meta', 'rt', 'yt'], 'every channel is in a group, and nothing else');
  assert.equal(g.meta, g.gads, 'both lead to the landing page');
  assert.equal(g.ig, g.yt, 'joined by an arrow');
  assert.notEqual(g.meta, g.ig, 'paid and organic never share a group, even from the same start');
  assert.notEqual(g.rt, g.meta, 'a dashed loop back joins nothing');
});

test('arranged, every starter template gets whole frames: none over a card that is not its own, no tab on a card, a tab or another frame', () => {
  for (const t of TEMPLATES) for (const dir of ['shipped', 'LR', 'TB'] as const) {
    const doc = sanitize(JSON.parse(JSON.stringify(t.build())));
    const nodes = dir === 'shipped' ? doc.nodes : arrange(doc.nodes, doc.edges, dir).nodes;
    // Arranging leaves lanes where they were (flow.ts: arrange), so only the cards are held to "nothing touches".
    const cardsOnly = (ns: typeof nodes) => ns.filter((n) => n.type !== 'lane');
    assert.deepEqual(cardsOnly(untangle(nodes)), cardsOnly(nodes), `${t.id}/${dir}: cards touch`);
    const cards = nodes.filter((n) => n.type === 'step' || n.type === 'decision').map((n) => ({ id: n.id, ...n.position, ...sizeOf(n) }));
    const all = [...channelBoxes(nodes), ...siteBoxes(nodes).map((s) => ({ ...s, ids: [] as string[] }))];
    // The tab: 24px high, 12px over the frame's top edge, 14px in from its left, at most the frame's width less 28.
    const tabs = all.map((f) => ({ id: f.id, x: f.x + 14, y: f.y - TAB_UP, w: Math.min(250, f.w - 28), h: 24 }));
    const faults: string[] = [];
    for (const f of channelBoxes(nodes)) for (const c of cards) if (!f.ids.includes(c.id) && touch(f, c)) faults.push(`frame ${f.id} over card ${c.id}`);
    for (const tab of tabs) for (const c of cards) if (touch(tab, c)) faults.push(`tab ${tab.id} on card ${c.id}`);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (touch(all[i], all[j])) faults.push(`frame ${all[i].id} over frame ${all[j].id}`);
    for (const tab of tabs) for (const f of all) if (f.id !== tab.id && touch(tab, f)) faults.push(`tab ${tab.id} on frame ${f.id}`);
    assert.deepEqual(faults, [], `${t.id}/${dir}`);
    if (dir === 'shipped') continue;
    // Arranged, the channels that feed the same step are one frame.
    const groups = trafficGroups(cards.map((c) => ({ id: c.id, kind: (nodes.find((n) => n.id === c.id)!.data as StepData).kind })), doc.edges.map((e) => ({ source: e.source, target: e.target, dashed: !!e.data?.dashed })));
    const want = [...new Set(Object.values(groups))].map((g) => Object.keys(groups).filter((id) => groups[id] === g).sort().join(','));
    assert.deepEqual(channelBoxes(nodes).map((b) => [...b.ids].sort().join(',')).sort(), want.sort(), `${t.id}/${dir}: a group came out in pieces`);
  }
});

test('a map Claude draws lays the channels that feed the same step side by side: one frame for the paid, one for the organic', () => {
  const ai = (id: string, kind: Kind) => ({ id, label: id, kind, description: '', platform: '' });
  // Named in an order that mixes them: the layout, not the order, keeps each traffic together.
  const doc = toDoc({ name: 'm', description: '', nodes: [ai('s', 'start'), ai('Meta', 'ad'), ai('Instagram', 'social'), ai('Google Ads', 'ad'), ai('LinkedIn', 'social'), ai('lp', 'page'), ai('g', 'goal')],
    edges: [...['Meta', 'Instagram', 'Google Ads', 'LinkedIn'].flatMap((id) => [{ source: 's', target: id, label: '', dashed: false }, { source: id, target: 'lp', label: '', dashed: false }]), { source: 'lp', target: 'g', label: '', dashed: false }] }, []);
  assert.deepEqual(channelBoxes(doc.nodes).map((b) => `${b.traffic}[${[...b.ids].sort().join(',')}]`), ['Organic[Instagram,LinkedIn]', 'Paid[Google Ads,Meta]']);
  assert.deepEqual(untangle(doc.nodes), doc.nodes);
});

test('a grouped layout dagre cannot do is laid out flat rather than not at all', () => {
  // An item named like a group's own box, with an arrow to a card of that group: dagre's grouped layout throws on it.
  const items = ['group s', 'a', 'b'];
  const edges = [{ source: 'group s', target: 'a' }, { source: 'a', target: 'b' }];
  const pos = layout(items, edges, 'LR', { a: 's', b: 's' });
  assert.deepEqual(pos, layout(items, edges, 'LR'));
  assert.ok(pos['group s'].x < pos.a.x && pos.a.x < pos.b.x);
  // And arrange never loses a card to its groups: sites and traffic together.
  const nodes = [card('s', 'start', 0, 0), card('meta', 'ad', 0, 0), card('ig', 'social', 0, 0), card('home', 'page', 0, 0), card('about', 'page', 0, 0, { page: { site: 'home' } }), card('g', 'goal', 0, 0)];
  const arrows = [['s', 'meta'], ['s', 'ig'], ['meta', 'home'], ['ig', 'home'], ['home', 'g']].map(([source, target]) => makeEdge({ source, target }));
  for (const dir of ['LR', 'TB'] as const) {
    const out = arrange(nodes, arrows, dir).nodes;
    assert.deepEqual(untangle(out), out, `${dir}: cards touch`);
    assert.deepEqual(frames(out), ['Organic[ig]', 'Paid[meta]']);
  }
});
