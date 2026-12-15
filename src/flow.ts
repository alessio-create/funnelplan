import dagre from '@dagrejs/dagre';
import { KIND_COLOR, answerOf, capturesLead, cardDesc, cardHook, channelName, compact, foldedAway, hasSections, makeEdge, sitePages, stepState, toSections, trafficOf, treeLinks, hasCalendar, postsOf, type AppEdge, type AppNode, type Kind, type LaneNode, type Post, type Site, type StepData, type StepNode } from './model.ts';

type XY = { x: number; y: number };
const CARD = { w: 264, h: 140 };
// The letters of average width a line holds (`linesOf`), measured on the real cards: a card's title (15px, beside the chip
// and the number tag), its hook and description (12.5px, the card's width), a comment (12px, beside its avatar).
const TITLE_CHARS = 17, TEXT_CHARS = 32.5, COMMENT_CHARS = 27.5;

/**
 * Steps and decisions in the order a person meets them. The start comes first; from there the walk goes down one way to
 * its end before it takes the next (after a decision the whole Yes way, then the No way), and a step that several ways
 * reach is read once, after the last of them. Ways that leave one step side by side are read in their order on the canvas.
 * Dashed loops back never hold a step up. After the journey come the other cards arrows join, then the pages of a site
 * that no arrow reaches (site by site), then the cards nothing is joined to.
 */
export function feedOrder(nodes: AppNode[], edges: AppEdge[]): string[] {
  const pieces = nodes.filter((n) => n.type === 'step' || n.type === 'decision');
  const byId = new Map(pieces.map((n) => [n.id, n]));
  const wide = isWide(pieces);
  // Reading order on the canvas: left to right for wide maps, top to bottom for tall ones.
  const pos = (id: string) => {
    const p = byId.get(id)!.position;
    return wide ? [p.x, p.y] : [p.y, p.x];
  };
  const before = (a: string, b: string) => {
    const [a1, a2] = pos(a);
    const [b1, b2] = pos(b);
    return a1 - b1 || a2 - b2;
  };
  const out = new Map<string, string[]>();
  const waits = new Map<string, Set<string>>(); // the steps a solid arrow leads here from, not read yet
  const way = new Map<string, number>(); // source>target: 0 yes, 1 unlabelled, 2 no
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target) || e.source === e.target) continue;
    (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e.target);
    const answer = answerOf(e.label);
    way.set(`${e.source}>${e.target}`, answer === 'yes' ? 0 : answer === 'no' ? 2 : 1);
    if (!e.data?.dashed) (waits.get(e.target) ?? waits.set(e.target, new Set()).get(e.target)!).add(e.source); // a dashed loop back does not make a step wait
  }
  const ids = pieces.map((n) => n.id);
  const joined = new Set([...out.keys(), ...[...out.values()].flat()]);
  const site = new Map(treeLinks(nodes).map((l) => [l.target, (byId.get(l.target) as StepNode).data.page!.site!]));
  const isStart = (id: string) => byId.get(id)!.type === 'step' && (byId.get(id)!.data as { kind: string }).kind === 'start';
  const group = (id: string) => (isStart(id) ? 0 : joined.has(id) ? 1 : site.has(id) ? 2 : 3);
  const roots = ids.filter((id) => !waits.get(id)?.size)
    .sort((a, b) => group(a) - group(b) || (group(a) === 2 && site.get(a) !== site.get(b) ? before(site.get(a)!, site.get(b)!) : 0) || before(a, b));

  const order: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    seen.add(id);
    order.push(id);
    const rank = (t: string) => way.get(`${id}>${t}`) ?? 1;
    const next = [...new Set(out.get(id) ?? [])].sort((a, b) => rank(a) - rank(b) || before(a, b));
    for (const t of next) waits.get(t)?.delete(id);
    for (const t of next) if (!seen.has(t) && !waits.get(t)?.size) walk(t);
  };
  for (const r of roots) if (!seen.has(r)) walk(r);
  // Steps that wait on each other (solid arrows in a ring): the one a read step leads to goes first, else the first on the canvas.
  while (order.length < ids.length) {
    const left = ids.filter((id) => !seen.has(id)).sort(before);
    const id = left.find((x) => [...out].some(([from, to]) => seen.has(from) && to.includes(x))) ?? left[0];
    waits.get(id)?.clear();
    walk(id);
  }
  return order;
}

export type Direction = 'LR' | 'TB';
type Sized = { id: string; w?: number; h?: number };

/**
 * Layered layout (dagre): ranks follow the arrows, crossings are kept down.
 * Loops back (dashed) are left out of the ranking so they never push a step backwards.
 * `groups` (item id to group name) keeps each group's items in a box of their own, with every other item outside it.
 */
