/*
 * Start from a website: a scan (src/scan.ts) and the findings the person ticked, as a new map. Pure. Nothing is guessed:
 * only a ticked finding becomes a card, every card says where its proof is, and what a website cannot show is a sticky
 * note beside the map, never a card.
 */
import { KIND_COLOR, compact, makeEdge, type AppEdge, type AppNode, type Kind, type MapDoc, type NoteNode, type StepData, type StepNode } from './model.ts';
import { arrange, sizeOf } from './flow.ts';
import { platformById } from './platforms.ts';
import { pageKey, type Finding, type Scan } from './scan.ts';

export type Whose = 'mine' | 'competitor';
/** The site pages a map gets under its home: the rest are named in its description. */
export const SITE_PAGES = 12;

/** The groups of the findings list, in its order. A channel and a capture step are ticked to start with. */
export const GROUPS = [['channels', 'Channels'], ['capture', 'Capture'], ['shop', 'Shop'], ['measured', 'Measured on the site']] as const;
export type Group = (typeof GROUPS)[number][0];
export const groupOf = (f: Finding): Group => (f.kind === 'ad' || f.kind === 'social' ? 'channels' : f.kind === 'payment' ? 'shop' : f.kind === 'data' ? 'measured' : 'capture');
/** Ticked before the person touches anything: channels, capture and the shop. What is measured is a fact, ticked by hand. */
export const tickedFirst = (fs: Finding[]) => fs.filter((f) => groupOf(f) !== 'measured').map((f) => f.id);

export const domainOf = (site: string) => new URL(site).hostname.replace(/^www\./, '');
const tagManager = (u: URL) => (u.hostname === 'www.googletagmanager.com' ? u.searchParams.get('id') : null);
/** Where a proof sits, in words: "the home page", "/contact", "the Tag Manager container GTM-ABC". */
export function placeOf(where: string, site: string): string {
  const u = new URL(where);
  const gtm = tagManager(u);
  if (gtm) return `the Tag Manager container ${gtm}`;
  return pageKey(where) === pageKey(site) ? 'the home page' : `${u.pathname}${u.search}`;
}
/** "on the home page", "in the Tag Manager container GTM-ABC". */
const seenAt = (f: Finding, site: string) => { const at = placeOf(f.where, site); return `${at.startsWith('the Tag') ? 'in' : 'on'} ${at}`; };
/** A finding's proof in plain words, for its card: "Linked from /contact", "Found: Meta pixel on the home page". */
export function proofLine(f: Finding, site: string): string {
  const how = f.proof.slice(0, f.proof.indexOf(':'));
  const more = f.pages.length > 1 ? ` (seen on ${f.pages.length} pages)` : '';
  if (how === 'link') return `Linked from ${placeOf(f.where, site)}${more}`;
  if (how === 'form') return `Found: a form that asks for an email ${seenAt(f, site)}${more}`;
  return `Found: ${f.label} ${seenAt(f, site)}${more}`;
}
/**
 * A site page's name for its card. A <title> often carries the brand after a separator ("Coffee Subscription | Death Wish
 * Coffee Co.") and shouts ("SAVE 20% OFF DIGITAL GIFT CARDS"): keep the part before the separator, in sentence case when
 * it is all capitals. No title, or nothing left: the last part of the address ("/pages/store-locator" -> "Store locator").
 */
export function pageName(title: string, url: string): string {
  const path = new URL(url).pathname;
  let t = (title || '').replace(/\s+/g, ' ').trim();
  if (t === path) t = '';
  const cut = t.split(/\s+[|·•–—-]\s+/)[0]?.trim() ?? '';
  if (cut.length >= 3) t = cut;
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters.length > 6 && letters === letters.toUpperCase()) t = t.charAt(0) + t.slice(1).toLowerCase();
  if (t) return t;
  const last = decodeURIComponent(path.split('/').filter(Boolean).pop() ?? '').replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').trim();
  return last ? last.charAt(0).toUpperCase() + last.slice(1) : path;
}
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const plainLabel = (f: Finding) => f.label.replace(/\s*\(.*\)$/, '');