export function layout(items: (string | Sized)[], edges: { source: string; target: string; dashed?: boolean }[], dir: Direction = 'LR', groups: Record<string, string> = {}): Record<string, XY> {
  const g = new dagre.graphlib.Graph({ compound: Object.keys(groups).length > 0 });
  g.setGraph({ rankdir: dir, nodesep: dir === 'LR' ? 36 : 48, ranksep: dir === 'LR' ? 90 : 70, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  const size = new Map<string, { w: number; h: number }>();
  for (const it of items) {
    const id = typeof it === 'string' ? it : it.id;
    const w = (typeof it === 'string' ? undefined : it.w) ?? CARD.w;
    const h = (typeof it === 'string' ? undefined : it.h) ?? CARD.h;
    size.set(id, { w, h });
    g.setNode(id, { width: w, height: h });
  }
  for (const [id, group] of Object.entries(groups)) if (size.has(id)) { g.setNode(`group ${group}`, {}); g.setParent(id, `group ${group}`); }
  for (const e of edges) if (!e.dashed && size.has(e.source) && size.has(e.target) && e.source !== e.target) g.setEdge(e.source, e.target);
  try {
    dagre.layout(g);
  } catch (err) {
    // ponytail: dagre's grouped layout is its least travelled path; if it ever fails on a map, lay it out flat rather than not at all.
    if (!Object.keys(groups).length) throw err;
    return layout(items, edges, dir);
  }
  const pos: Record<string, XY> = {};
  for (const [id, z] of size) {
    const n = g.node(id);
    pos[id] = { x: Math.round(n.x - z.w / 2), y: Math.round(n.y - z.h / 2) };
  }
  return pos;
}

/**
 * The channels that are laid out side by side, as `layout` groups: the same traffic (paid, or organic), and either joined
 * by an arrow or sharing the step before them or the step after them. Every channel is in a group, alone if need be, so
 * each gets the room its frame and tab take.
 */
export function trafficGroups(pieces: { id: string; kind?: Kind | 'decision' }[], edges: { source: string; target: string; dashed?: boolean }[]): Record<string, string> {
  const traffic = new Map(pieces.flatMap((p) => { const t = p.kind && p.kind !== 'decision' ? trafficOf(p.kind) : undefined; return t ? [[p.id, t] as const] : []; }));
  const head = new Map([...traffic.keys()].map((id) => [id, id]));
  const find = (id: string) => { while (head.get(id) !== id) id = head.get(id)!; return id; };
  const join = (a: string, b: string) => { if (traffic.has(a) && traffic.get(a) === traffic.get(b)) head.set(find(a), find(b)); };
  const plain = edges.filter((e) => !e.dashed);
  for (const e of plain) join(e.source, e.target);
  for (const [side, other] of [['source', 'target'], ['target', 'source']] as const) {
    const sets = new Map<string, string[]>();
    for (const e of plain) sets.set(e[side], [...(sets.get(e[side]) ?? []), e[other]]);
    // ponytail: every pair around a shared step, fine for the handful of channels a map has.
    for (const ids of sets.values()) for (const a of ids) for (const b of ids) join(a, b);
  }
  return Object.fromEntries([...traffic].map(([id, t]) => [id, `${t} ${find(id)}`]));
}

/**
 * Re-arrange a whole map left to right or top to bottom. Steps and decisions move;
 * arrows switch to the matching sides; lanes and notes stay where they are.
 * A site stays together: a page no arrow reaches is ranked after the page it hangs from, and the site's pages get a
 * box of their own that no other card is laid into (so its outline holds its pages and nothing else).
 * Channels of the same traffic that feed the same step stay together the same way (`trafficGroups`), for their frame.
 * The pages a folded site keeps off the map (`hidden`) are not laid out: each stays where it was from its site's home.
 */
export function arrange(nodes: AppNode[], edges: AppEdge[], dir: Direction): { nodes: AppNode[]; edges: AppEdge[] } {
  const pieces = nodes.filter((n) => (n.type === 'step' || n.type === 'decision') && !n.hidden);
  const arrows = edges.map((e) => ({ source: e.source, target: e.target, dashed: !!e.data?.dashed }));
  const groups = trafficGroups(pieces.map((n) => ({ id: n.id, kind: n.type === 'step' ? n.data.kind : undefined })), arrows);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const homeOf = new Map(treeLinks(nodes).map((l) => [l.target, (byId.get(l.target) as StepNode).data.page!.site!]));
  for (const [id, home] of homeOf) if (!byId.get(id)!.hidden) groups[home] = groups[id] = home;
  const pos = layout(
    pieces.map((n) => ({ id: n.id, w: sizeOf(n).w, h: sizeOf(n).h })),
    [...arrows, ...treeLinks(nodes, edges, true)],
    dir, groups,
  );
  for (const [id, home] of homeOf) {
    const n = byId.get(id)!, h = byId.get(home)!;
    if (n.hidden && pos[home]) pos[id] = { x: n.position.x + pos[home].x - h.position.x, y: n.position.y + pos[home].y - h.position.y };
  }
  const [out, inn, loopOut, loopIn] = dir === 'LR' ? ['r', 'l', 'b', 'b'] : ['b', 't', 'r', 'r'];
  return {
    nodes: nodes.map((n) => (pos[n.id] ? ({ ...n, position: pos[n.id] } as AppNode) : n)),
    edges: edges.map((e) => ({ ...e, sourceHandle: e.data?.dashed ? loopOut : out, targetHandle: e.data?.dashed ? loopIn : inn })),
  };
}

/** The lane a node sits in, by where its center falls. */
export function laneOf(node: AppNode, lanes: LaneNode[]): LaneNode | undefined {
  const w = node.measured?.width ?? (node.type === 'decision' ? 132 : CARD.w);
  const h = node.measured?.height ?? (node.type === 'decision' ? 132 : CARD.h);
  const cx = node.position.x + w / 2;
  const cy = node.position.y + h / 2;
  return lanes.find((l) => cx >= l.position.x && cx <= l.position.x + (l.width ?? 0)
    && cy >= l.position.y && cy <= l.position.y + (l.height ?? 0));
}

/** How wide a word is, in letters of average width: the narrow ones (i, l, t, a full stop) count about half, m and w half as much again, a capital a fifth more. */
const wide = (word: string) => [...word].reduce((sum, ch) => sum + (/[iljtfrI.,:;'!|()-]/.test(ch) ? 0.55 : /[mwMW@]/.test(ch) ? 1.5 : /[A-Z]/.test(ch) ? 1.2 : 1), 0);
/** How many lines a text takes where a line holds `perLine` average letters: whole words (a longer word breaks), `max` at most. */
function linesOf(text: string, perLine: number, max: number): number {
  let lines = 0;
  for (const para of text.split('\n')) {
    let room = -1; // what is left of the line being filled; -1: no line yet
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const len = wide(word);
      if (len + 0.5 <= room) { room -= len + 0.5; continue; }
      lines += Math.ceil(len / perLine);
      room = perLine - (len % perLine || perLine);
    }
    if (room < 0) lines++;
  }
  return Math.min(max, Math.max(1, lines));
}

/**
 * A card's height before the browser has measured it (maps drawn by Claude, built over MCP, or opened from a file).
 * Measured on the real cards (264px wide), row by row as styles.css draws them: the head 66, +18.75 per extra title
 * line (three at most); the hook 10 + 18.75 per line (two at most) with the description on one line under it (20.75), or
 * the description alone, 10 + 18.75 per line (three at most); a page's sections line 24.5 (a home's standard pages are
 * a link at its end); a paid channel's budget chip 32, once a budget is typed; the footer 34, drawn when the step has
 * a state (an organic channel's is its posts chip), leads, something that fires, a comment or a rate; the latest
 * comment 28 + 17.4 per line (two at most); the start card 50. Lines are counted from the words (`linesOf`): on the
 * starter templates every card comes out within 1px of the browser (flow.test.ts); unusual letters can still be a line off.
 * Too small an estimate made cards overlap.
 */
export function estimateHeight(n: AppNode): number {
  if (n.type === 'decision') return 132;
  if (n.type !== 'step') return CARD.h;
  const d = n.data;
  if (d.kind === 'start') return 50;
  const flat = (text: string) => text.replace(/\s+/g, ' ');
  const hook = cardHook(d), desc = cardDesc(d);
  let h = 66 + (linesOf(trafficOf(d.kind) ? channelName(d) : d.label || 'Untitled', TITLE_CHARS, 3) - 1) * 18.75;
  if (hook.text) h += 10 + linesOf(`${hook.day ? `${hook.day}  ` : ''}${flat(hook.text)}`, TEXT_CHARS, 2) * 18.75 + (desc ? 20.75 : 0);
  else if (desc) h += 10 + linesOf(flat(desc), TEXT_CHARS, 3) * 18.75;
  if (hasSections(d.kind) && (d.sections?.length || d.site?.standard?.length)) h += 24.5;
  if (trafficOf(d.kind) === 'Paid' && d.reach?.budget !== undefined) h += 32;
  if (stepState(d) || d.fires?.length || capturesLead(n) || d.comments?.length || d.rate !== undefined) h += 34;
  if (d.comments?.length) h += 28 + linesOf(flat(d.comments[d.comments.length - 1].text), COMMENT_CHARS, 2) * 17.4;
  return Math.round(h);
}

export const sizeOf = (n: AppNode) => ({
  w: n.measured?.width ?? n.width ?? (n.type === 'decision' ? 132 : CARD.w),
  h: n.measured?.height ?? n.height ?? estimateHeight(n),
});

// ---------- Planned posts under the organic channels ----------
/** A post card's height, the gap between cards, the dotted line from the channel down to them, and how many fit before "+N". */
export const POST = { h: 76, gap: 8, up: 28, most: 4 };
export type PostRow = { channel: string; x: number; y: number; w: number; h: number; posts: Post[]; more: number };

/**
 * Display "Organic contents": under every organic channel on the map that has posts planned, its posts as cards (date
 * order), two to a line within the channel's own width; past POST.most, the first three and a "+N" card. The map makes room the way a sheet inserts a row: whatever starts below the channel's bottom edge goes down by
 * the cards' height, a lane that reaches below that edge grows by as much, and a card beside the channel that reaches
 * over where the cards lie goes down until it clears them. For the view only: never saved, never dragged.
 */
export function withPostRows(nodes: AppNode[]): { nodes: AppNode[]; rows: PostRow[] } {
  let out = nodes;
  const rows: PostRow[] = [];
  const channels = nodes.filter((n): n is StepNode => n.type === 'step' && !n.hidden && hasCalendar(n.data.kind))
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  for (const { id } of channels) {
    const c = out.find((n) => n.id === id) as StepNode;
    const z = sizeOf(c), edge = c.position.y + z.h;
    const posts = [...postsOf(c.data)].sort((a, b) => a.date.localeCompare(b.date));
    if (!posts.length) continue;
    const shown = posts.length > POST.most ? posts.slice(0, POST.most - 1) : posts, more = posts.length - shown.length;
    const lines = Math.ceil((shown.length + (more ? 1 : 0)) / 2);
    const h = lines * POST.h + (lines - 1) * POST.gap, drop = POST.up + h;
    const left = c.position.x, right = left + z.w;
    out = out.map((n) => {
      if (n.id === id) return n;
      const s = sizeOf(n), top = n.position.y, bottom = top + s.h;
      if (n.type === 'lane' && top < edge && bottom > edge) return { ...n, height: s.h + drop, measured: { ...n.measured, width: s.w, height: s.h + drop } } as AppNode;
      const over = bottom > edge + POST.up && n.position.x < right && left < n.position.x + s.w; // reaches over the cards
      const by = top >= edge ? drop : over ? edge + drop + POST.up - top : 0;
      return by ? ({ ...n, position: { x: n.position.x, y: top + by } } as AppNode) : n;
    });
    rows.push({ channel: id, x: left, y: edge + POST.up, w: z.w, h, posts: shown, more });
  }
  return { nodes: out, rows };
}

// ---------- Sticky notes on cards ----------
const NOTE_REACH = 40; // a note this close to a card (edge to edge) belongs to it

/**
 * The sticky notes that belong to each card (a step or a decision), by id: a note belongs to the card it overlaps most,
 * else to the nearest one within NOTE_REACH. Read from where the notes sit, never stored: a note moved away lets go.
 */
export function notesOn(nodes: AppNode[]): Map<string, string[]> {
  const cards = nodes.filter((n) => n.type === 'step' || n.type === 'decision').map((n) => ({ id: n.id, b: rectOf(n) }));
  const out = new Map<string, string[]>();
  for (const note of nodes) {
    if (note.type !== 'note') continue;
    const a = rectOf(note);
    let best: { id: string; score: number } | null = null;
    for (const { id, b } of cards) {
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      // Overlapping: the shared area. Apart: minus the gap between the two boxes.
      const score = ox > 0 && oy > 0 ? ox * oy : -Math.hypot(Math.max(0, -ox), Math.max(0, -oy));
      if (score >= -NOTE_REACH && (!best || score > best.score)) best = { id, score };
    }
    if (best) out.set(best.id, [...(out.get(best.id) ?? []), note.id]);
  }
  return out;
}

// ---------- Frames: the box around a site's pages, and around the organic and the paid channels ----------
export type Box = { x: number; y: number; w: number; h: number };
/**
 * How far a frame stands out from its cards: 14px, and 26px above them. Its tab sits on that top edge, 12px over it
 * (TAB_UP), so an arrow that comes into a card from above shows its whole arrowhead under the tab.
 */
const PAD = 14, HEAD = 26;
export const TAB_UP = 12;
const GAP = 4; // the canvas that shows between two frames, at least
const LEGEND_UP = 7; // a frame with no room for its tab shows its name alone, 14px high, on its top edge
const rectOf = (n: AppNode): Box => ({ ...n.position, ...sizeOf(n) });
const around = (rects: Box[]): Box => {
  const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};
const frame = (cards: AppNode[]): Box => { const b = around(cards.map(rectOf)); return { x: b.x - PAD, y: b.y - HEAD, w: b.w + 2 * PAD, h: b.h + HEAD + PAD }; };
const touches = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

/**
 * Each site of more than one page as a frame around its cards: the home's id and title, how many pages it has, and how
 * many of them show. The frame wraps the pages that show: the ones a folded site keeps off the map (`hidden`) are left out.
 */
export function siteBoxes(nodes: AppNode[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sites = new Map<string, AppNode[]>();
  for (const l of treeLinks(nodes)) {
    const home = (byId.get(l.target) as StepNode).data.page!.site!;
    sites.set(home, [...(sites.get(home) ?? [byId.get(home)!]), byId.get(l.target)!]);
  }
  return [...sites].map(([id, cards]) => {
    const shown = cards.filter((n) => !n.hidden);
    return { id, pages: cards.length, shown: shown.length, name: (byId.get(id) as StepNode).data.label.replace(/\s+/g, ' ') || 'Untitled site', ...frame(shown) };
  });
}

/** Two channel cards share a frame only when they are neighbours: no further apart than a card is wide. */
const NEAR = CARD.w;
/**
 * The organic channels and the paid ones as frames around their cards, where the cards already are: no card is ever
 * moved for a frame. Cards of the same traffic share a frame when they are neighbours and the frame around them, tab
 * included, holds nothing else: no other step or decision, no channel of the other traffic, and no edge of a site's
 * frame (lanes and notes may lie under it). So a paid card between two organic ones makes three frames, and a card
 * alone still gets its own. ids: its channels in reading order (top to bottom, then left to right).
 */
export function channelBoxes(nodes: AppNode[]) {
  const pieces = nodes.filter((n) => (n.type === 'step' || n.type === 'decision') && !n.hidden);
  const sites = siteBoxes(nodes);
  const gap = (a: Box, b: Box) => Math.max(a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h);
  return (['Organic', 'Paid'] as const).flatMap((traffic) => {
    let sets: AppNode[][] = pieces.filter((n) => n.type === 'step' && trafficOf(n.data.kind) === traffic).map((n) => [n]);
    const tabbed = (set: AppNode[]) => { const box = frame(set); return { ...box, y: box.y - TAB_UP, h: box.h + TAB_UP }; };
    /** The set with every other set of its traffic that its frame would lie on: they are in it too. */
    const grown = (set: AppNode[]): AppNode[] => {
      const more = sets.filter((s) => !set.includes(s[0]) && s.some((n) => touches(tabbed(set), rectOf(n)))).flat();
      return more.length ? grown([...set, ...more]) : set;
    };
    const whole = (set: AppNode[]) => pieces.every((n) => set.includes(n) || !touches(tabbed(set), rectOf(n))) && sites.every((s) => !touches(tabbed(set), s) || within(frame(set), s));
    // The two nearest sets that make a whole frame become one, until none do.
    // ponytail: every pair is tried again after each join, fine for the handful of channels a map has.
    for (;;) {
      let best: { at: number; set: AppNode[] } | undefined;
      for (let a = 0; a < sets.length; a++) for (let b = a + 1; b < sets.length; b++) {
        const at = gap(around(sets[a].map(rectOf)), around(sets[b].map(rectOf)));
        if (at > NEAR || (best && at >= best.at)) continue;
        const set = grown([...sets[a], ...sets[b]]);
        if (whole(set)) best = { at, set };
      }
      if (!best) break;
      const joined = best.set;
      sets = [...sets.filter((s) => !joined.includes(s[0])), joined];
    }
    return sets.map((set) => {
      const ids = [...set].sort((m, n) => m.position.y - n.position.y || m.position.x - n.position.x).map((n) => n.id);
      return { id: `${traffic}-${ids[0]}`, traffic, ids, ...frame(set) };
    });
  });
}

/**
 * The frames as they are drawn: every site's and every channel set's, stepped back from each other. Where two would
 * touch (channels stacked close together, a channel beside a site), each pulls back the edge that faces the other, so
 * canvas shows between them (4px at least) and the tab of the lower one stands clear of the line of the upper one.
 * up: how far a frame's tab stands over its top edge. 12px for the tab; where the cards leave it no room (less than
 * 32px between them) the tab becomes a legend, its name alone on the edge, 7px over it. An edge stays at least 2px off
 * its cards, and a top edge 2px more than the tab hangs under it: cards closer than 20px keep frames that touch.
 * A frame that holds another (channels inside a site's frame) is left as it is.
 * A channel alone is drawn with no frame: a box around one card says nothing its card does not (its chip and its panel
 * lead to its calendar or its budget).
 */
export function frames(nodes: AppNode[]) {
  const sites = siteBoxes(nodes), channels = channelBoxes(nodes).filter((b) => b.ids.length > 1);
  const all: Box[] = [...sites, ...channels];
  const cards = all.map((b) => ({ x: b.x + PAD, y: b.y + HEAD, w: b.w - 2 * PAD, h: b.h - HEAD - PAD }));
  const inset = all.map(() => ({ t: HEAD, r: PAD, b: PAD, l: PAD, up: TAB_UP }));
  for (let i = 0; i < all.length; i++) for (let j = 0; j < all.length; j++) {
    if (i === j) continue;
    // i above j: the room between their cards goes to j's tab and the canvas over it, then to j's head, then to i's foot.
    const down = cards[j].y - cards[i].y - cards[i].h;
    if (down >= 0 && down < PAD + TAB_UP + GAP + HEAD && all[i].x < all[j].x + all[j].w && all[j].x < all[i].x + all[i].w) {
      const up = down < 2 + GAP + 2 * TAB_UP + 2 ? LEGEND_UP : TAB_UP;
      const head = Math.max(up + 2, Math.min(HEAD, down - up - GAP - PAD));
      inset[j].up = Math.min(inset[j].up, up);
      inset[j].t = Math.min(inset[j].t, head);
      inset[i].b = Math.min(inset[i].b, Math.max(2, Math.min(PAD, down - up - GAP - head)));
      continue;
    }
    // i left of j, side by side: the two edges share what is left of the room between their cards.
    const across = cards[j].x - cards[i].x - cards[i].w;
    if (across >= 0 && across < 2 * PAD + GAP && down < 0 && cards[i].y - cards[j].y - cards[j].h < 0) {
      const side = Math.max(2, Math.floor((across - GAP) / 2));
      inset[i].r = Math.min(inset[i].r, side);
      inset[j].l = Math.min(inset[j].l, side);
    }
  }
  const drawn = <T extends Box>(b: T, k: number) => ({ ...b, x: cards[k].x - inset[k].l, y: cards[k].y - inset[k].t, w: cards[k].w + inset[k].l + inset[k].r, h: cards[k].h + inset[k].t + inset[k].b, up: inset[k].up });
  return { sites: sites.map(drawn), channels: channels.map((b, k) => drawn(b, sites.length + k)) };
}

/**
 * Push apart cards that sit on top of each other (maps saved with older card sizes,
 * or drawn by Claude), then grow each lane so it still holds its cards.
 * Cards that do not touch never move. A page a folded site keeps off the map (`hidden`) is in nobody's way.
 */
export function untangle(nodes: AppNode[], gap = 20): AppNode[] {
  // First try spreading the whole map evenly (keeps lanes apart and the shape intact),
  // which is what a map saved with smaller cards needs. Nudge only what still touches.
  const pieces = nodes.filter(onMap);
  const touching = (ns: AppNode[]) => {
    const r = ns.filter(onMap).map((n) => { const z = sizeOf(n); return { l: n.position.x, t: n.position.y, r: n.position.x + z.w, b: n.position.y + z.h }; });
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
      // Closer than 12px counts as touching: cards need air between them.
      if (r[i].l < r[j].r + 12 && r[j].l < r[i].r + 12 && r[i].t < r[j].b + 12 && r[j].t < r[i].b + 12) return true;
    }
    return false;
  };
  if (pieces.length && touching(nodes)) {
    const scaleBy = (k: number) => {
      const ky = 1 + (k - 1) * 0.8;
      return nodes.map((n) => ({
        ...n,
        position: { x: Math.round(n.position.x * k), y: Math.round(n.position.y * ky) },
        ...(n.type === 'lane' ? { width: Math.round((n.width ?? 0) * k), height: Math.round((n.height ?? 0) * ky) } : {}),
      }) as AppNode);
    };
    let scaled = scaleBy(1.6);
    for (const k of [1.1, 1.2, 1.25, 1.3, 1.4, 1.5]) {
      const tryIt = scaleBy(k);
      if (!touching(tryIt)) { scaled = tryIt; break; }
    }
    nodes = scaled;
  }
  const lanes = nodes.filter((n): n is LaneNode => n.type === 'lane');
  const movable = nodes.filter(onMap);
  const home = new Map(movable.map((n) => [n.id, laneOf(n, lanes)?.id]));
  const pos = new Map(movable.map((n) => [n.id, { ...n.position }]));
  const rect = (n: AppNode) => { const p = pos.get(n.id)!; const s = sizeOf(n); return { l: p.x, t: p.y, r: p.x + s.w, b: p.y + s.h }; };
  // ponytail: O(n^2) per pass, fine for maps of a few hundred pieces.
  for (let pass = 0; pass < 40; pass++) {
    let changed = false;
    const order = [...movable].sort((a, b) => pos.get(a.id)!.y - pos.get(b.id)!.y || pos.get(a.id)!.x - pos.get(b.id)!.x);
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = rect(order[i]);
        const b = rect(order[j]);
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox <= 0 || oy <= 0) continue;
        const p = pos.get(order[j].id)!;
        // Side by side (centers further apart across than down): push right, else push down.
        const across = Math.abs((b.l + b.r) - (a.l + a.r));
        const down = Math.abs((b.t + b.b) - (a.t + a.b));
        if (across >= down) p.x += a.r + gap - b.l;
        else p.y += a.b + gap - b.t;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const out = nodes.map((n) => {
    const p = pos.get(n.id);
    return p && (p.x !== n.position.x || p.y !== n.position.y) ? ({ ...n, position: p } as AppNode) : n;
  });
  return out.map((n) => {
    if (n.type !== 'lane') return n;
    const members = out.filter((m) => home.get(m.id) === n.id);
    if (!members.length) return n;
    const moved = members.some((m) => m !== nodes.find((o) => o.id === m.id));
    const lx = n.position.x, ly = n.position.y, lr = lx + (n.width ?? 0), lb = ly + (n.height ?? 0);
    // A lane edge must never cut through one of its own cards.
    const cut = members.some((m) => m.position.x < lx || m.position.y < ly || m.position.x + sizeOf(m).w > lr || m.position.y + sizeOf(m).h > lb);
    if (!moved && !cut) return n;
    const x = Math.min(lx, Math.min(...members.map((m) => m.position.x)) - 20);
    const y = Math.min(ly, Math.min(...members.map((m) => m.position.y)) - 40);
    const right = Math.max(lr, Math.max(...members.map((m) => m.position.x + sizeOf(m).w)) + 24);
    const bottom = Math.max(lb, Math.max(...members.map((m) => m.position.y + sizeOf(m).h)) + 24);
    const width = right - x;
    const height = bottom - y;
    if (x !== lx || y !== ly) return { ...n, position: { x, y }, width, height };
    return width === n.width && height === n.height ? n : { ...n, width, height };
  });
}

/**
 * The map with the pages its folded sites keep off it marked `hidden` (model.ts: `foldedAway`). Hidden, a page is out of
 * the way: no line goes around it, no new card makes room for it, no frame wraps it, and it is not untangled.
 * A page that comes back (its site unfolded, an arrow drawn to it, picked from a list) takes the nearest free place when a
 * card was put where it sat: the page moves, never the card. The same array when nothing changes.
 */
export function folded(nodes: AppNode[], edges: { source: string; target: string }[]): AppNode[] {
  const away = foldedAway(nodes, edges);
  const back = new Set(nodes.filter((n) => n.hidden && isPiece(n) && !away.has(n.id)).map((n) => n.id));
  if (!back.size && nodes.every((n) => !!n.hidden === away.has(n.id) || !isPiece(n))) return nodes;
  const out = nodes.map((n) => (!isPiece(n) || !!n.hidden === away.has(n.id) ? n : ({ ...n, hidden: away.has(n.id) } as AppNode)));
  const boxes = solids(out.filter((n) => !back.has(n.id)), true);
  return out.map((n) => {
    if (!back.has(n.id)) return n;
    const z = sizeOf(n);
    const moved = blocker(boxes, n.position, z, 0) ? ({ ...n, position: onGrid(freeSpot([], n.position, 30, z.h, z.w, boxes)) } as AppNode) : n;
    boxes.push(rectOf(moved));
    return moved;
  });
}

/** The email sequence a step belongs to: emails joined by plain (not dashed) email-to-email arrows, first to last. */
export function emailChain(nodes: AppNode[], edges: AppEdge[], id: string): string[] {
  const isEmail = (x: string) => { const n = nodes.find((m) => m.id === x); return n?.type === 'step' && n.data.kind === 'email'; };
  if (!isEmail(id)) return [id];
  const seen = new Set([id]);
  const walk = (from: string, back: boolean) => {
    const out: string[] = [];
    for (let cur = from; ;) {
      const e = edges.find((x) => !x.data?.dashed && (back ? x.target === cur : x.source === cur) && isEmail(back ? x.source : x.target) && !seen.has(back ? x.source : x.target));
      if (!e) return out;
      cur = back ? e.source : e.target;
      seen.add(cur);
      out.push(cur);
    }
  };
  return [...walk(id, true).reverse(), id, ...walk(id, false)];
}

/** The "+" on an email card: the next email of the sequence, right after `src`, which takes over the arrows that left it. */
export function nextEmail(src: StepNode, edges: AppEdge[], nid: string): { node: StepNode; edges: AppEdge[] } {
  const m = /(\d+)\s*$/.exec(src.data.label);
  const label = m ? src.data.label.replace(/(\d+)\s*$/, String(Number(m[1]) + 1)) : `${src.data.label} 2`;
  const node: StepNode = {
    id: nid, type: 'step', selected: true,
    position: { x: src.position.x + (src.measured?.width ?? CARD.w) + 60, y: src.position.y },
    data: { label, kind: 'email', color: src.data.color, note: src.data.note },
  };
  return {
    node,
    edges: [
      // Every way on, a dashed loop back too: otherwise an email whose only exit loops back leaves the new one a dead end.
      ...edges.map((e) => (e.source === src.id ? makeEdge({ id: e.id, source: nid, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle, label: typeof e.label === 'string' ? e.label : '', dashed: e.data?.dashed }) : e)),
      makeEdge({ source: src.id, target: nid, sourceHandle: 'r', targetHandle: 'l' }),
    ],
  };
}

/** Card `cards[i]` takes the place of `slots[i]`: on its column's middle and level with its top, or (`exact`) on its very corner. */
function trade(nodes: AppNode[], slots: string[], cards: string[], exact = false): AppNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const spot = new Map(cards.map((c, i) => {
    const s = byId.get(slots[i])!;
    return [c, { x: exact ? s.position.x : Math.round(s.position.x + (sizeOf(s).w - sizeOf(byId.get(c)!).w) / 2), y: s.position.y }];
  }));
  return nodes.map((n) => { const p = spot.get(n.id); return p && (p.x !== n.position.x || p.y !== n.position.y) ? ({ ...n, position: p } as AppNode) : n; });
}

export type Moved = { nodes: AppNode[]; edges: AppEdge[] } | { refused: string };

/**
 * A row dragged in the Feed: the card `id` goes in front of the row `beforeId` (null: after the last row), and the map
 * changes so that `feedOrder` says so. Nothing is ever lost: the same cards come back, and every arrow still joins two of them.
 *
 * - Siblings trade places. Next to a card that comes from the same steps (the same solid arrows lead to both, or none
 *   to either; the pages that hang in one site, among themselves) no arrow changes: the siblings between the old and
 *   the new place trade places on the map, and each keeps the branch that follows it.
 * - Anywhere else the card is taken out and put in. Out: what led to it now leads to what it led to. In, in front of
 *   the row below: every solid arrow into that row now goes to the card, and the card leads to that row. Under a step
 *   that fans out, above the first of its branches, it goes between that step and all of them; after the last row, or
 *   above a row no arrow reaches, it goes after the row above and takes over the arrows that left it.
 *   Along one branch every row of the Feed keeps its place on the map, so the cards between the old and the new place
 *   step one place towards the gap. From another branch the card takes the place of the row it was put in front of,
 *   and that row steps aside to the nearest free place (after a row: the card itself goes to the nearest free place).
 *   Dashed loops stay on the cards they join, and an arrow that keeps its source keeps its label.
 * - Refused, with a sentence for the person: a decision, and a step several arrows lead to and several leave (which
 *   would close the gap?); the start card anywhere but first; a page pulled out of its site; two steps that lead to
 *   each other; Yes after No; under a decision with no arrow to the row below; a drop that changes no arrow.
 * Dropped where it already is, the map comes back untouched.
 */
export function moveStep(nodes: AppNode[], edges: AppEdge[], id: string, beforeId: string | null): Moved {
  const order = feedOrder(nodes, edges);
  const from = order.indexOf(id);
  const to = beforeId === null ? order.length : order.indexOf(beforeId);
  if (from < 0 || to < 0) return { refused: 'That step is no longer on the map.' };
  if (to === from || to === from + 1) return { nodes, edges };
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pieces = new Set(order);
  const name = (x: string) => `"${String((byId.get(x)!.data as { label: string }).label).split('\n')[0]}"`;
  const isStart = (x: string) => { const n = byId.get(x)!; return n.type === 'step' && n.data.kind === 'start'; };
  const solid = (es: AppEdge[]) => es.filter((e) => !e.data?.dashed && pieces.has(e.source) && pieces.has(e.target));
  const above = order[to - 1] as string | undefined;
  const below = order[to] as string | undefined;
  const START = 'The start card stays first.';

  // The site a page hangs in (its home's id). A page moves among the pages of its own site only.
  const site = new Map(treeLinks(nodes).map((l) => [l.target, (byId.get(l.target) as StepNode).data.page!.site!]));
  const sources = (x: string) => solid(edges).filter((e) => e.target === x).map((e) => e.source).sort().join(' ');
  const sibling = (x?: string): x is string => x !== undefined && sources(x) === sources(id) && (site.get(x) ?? '') === (site.get(id) ?? '');

  // A sibling is followed by its own branch: "after it" is where that branch ends, not above a row that hangs from it alone.
  const beside = sibling(below) ? below : sibling(above) && !(below && sources(below) === above) ? above : undefined;
  if (beside) {
    const other = beside;
    const group = order.filter((x) => x === id || sibling(x));
    const want = group.filter((x) => x !== id);
    want.splice(want.indexOf(other) + (other === below ? 0 : 1), 0, id);
    // The same order among its siblings (a card dropped under its own branch): that is a move along the arrows, below.
    if (want.join() !== group.join()) {
      for (const exact of [false, true]) {
        const next = trade(nodes, group, want, exact);
        if (feedOrder(next, edges).filter((x) => group.includes(x)).join() === want.join()) return { nodes: next, edges };
      }
      if (isStart(id) !== isStart(other)) return { refused: START };
      return { refused: solid(edges).some((e) => (e.target === id || e.target === other) && answerOf(e.label)) ? 'Yes reads before No: change the answers on the map.' : 'The arrows decide this order: change them on the map.' };
    }
  }

  const ins = solid(edges).filter((e) => e.target === id);
  const outs = solid(edges).filter((e) => e.source === id);
  if (byId.get(id)!.type === 'decision' || (ins.length > 1 && outs.length > 1)) return { refused: 'This step forks: change its arrows on the map.' };
  if (isStart(id)) return { refused: START };
  const loop = outs.find((o) => ins.some((i) => i.source === o.target));
  if (loop) return { refused: `${name(id)} and ${name(loop.target)} lead to each other: change their arrows on the map.` };

  // Out of its place: what led to it now leads to what it led to. An arrow that keeps its source keeps its label.
  let es = [...edges.filter((e) => !ins.includes(e) && !outs.includes(e)), ...ins.flatMap((i) => outs.map((o) => {
    const { label: _, ...bridge } = { ...(outs.length > 1 ? o : i), source: i.source, sourceHandle: i.sourceHandle, target: o.target, targetHandle: o.targetHandle };
    return i.label || o.label ? { ...bridge, label: i.label || o.label } : bridge;
  }))];
  const into = (x: string) => solid(es).filter((e) => e.target === x);
  const outOf = (x: string) => solid(es).filter((e) => e.source === x);
  const answers = (x: string) => byId.get(x)!.type === 'decision' || outOf(x).some((e) => answerOf(e.label));
  const inB = below ? into(below) : [];
  // After the row above: at the end, above a row no arrow reaches, and between a step that fans out and all its branches.
  const after = above !== undefined && (!inB.length || (inB.length === 1 && inB[0].source === above && !answers(above)));
  const anchor = after ? above! : below!;
  if (site.has(id) && (site.get(anchor) ?? anchor) !== site.get(id)) return { refused: `${name(id)} is a page of the site ${name(site.get(id)!)}: it moves among that site's pages only.` };
  if (after ? answers(anchor) : isStart(anchor)) return { refused: after ? `${name(anchor)} splits into Yes and No: change its arrows on the map.` : START };
  const already = { refused: `The arrows already put ${name(id)} there: the rows in between belong to another branch.` };
  if (!after && outs.some((o) => o.target === anchor)) return already;

  const like = ins[0] ?? outs[0] as AppEdge | undefined; // the sides the card was joined on, for an arrow that has none to copy
  const link = (source: string, target: string, as?: AppEdge) => makeEdge({ source, target, sourceHandle: as?.sourceHandle ?? like?.sourceHandle ?? 'r', targetHandle: as?.targetHandle ?? like?.targetHandle ?? 'l' });
  const moved = after ? outOf(anchor) : inB;
  es = [...es.map((e) => (!moved.includes(e) ? e : after ? { ...e, source: id } : { ...e, target: id })), after ? link(anchor, id, moved[0]) : link(id, anchor, moved[0])];
  const key = (e: AppEdge) => `${e.source}>${e.target}>${!!e.data?.dashed}`;
  es = es.filter((e, i) => es.findIndex((o) => key(o) === key(e)) === i);
  const sig = (list: AppEdge[]) => list.map((e) => `${key(e)}>${typeof e.label === 'string' ? e.label : ''}`).sort().join('|');
  if (sig(es) === sig(edges)) return already;

  const reaches = (a: string, b: string) => {
    const seen = new Set([a]);
    for (const queue = [a]; queue.length;) {
      const cur = queue.shift()!;
      if (cur === b) return true;
      for (const e of solid(edges)) if (e.source === cur && !seen.has(e.target)) { seen.add(e.target); queue.push(e.target); }
    }
    return false;
  };
  const at = (position: XY) => nodes.map((n) => (n.id === id ? ({ ...n, position } as AppNode) : n));
  // Along one branch (arrows joined the old place and the new one) every row of the Feed keeps its place on the map: the
  // card now read i-th sits where the i-th card sat, so the cards between the two places step one place towards the gap.
  // In front of a row, the moved card is read where that row was read among its siblings.
  if (reaches(id, anchor) || reaches(anchor, id)) {
    const now = feedOrder(after ? nodes : at(byId.get(anchor)!.position), es);
    const placed = trade(nodes, order, now);
    if (feedOrder(placed, es).join() === now.join()) return { nodes: placed, edges: es };
  }
  // From another branch nothing else is shuffled. After a row: the card goes to the nearest free place by the step it now
  // leads to. In front of a row: it takes that row's place, so it is read where the row was, and the row steps aside.
  const aside = (who: string, list: AppNode[], near: XY) => list.map((n) => (n.id === who ? ({ ...n, position: freeSpot(list.filter((o) => o.id !== who), near, 30, sizeOf(n).h) } as AppNode) : n));
  const there = byId.get(anchor)!.position;
  return { nodes: after ? aside(id, nodes, byId.get(outOf(id)[0]?.target ?? anchor)!.position) : aside(anchor, at(there), there), edges: es };
}

/** A new page card, placed where nothing is: to the right of `near` when `beside`, else below it, `across` cards along. */
function pageCard(nodes: AppNode[], id: string, data: StepData, near: AppNode, beside = false, across = 0): StepNode {
  const node: StepNode = { id, type: 'step', position: { x: 0, y: 0 }, data };
  const z = sizeOf(near);
  const grid = (v: number) => Math.round(v / 10) * 10;
  // 300 a card: a multiple of the 10px grid, so the next sibling's spot is still clear of this one once both are snapped to it.
  const at = beside ? { x: near.position.x + z.w + 66, y: near.position.y } : { x: near.position.x + across * 300, y: near.position.y + z.h + 60 };
  return { ...node, position: freeSpot(nodes, { x: grid(at.x), y: grid(at.y) }, 30, estimateHeight(node)) };
}

/**
 * One more page in the site `parentId` belongs to, hanging from it: a card on the map like any other.
 * null when the parent is no page, or the site already has 60 pages.
 */
export function addPage(nodes: AppNode[], parentId: string, id: string, page: { title: string; kind?: string; sections?: Parameters<typeof toSections>[0] }): AppNode[] | null {
  const site = sitePages(nodes, parentId).map((p) => p.node);
  const parent = site.find((n) => n.id === parentId);
  if (!parent || site.length >= 60) return null;
  const sections = toSections(page.sections ?? []);
  const data: StepData = compact({
    label: page.title, kind: 'page' as const, color: KIND_COLOR.page, sections: sections.length ? sections : undefined,
    page: compact({ kind: page.kind, site: site[0].id, parent: parentId === site[0].id ? undefined : parentId }),
  });
  return [...nodes, pageCard(nodes, id, data, parent, false, site.filter((n) => (n.data.page?.parent ?? site[0].id) === parentId && n !== site[0]).length)];
}

/** A page as planned by the library, Claude or the MCP server. `parent`: another page of the plan, by id, by title or by its place in the list. */
export type PagePlan = { id?: string; title: string; kind?: string; parent?: string | number; goal?: string; sections: Parameters<typeof toSections>[0] };

/**
 * A planned site laid on the map. The first page is the home (the home of the site `at` belongs to); every other page
 * becomes a page card hanging from its parent. A page planned with the id of a page the site already has keeps its card,
 * where it is, with everything else on it; the site's other pages go, with their arrows. Standard pages and the home's
 * address stay. `chain` also joins the pages with arrows in the order given (a funnel). null when `at` is no page or
 * the plan is empty.
 */
export function planSite(nodes: AppNode[], edges: AppEdge[], at: string, plan: PagePlan[], opts: { chain?: boolean; site?: Site } = {}): { nodes: AppNode[]; edges: AppEdge[] } | null {
  const old = sitePages(nodes, at).map((p) => p.node);
  const home = old[0];
  plan = plan.slice(0, 60);
  if (!home || !plan.length) return null;
  const mine = new Set(old.slice(1).map((n) => n.id));
  const taken = new Set(nodes.map((n) => n.id));
  const used = new Set([home.id]);
  const ids = plan.map((p, i) => {
    if (!i) return home.id;
    let id = p.id && mine.has(p.id) && !used.has(p.id) ? p.id : '';
    if (!id) {
      const want = [p.id, p.kind].find((x) => x && /^[\w-]{1,40}$/.test(x)) ?? `p${i + 1}`;
      id = want;
      for (let k = 2; taken.has(id); k++) id = `${want}-${k}`;
      taken.add(id);
    }
    used.add(id);
    return id;
  });
  const byRef = new Map<string, string>();
  plan.forEach((p, i) => { byRef.set(p.title.trim().toLowerCase(), ids[i]); byRef.set(ids[i], ids[i]); if (p.id) byRef.set(p.id, ids[i]); });
  const parentOf = (p: PagePlan, i: number) => {
    const up = typeof p.parent === 'number' ? ids[p.parent] : p.parent ? byRef.get(p.parent) ?? byRef.get(p.parent.trim().toLowerCase()) : undefined;
    return up && up !== ids[i] && up !== home.id ? up : undefined;
  };
  const sections = (p: PagePlan) => { const list = toSections(p.sections); return list.length ? list : undefined; };
  const gone = new Set([...mine].filter((id) => !used.has(id)));
  const page = compact({ ...home.data.page, kind: plan[0].kind || home.data.page?.kind });
  // A card the plan changes will be measured again: until then its height is the estimate, so nothing is placed where it will grow.
  let out: AppNode[] = nodes.filter((n) => !gone.has(n.id)).map((n) => (n.id === home.id ? {
    ...home, measured: undefined, data: compact({
      ...home.data, sections: sections(plan[0]), note: home.data.note || plan[0].goal || undefined,
      page: Object.keys(page).length ? page : undefined, site: opts.site ? { ...home.data.site, ...opts.site } : home.data.site,
    }),
  } : n));
  const across = new Map<string, number>();
  plan.forEach((p, i) => {
    if (!i) return;
    const prev = out.find((n): n is StepNode => n.id === ids[i] && n.type === 'step');
    const up = parentOf(p, i);
    const data: StepData = compact({
      ...(prev?.data ?? { kind: 'page' as const, color: KIND_COLOR.page }), label: p.title.slice(0, 200), note: p.goal || prev?.data.note,
      sections: sections(p), page: compact({ kind: p.kind || undefined, site: home.id, parent: up, keep: prev?.data.page?.keep }),
    });
    if (prev) { out = out.map((n) => (n === prev ? { ...prev, measured: undefined, data } : n)); return; }
    const near = out.find((n) => n.id === (opts.chain ? ids[i - 1] : up)) ?? out.find((n) => n.id === home.id)!;
    out = [...out, pageCard(out, ids[i], data, near, opts.chain, across.get(near.id) ?? 0)];
    across.set(near.id, (across.get(near.id) ?? 0) + 1);
  });
  let lines = edges.filter((e) => !gone.has(e.source) && !gone.has(e.target));
  if (opts.chain) for (let i = 1; i < ids.length; i++) {
    const [a, b] = [ids[i - 1], ids[i]];
    if (!lines.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a))) lines = [...lines, makeEdge({ id: `site-${a}-${b}`, source: a, target: b, sourceHandle: 'r', targetHandle: 'l' })];
  }
  return { nodes: out, edges: lines };
}

/**
 * Where a new card can go near a point without touching any piece: the point itself if it is free,
 * else the nearest free spot on rings around it, a card-and-a-gap apart. The point is the card's top-left; `h` is the
 * new card's height when it is known to be taller than most.
 */
export function freeSpot(nodes: AppNode[], at: XY, gap = 30, h = CARD.h, w = CARD.w, boxes: Solid[] = solids(nodes, true)): XY {
  const free = (p: XY) => !blocker(boxes, p, { w, h }, gap);
  if (free(at)) return at;
  const dx = w + gap, dy = h + gap;
  for (let ring = 1; ring <= 12; ring++) {
    const spots: XY[] = [];
    for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) === ring) spots.push({ x: at.x + i * dx, y: at.y + j * dy });
    }
    spots.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
    const hit = spots.find(free);
    if (hit) return hit;
  }
  return at;
}

/* ---------- Building a map by hand: the next card already connected, a card on an arrow, where an arrow was let go ---------- */

export type Side = 't' | 'r' | 'b' | 'l';
/** Something a new card must keep off, and by how much when not by the usual gap. */
type Solid = Box & { gap?: number };
const ALONG = 70; // between a card and the next one along the flow (66px once snapped to the grid beside a 264px card)
const BESIDE = 40; // between two cards that follow the same card
const STRIP = 36; // a lane's title strip (routes.ts)
const grid = (v: number) => Math.round(v / 10) * 10;
/** On the canvas's 10px grid, as a card that is dragged lands (a free spot found a card-and-a-gap away is not on it by itself). */
const onGrid = (p: XY): XY => ({ x: grid(p.x), y: grid(p.y) });
const mid = (r: Box): XY => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const isPiece = (n: AppNode | undefined): n is StepNode | Extract<AppNode, { type: 'decision' }> => n?.type === 'step' || n?.type === 'decision';
/** A card or a decision that is on the map: not a page a folded site keeps off it. */
const onMap = (n: AppNode) => isPiece(n) && !n.hidden;

/** What a new card keeps off: every card and decision; unless `piecesOnly`, every sticky note (12px) and the title strip of every lane too. */
function solids(nodes: AppNode[], piecesOnly = false): Solid[] {
  return nodes.flatMap((n): Solid[] => (n.hidden ? [] : isPiece(n) ? [rectOf(n)] : piecesOnly ? [] : n.type === 'lane' ? [{ ...n.position, w: n.width ?? 0, h: STRIP, gap: 0 }] : [{ ...rectOf(n), gap: 12 }]));
}
/** The first thing a card of this size would touch at `p`. */
function blocker(boxes: Solid[], p: XY, z: { w: number; h: number }, gap: number): Solid | undefined {
  return boxes.find((b) => { const g = b.gap ?? gap; return !(p.x + z.w + g <= b.x || b.x + b.w + g <= p.x || p.y + z.h + g <= b.y || b.y + b.h + g <= p.y); });
}