/** The map a scan proves, from the findings ticked (`picked`, by id). Always a new map: it has no id. */
export function siteMap(scan: Scan, picked: string[], whose: Whose): MapDoc {
  const domain = domainOf(scan.site);
  const ticked = scan.findings.filter((f) => picked.includes(f.id));
  const step = (id: string, d: Omit<StepData, 'color'>): StepNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: compact({ ...d, color: KIND_COLOR[d.kind] }) });

  const channels = ticked.filter((f) => groupOf(f) === 'channels').map((f) =>
    step(`ch-${f.id}`, { kind: f.kind, label: platformById(f.platform)?.name ?? plainLabel(f), platform: f.platform, note: proofLine(f, scan.site) }));
  // A list tool (Mailchimp, Klaviyo) on the site is where people sign up: a form. A chat is someone writing in: a lead.
  // A list tool proved by the address the email form sends to is that same form: one card.
  const form = ticked.find((f) => f.id === 'email-form');
  const sentTo = (t: Finding) => { try { return !!form && t.kind === 'email' && t.proof.startsWith('link: ') && form.proof.includes(new URL(t.proof.slice(6)).hostname); } catch { return false; } };
  const tool = ticked.find(sentTo);
  const captures = ticked.filter((f) => (groupOf(f) === 'capture' || groupOf(f) === 'shop') && f !== tool).map((f) => {
    const kind: Kind = f.kind === 'email' ? 'form' : f.kind;
    const via = f === form ? tool : f.kind === 'email' ? f : undefined;
    return step(`cap-${f.id}`, {
      kind, label: via ? `Email signup (${plainLabel(via)})` : plainLabel(f), platform: via?.platform ?? f.platform,
      note: `${proofLine(f, scan.site)}${f === form && tool ? `, sending to ${plainLabel(tool)}` : ''}`, lead: kind === 'message' ? true : undefined,
    });
  });
  const homeKey = pageKey(scan.site);
  const others = scan.pages.filter((p) => pageKey(p.url) !== homeKey);
  const home = step('home', { kind: 'page', label: 'Home page', url: scan.site, page: { kind: 'home' }, note: `Found: the home page, ${scan.site}` });
  const pages = others.slice(0, SITE_PAGES).map((p, i) => {
    const path = new URL(p.url).pathname;
    return step(`pg${i + 1}`, { kind: 'page', label: short(pageName(p.title, p.url), 60), url: p.url, page: { site: 'home' }, note: `Found: ${path} on the site` });
  });

  // What is measured is no card: a line in "fires" of the page (or the capture step) it was found on, else the description.
  const loose: string[] = [];
  for (const f of ticked.filter((x) => groupOf(x) === 'measured')) {
    const key = /^https?:/.test(f.where) && !tagManager(new URL(f.where)) ? pageKey(f.where) : '';
    const on = [home, ...pages].find((n) => n.data.url && pageKey(n.data.url) === key) ?? captures.find((n) => ticked.some((c) => `cap-${c.id}` === n.id && pageKey(c.where) === key));
    if (on) on.data.fires = [...(on.data.fires ?? []), short(f.label, 80)].slice(0, 8);
    else loose.push(`${f.label} (${seenAt(f, scan.site)})`);
  }

  const start = step('start', { kind: 'start', label: 'Start' });
  const goal = step('goal', { kind: 'goal', label: 'Goal', note: 'The site does not say what counts as a win here: write it in.' });
  const arrow = (a: StepNode, b: StepNode) => makeEdge({ id: `${a.id}>${b.id}`, source: a.id, target: b.id, sourceHandle: 'r', targetHandle: 'l' });
  const edges: AppEdge[] = [
    ...(channels.length ? channels.flatMap((c) => [arrow(start, c), arrow(c, home)]) : [arrow(start, home)]),
    ...(captures.length ? captures.flatMap((c) => [arrow(home, c), arrow(c, goal)]) : [arrow(home, goal)]),
  ];
  const laid = arrange([start, ...channels, home, ...captures, goal], edges, 'LR');
  // The site's pages in one column under its home: the home's column holds nothing else, so they touch no step of the
  // journey, and the journey keeps its shape (laid out with them, a dozen pages pushed the capture steps far down).
  const at = laid.nodes.find((n) => n.id === 'home')!.position;
  let below = at.y + sizeOf(home).h + 40;
  for (const p of pages) { p.position = { x: at.x, y: below }; below += sizeOf(p).h + 30; }
  laid.nodes.push(...pages);

  // The questions, one sticky note each, in a column right of the map: far enough off that no note belongs to a card.
  const boxes = laid.nodes.map((n) => ({ ...n.position, ...sizeOf(n) }));
  const right = Math.max(...boxes.map((b) => b.x + b.w)) + 120;
  let y = Math.min(...boxes.map((b) => b.y));
  const notes: NoteNode[] = scan.questions.map((text, i) => {
    // ponytail: about 26 letters a line at 240px; a note grows to show all its words, so a high guess only leaves air.
    const height = 56 + Math.ceil(text.length / 26) * 20;
    const n: NoteNode = { id: `q${i + 1}`, type: 'note', position: { x: right, y }, width: 240, height, data: { text, color: 'sky' } };
    y += height + 24;
    return n;
  });

  const left = others.length - pages.length;
  const description = [
    whose === 'competitor' ? `A competitor's site, ${domain}: what its own pages prove.` : `What ${domain}'s own pages prove.`,
    'Only what was ticked is a card, and each card says where its proof is. The notes are what a website cannot show.',
    loose.length ? `Measured: ${loose.join('; ')}.` : '',
    left > 0 ? `${left} more page${left === 1 ? '' : 's'} of the site ${left === 1 ? 'is' : 'are'} left off the map (it shows the first ${SITE_PAGES}).` : '',
  ].filter(Boolean).join(' ');
  return {
    version: 1, name: whose === 'competitor' ? `Competitor: ${domain}` : domain, description: short(description, 600),
    nodes: [...(laid.nodes as AppNode[]), ...notes], edges: laid.edges,
  };
}