/** A map reads left to right when its cards spread further across than down. */
const isWide = (pieces: AppNode[]) => {
  const xs = pieces.map((n) => n.position.x), ys = pieces.map((n) => n.position.y);
  return Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
};

/**
 * Which way the flow runs at a card: the sides its own arrows use (a loop back does not count), else the sides the
 * map's arrows use, else the shape of the map. With no `id`: the map as a whole.
 */
export function flowDir(nodes: AppNode[], edges: AppEdge[], id?: string): Direction {
  const across = (h: string | null | undefined) => (h === 'r' || h === 'l' ? 1 : h === 't' || h === 'b' ? -1 : 0);
  const forward = edges.filter((e) => !e.data?.dashed);
  const own = forward.reduce((sum, e) => sum + (e.source === id ? across(e.sourceHandle) : e.target === id ? across(e.targetHandle) : 0), 0);
  const all = own || forward.reduce((sum, e) => sum + across(e.sourceHandle), 0);
  return all ? (all > 0 ? 'LR' : 'TB') : isWide(nodes.filter(isPiece)) ? 'LR' : 'TB';
}

/** The sides an arrow from `a` to `b` leaves and enters: the two that face each other, across when the cards are further apart that way. */
export function facing(a: AppNode, b: AppNode): [Side, Side] {
  const p = mid(rectOf(a)), q = mid(rectOf(b));
  const dx = q.x - p.x, dy = q.y - p.y;
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? ['r', 'l'] : ['l', 'r']) : dy >= 0 ? ['b', 't'] : ['t', 'b'];
}

/** The answer a decision's next arrow gets: Yes, then No, then none. */
export function nextAnswer(edges: AppEdge[], source: string): 'Yes' | 'No' | undefined {
  const given = edges.filter((e) => e.source === source).map((e) => answerOf(e.label));
  return !given.includes('yes') ? 'Yes' : !given.includes('no') ? 'No' : undefined;
}

/** A lane grows to hold a new card: the lane the card's middle is in, else the lane of the card it follows when it reaches into it. */
function hold(nodes: AppNode[], card: AppNode, from?: AppNode): AppNode[] {
  const lanes = nodes.filter((n): n is LaneNode => n.type === 'lane');
  const c = rectOf(card);
  const theirs = from && laneOf(from, lanes);
  const reaches = theirs && c.x < theirs.position.x + (theirs.width ?? 0) && theirs.position.x < c.x + c.w && c.y < theirs.position.y + (theirs.height ?? 0) && theirs.position.y < c.y + c.h;
  const lane = laneOf(card, lanes) ?? (reaches ? theirs : undefined);
  if (!lane) return nodes;
  const x = Math.min(lane.position.x, c.x - 20), y = Math.min(lane.position.y, c.y - 40);
  const width = Math.max(lane.position.x + (lane.width ?? 0), c.x + c.w + 24) - x, height = Math.max(lane.position.y + (lane.height ?? 0), c.y + c.h + 24) - y;
  return nodes.map((n) => (n === lane ? { ...lane, position: { x, y }, width, height } : n));
}

/**
 * Where the next card after `sourceId` goes, and the sides its arrow uses. The first one out sits beside its source,
 * in the same row (below it, on a map that runs top to bottom); when the source already leads somewhere, under the
 * last card it leads to (beside it, top to bottom). From there it moves on, the same way, past anything it would touch.
 */
export function nextSpot(nodes: AppNode[], edges: AppEdge[], sourceId: string, z = { w: CARD.w, h: 100 }): { position: XY; sourceHandle: Side; targetHandle: Side } | null {
  const src = nodes.find((n) => n.id === sourceId);
  if (!isPiece(src)) return null;
  const down = flowDir(nodes, edges, sourceId) === 'TB';
  const s = rectOf(src);
  // The cards it already leads to, further along the flow.
  const kids = edges.filter((e) => e.source === sourceId && !e.data?.dashed).map((e) => nodes.find((n) => n.id === e.target))
    .filter(isPiece).map(rectOf).filter((k) => (down ? k.y >= s.y + s.h : k.x >= s.x + s.w));
  const last = kids.sort((a, b) => (down ? b.x + b.w - a.x - a.w : b.y + b.h - a.y - a.h))[0];
  const p = down
    ? { x: grid(last ? last.x + last.w + BESIDE : s.x + (s.w - z.w) / 2), y: grid(last ? last.y : s.y + s.h + ALONG) }
    : { x: grid(last ? last.x : s.x + s.w + ALONG), y: grid(last ? last.y + last.h + BESIDE : s.y) };
  const boxes = solids(nodes);
  for (let i = 0; i < 200; i++) {
    const hit = blocker(boxes, p, z, 30);
    if (!hit) break;
    if (down) p.x = Math.ceil((hit.x + hit.w + (hit.gap ?? 30)) / 10) * 10; else p.y = Math.ceil((hit.y + hit.h + (hit.gap ?? 30)) / 10) * 10;
  }
  return { position: p, sourceHandle: down ? 'b' : 'r', targetHandle: down ? 't' : 'l' };
}

/** `card` (its position is worked out here) added after `sourceId`, connected: a decision's arrow gets its next free answer. null when the source is no card. */
export function addNext(nodes: AppNode[], edges: AppEdge[], sourceId: string, card: AppNode): { nodes: AppNode[]; edges: AppEdge[] } | null {
  const spot = nextSpot(nodes, edges, sourceId, sizeOf(card));
  const src = nodes.find((n) => n.id === sourceId);
  if (!spot || !src) return null;
  const placed = { ...card, position: spot.position } as AppNode;
  return {
    nodes: hold([...nodes, placed], placed, src),
    edges: [...edges, makeEdge({ source: sourceId, target: card.id, sourceHandle: spot.sourceHandle, targetHandle: spot.targetHandle, label: src.type === 'decision' ? nextAnswer(edges, sourceId) : undefined })],
  };
}

/**
 * `card` added where an arrow dragged out of `sourceId` (from its side `handle`) was let go, at `p`: the arrow runs into
 * the side that faces where it came from, and the card moves to the nearest free spot if it would touch something.
 */
export function addAt(nodes: AppNode[], edges: AppEdge[], sourceId: string, handle: string | null | undefined, p: XY, card: AppNode): { nodes: AppNode[]; edges: AppEdge[] } | null {
  const src = nodes.find((n) => n.id === sourceId);
  if (!isPiece(src)) return null;
  const z = sizeOf(card);
  const from = mid(rectOf(src));
  const dx = p.x - from.x, dy = p.y - from.y;
  const into: Side = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'l' : 'r') : dy >= 0 ? 't' : 'b';
  const at = { x: grid(into === 'l' ? p.x : into === 'r' ? p.x - z.w : p.x - z.w / 2), y: grid(into === 't' ? p.y : into === 'b' ? p.y - z.h : p.y - z.h / 2) };
  const placed = { ...card, position: onGrid(freeSpot(nodes, at, 30, z.h, z.w, solids(nodes))) } as AppNode;
  return {
    nodes: hold([...nodes, placed], placed),
    edges: [...edges, makeEdge({ source: sourceId, target: card.id, sourceHandle: handle ?? facing(src, placed)[0], targetHandle: into, label: src.type === 'decision' ? nextAnswer(edges, sourceId) : undefined })],
  };
}

/**
 * `card` put on an arrow, between its two ends: source to card, card to target. The label stays on the half that leaves
 * the source (a decision's "Yes" still leaves the decision); a loop back stays dashed on the half that goes back; a
 * decision put there answers "Yes" towards the target.
 * On an arrow that runs forward the card takes a place in the target's row (its column, top to bottom). When the gap
 * between the two is too small, everything from the target on moves along by what is missing: cards, notes and lanes
 * keep their places to each other, and a lane the cut runs through grows. Any other arrow (a loop back, two cards one
 * above the other on a left-to-right map) gets the card at the nearest free spot to its middle, and nothing moves.
 * null when the arrow is not there.
 */
export function insertOnEdge(nodes: AppNode[], edges: AppEdge[], edgeId: string, card: AppNode): { nodes: AppNode[]; edges: AppEdge[] } | null {
  const e = edges.find((x) => x.id === edgeId);
  const src = nodes.find((n) => n.id === e?.source), tgt = nodes.find((n) => n.id === e?.target);
  if (!e || !isPiece(src) || !isPiece(tgt)) return null;
  const s = rectOf(src), t = rectOf(tgt), z = sizeOf(card);
  const [out] = facing(src, tgt);
  const forward = out === 'r' ? t.x >= s.x + s.w : out === 'b' ? t.y >= s.y + s.h : false;
  let placed: AppNode;
  let sides: [Side, Side];
  if (forward) {
    const [a, len] = out === 'r' ? (['x', 'w'] as const) : (['y', 'h'] as const);
    const cut = t[a];
    const room = cut - (s[a] + s[len]);
    const by = Math.max(0, Math.ceil((z[len] + 2 * ALONG - 10 - room) / 10) * 10); // 2 x 66px once on the grid
    if (by) nodes = nodes.map((n) => {
      if (n.position[a] >= cut) return { ...n, position: { ...n.position, [a]: n.position[a] + by } } as AppNode;
      const far = n.type === 'lane' ? n.position[a] + ((a === 'x' ? n.width : n.height) ?? 0) : 0;
      return n.type === 'lane' && far > cut ? { ...n, [a === 'x' ? 'width' : 'height']: far + by - n.position[a] } : n;
    });
    const along = grid(s[a] + s[len] + (room + by - z[len]) / 2);
    const at = out === 'r' ? { x: along, y: grid(t.y) } : { x: grid(t.x + (t.w - z.w) / 2), y: along };
    placed = { ...card, position: onGrid(freeSpot(nodes, at, 30, z.h, z.w, solids(nodes))) } as AppNode;
    sides = out === 'r' ? ['l', 'r'] : ['t', 'b'];
  } else {
    const m = { x: (mid(s).x + mid(t).x) / 2, y: (mid(s).y + mid(t).y) / 2 };
    placed = { ...card, position: onGrid(freeSpot(nodes, { x: m.x - z.w / 2, y: m.y - z.h / 2 }, 30, z.h, z.w, solids(nodes))) } as AppNode;
    sides = [facing(src, placed)[1], facing(placed, nodes.find((n) => n.id === tgt.id)!)[0]];
  }
  const label = typeof e.label === 'string' ? e.label : undefined;
  const halves = [
    makeEdge({ id: e.id, source: e.source, target: card.id, sourceHandle: e.sourceHandle, targetHandle: sides[0], label }),
    makeEdge({ source: card.id, target: e.target, sourceHandle: sides[1], targetHandle: e.targetHandle, dashed: e.data?.dashed, label: card.type === 'decision' ? 'Yes' : undefined }),
  ];
  return { nodes: hold([...nodes, placed], placed, src), edges: edges.flatMap((x) => (x === e ? halves : [x])) };
}

/**
 * What usually comes next, by the kind of the card a new step follows: the first row of the insert menu, before every
 * other kind. Product knowledge, kept in this one table:
 * a channel sends people to a page (an ad also to its own lead form or a chat); a page asks for something (a form, a
 * booking, a payment); a form answers with a thank-you page and an email, and feeds a list; an email, a message or a
 * call moves people to the next conversation or to the booking; a booking is confirmed and then held; a payment is
 * thanked and is often the goal; a list, a system or a task sets off the next message. Nothing usually follows a goal.
 * An email's own next email is the menu's first entry there ("Next email in the sequence"), so it is not listed.
 */
export const USUALLY_NEXT: Partial<Record<Kind | 'decision', Kind[]>> = {
  start: ['ad', 'social', 'content'],
  ad: ['page', 'form', 'message'],
  social: ['page', 'message', 'content'],
  content: ['page', 'form', 'email'],
  community: ['page', 'message', 'call'],
  page: ['form', 'booking', 'payment'],
  form: ['page', 'email', 'data'],
  email: ['page', 'call', 'booking'],
  message: ['call', 'booking', 'page'],
  call: ['booking', 'payment', 'email'],
  booking: ['email', 'message', 'call'],
  payment: ['page', 'email', 'goal'],
  data: ['email', 'message', 'system'],
  system: ['email', 'task', 'data'],
  task: ['call', 'email', 'message'],
  decision: ['email', 'call', 'page'],
};

/** A point part of the way along a line drawn corner to corner: 0 its start, 1 its end. */
function partWay(points: XY[], part: number): XY {
  const len = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y);
  let left = part * points.slice(1).reduce((sum, p, i) => sum + len(points[i], p), 0);
  for (let i = 1; i < points.length; i++) {
    const d = len(points[i - 1], points[i]);
    if (left <= d && d > 0) return { x: points[i - 1].x + ((points[i].x - points[i - 1].x) * left) / d, y: points[i - 1].y + ((points[i].y - points[i - 1].y) * left) / d };
    left -= d;
  }
  return points[points.length - 1];
}

/**
 * Where an arrow's "+" sits: halfway along the line, or the nearest part of it (no closer to an end than a fifth of
 * the line) that is clear of the arrow's label (`w` wide, centred on x, y). r: half the size of the "+", in the map's
 * px: it keeps its size on screen, so it takes more of the map when zoomed out. When nothing is clear, the middle.
 */
export function plusSpot(points: XY[], label?: { x: number; y: number; w: number }, r = 12): XY {
  for (let off = 0; off <= 0.3; off += 0.05) for (const part of off ? [0.5 - off, 0.5 + off] : [0.5]) {
    const p = partWay(points, part);
    if (!label || Math.abs(p.x - label.x) > label.w / 2 + r + 6 || Math.abs(p.y - label.y) > r + 14) return p;
  }
  return partWay(points, 0.5);
}

/**
 * Where a lane's title sits so that no card or note covers it. Its usual place is the lane's top left; when something
 * lies over that it moves right along the lane's top strip, past what is in the way; when the whole strip is taken it
 * sits just above the lane's top edge, and moves right there too. The answer is the shift from the usual place
 * (0, 0 when nothing is free at all: then it stays where people look for it).
 */
export function laneTitleShift(lane: Box, label: string, solid: Box[]): XY {
  const rows = label.split('\n');
  const w = Math.min(Math.max(...rows.map((r) => r.length)) * 7.6 + 18, lane.w - 32), h = rows.length * 16.5 + 6;
  const x0 = lane.x + 16, y0 = lane.y + 12, end = lane.x + lane.w - 16;
  for (const y of [y0, lane.y - h - 6]) {
    for (let x = x0, tries = 0; x + w <= end && tries < 16; tries++) {
      const hit = solid.find((c) => x < c.x + c.w + 6 && c.x - 6 < x + w && y < c.y + c.h + 4 && c.y - 4 < y + h);
      if (!hit) return { x: x - x0, y: y - y0 };
      x = hit.x + hit.w + 8;
    }
  }
  return { x: 0, y: 0 };
}
