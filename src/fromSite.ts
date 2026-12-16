/*
 * Start from a website: a scan (src/scan.ts) and the findings the person ticked, as a new map. Pure. Nothing is guessed:
 * only a ticked finding becomes a card, every card says where its proof is, and what a website cannot show is a sticky
 * note beside the map, never a card.
 */
import { KIND_COLOR, compact, makeEdge, type AppEdge, type AppNode, type Kind, type MapDoc, type NoteColor, type NoteNode, type StepData, type StepNode } from './model.ts';
import { arrange, sizeOf } from './flow.ts';
import { platformById } from './platforms.ts';
import { RULES, pageKey, type Finding, type Scan } from './scan.ts';

/** Whose site was read: the person's own, a client's (the person draws it for them), or a competitor's. */
export type Whose = 'mine' | 'client' | 'competitor';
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
/** Where a proof sits, in words: "the home page", "/contact", "the Tag Manager container GTM-ABC", "the Google tag GT-ABC", "the script /assets/app.js". */
export function placeOf(where: string, site: string): string {
  const u = new URL(where);
  const gtm = tagManager(u);
  if (gtm) return gtm.startsWith('GT-') ? `the Google tag ${gtm}` : `the Tag Manager container ${gtm}`;
  if (/\.m?js$/i.test(u.pathname)) return `the script ${u.pathname}`;
  return pageKey(where) === pageKey(site) ? 'the home page' : `${u.pathname}${u.search}`;
}
/** "on the home page", "in the Tag Manager container GTM-ABC". */
const seenAt = (f: Finding, site: string) => { const at = placeOf(f.where, site); return `${/^the (?:Tag|Google tag|script) /.test(at) ? 'in' : 'on'} ${at}`; };
/** What is measured, as a line: its label, and "after cookie consent" when its proof says it waits for it (it may never fire). */
const measuredLabel = (f: Finding) => (/^[^:]*, loads after cookie consent/.test(f.proof) ? `${f.label}, after cookie consent` : f.label);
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
/** The questions, one sticky note each, in a column right of the map: far enough off that no note belongs to a card. */
export function questionNotes(nodes: AppNode[], questions: string[]): NoteNode[] {
  const boxes = nodes.filter((n) => n.type !== 'note').map((n) => ({ ...n.position, ...sizeOf(n) }));
  if (!boxes.length || !questions.length) return [];
  const right = Math.max(...boxes.map((b) => b.x + b.w)) + 120;
  let y = Math.min(...boxes.map((b) => b.y));
  return questions.map((text, i) => {
    // ponytail: about 26 letters a line at 240px; a note grows to show all its words, so a high guess only leaves air.
    const height = 56 + text.split('\n').reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 26)), 0) * 20;
    const n: NoteNode = { id: `q${i + 1}`, type: 'note', position: { x: right, y }, width: 240, height, data: { text, color: 'sky' } };
    y += height + 24;
    return n;
  });
}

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
    if (on) on.data.fires = [...(on.data.fires ?? []), short(measuredLabel(f), 80)].slice(0, 8);
    else loose.push(`${measuredLabel(f)} (${seenAt(f, scan.site)})`);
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

  const notes = questionNotes(laid.nodes, scan.questions);

  const left = others.length - pages.length;
  const description = [
    whose === 'competitor' ? `A competitor's site, ${domain}: what its own pages prove.` : `What ${domain}'s own pages prove.`,
    'Only what was ticked is a card, and each card says where its proof is. The notes are what a website cannot show.',
    loose.length ? `Measured: ${loose.join('; ')}.` : '',
    left > 0 ? `${left} more page${left === 1 ? '' : 's'} of the site ${left === 1 ? 'is' : 'are'} left off the map (it shows the first ${SITE_PAGES}).` : '',
  ].filter(Boolean).join(' ');
  return {
    version: 1, name: mapName(scan, whose), description: short(description, 600),
    nodes: [...(laid.nodes as AppNode[]), ...notes], edges: laid.edges,
  };
}
const mapName = (scan: Scan, whose: Whose) => (whose === 'competitor' ? `Competitor: ${domainOf(scan.site)}` : domainOf(scan.site));

// ---------- Draw a strategy with Claude ----------
// The scan as a prompt, then the rule enforced on what comes back: a card either carries a proof the scan holds, or says
// it is a proposal. Claude cannot make a guess read as found.

export const strategyName = (scan: Scan, whose: Whose) => `${mapName(scan, whose)} strategy`;
const PROPOSED = 'Proposed: ';
const SAID = 'Said: ';
export type Origin = 'found' | 'said' | 'proposed';
/**
 * Where a card of a map drawn from a website comes from, read from the start of its description: seen on the site, said
 * by the person (it exists, the site cannot prove it), or Claude's proposal.
 */
export const originOf = (note?: string): Origin | undefined =>
  !note ? undefined : note.startsWith(PROPOSED) ? 'proposed' : note.startsWith(SAID) ? 'said' : /^(Found:|Linked from )/.test(note) ? 'found' : undefined;
/** "It exists" (to 'said') and "Back to proposed": a description's "Proposed: " made "Said: ", or back. Any other description is left as it is. */
export function swapOrigin(note: string | undefined, to: 'said' | 'proposed'): string | undefined {
  const [from, into] = to === 'said' ? [PROPOSED, SAID] : [SAID, PROPOSED];
  return note?.startsWith(from) ? into + note.slice(from.length) : note;
}
/** A proof line without its "(seen on n pages)": what a card's description must start with to count as found. */
const proofStart = (f: Finding, site: string) => proofLine(f, site).replace(/ \(seen on \d+ pages\)$/, '');

/**
 * The brief: what the person says about the business, which no website proves. For a competitor's site it is about the
 * person's own business. answers: each scan question (its exact text) to the answer. An empty string is "not said".
 * rivals: up to two competitors' addresses, as typed, read next to the site to compare (compareSites).
 */
export type Brief = { goal: string; offer: string; audience: string; budget: string; time: string; answers: Record<string, string>; rivals: string[] };
export const NO_BRIEF: Brief = { goal: '', offer: '', audience: '', budget: '', time: '', answers: {}, rivals: [] };
export const RIVALS = 2;
/** The brief's fields in order: key, label in the dialog, its hint, and its name on a line of the prompt and the note. */
export const BRIEF_FIELDS = [
  ['goal', 'Goal', 'What should this funnel get? e.g. booked calls, sales', 'Goal'],
  ['offer', 'What is sold and its price', 'The offer, and what it costs', 'Offer and price'],
  ['audience', 'Who it is for', 'The people who buy it', 'Audience'],
  ['budget', 'Ad budget per month', 'What can go on ads, or none', 'Ad budget per month'],
  ['time', 'Time each week', 'The hours there are for it', 'Time each week'],
] as const;
/** "Goal: booked calls", one per field said. */
export const briefLines = (b: Brief) => BRIEF_FIELDS.filter(([k]) => b[k].trim()).map(([k, , , name]) => `${name}: ${b[k].trim()}`);
/** The questions answered, in the scan's order. */
const answeredOf = (b: Brief, questions: string[]) => questions.filter((q) => b.answers[q]?.trim());

/** Where a brief is kept in this browser, per site: its domain. */
export const briefKey = (site: string) => `sitemap-studio:brief:${domainOf(site)}`;
/** The brief kept for a site, for its scan's questions: an answer is kept only for a question asked again. Nothing kept, or broken: empty. */
export function readBrief(store: Pick<Storage, 'getItem'>, site: string, questions: string[]): Brief {
  let o: Partial<Brief> = {};
  try { o = JSON.parse(store.getItem(briefKey(site)) ?? '{}') ?? {}; } catch { /* broken: start empty */ }
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const answers = Object.fromEntries(questions.filter((q) => text(o.answers?.[q])).map((q) => [q, text(o.answers![q])]));
  const rivals = Array.isArray(o.rivals) ? o.rivals.map(text).slice(0, RIVALS) : [];
  return { goal: text(o.goal), offer: text(o.offer), audience: text(o.audience), budget: text(o.budget), time: text(o.time), answers, rivals };
}
export const keepBrief = (store: Pick<Storage, 'setItem'>, site: string, b: Brief) => store.setItem(briefKey(site), JSON.stringify(b));

// ---------- Compare with competitors ----------
/** What a site has, by rule (a container's id dropped, so two GTM containers are one thing): its plain name. */
function haveOf(fs: Finding[]): Map<string, string> {
  return new Map(fs.map((f) => {
    const r = RULES.find((x) => f.id === x.id || (x.each && f.id.startsWith(`${x.id}-`)));
    return [r?.id ?? f.id, (r?.label ?? f.label).replace(/\s*\(.*\)$/, '')];
  }));
}
/**
 * The site against its competitors, from what each one's pages prove: what only they have (with who), what only this
 * site has, what both have. This site counts what was ticked and what is measured (measured starts unticked, yet was seen).
 */
export function compareSites(scan: Scan, picked: string[], rivals: Scan[]): { onlyThem: string[]; onlyYou: string[]; both: string[] } {
  const mine = haveOf(scan.findings.filter((f) => picked.includes(f.id) || groupOf(f) === 'measured'));
  const theirs = new Map<string, { name: string; who: string[] }>();
  for (const r of rivals) for (const [k, name] of haveOf(r.findings)) {
    const e = theirs.get(k) ?? { name, who: [] };
    e.who.push(domainOf(r.site));
    theirs.set(k, e);
  }
  return {
    onlyThem: [...theirs].filter(([k]) => !mine.has(k)).map(([, e]) => `${e.name} (${e.who.join(', ')})`),
    onlyYou: [...mine].filter(([k]) => !theirs.has(k)).map(([, n]) => n),
    both: [...mine].filter(([k]) => theirs.has(k)).map(([, n]) => n),
  };
}
/** The comparison as lines, for the prompt and the map's note. */
const compareLines = (c: ReturnType<typeof compareSites>) => [
  `Only they have: ${c.onlyThem.join('; ') || 'nothing'}`, `Only you have: ${c.onlyYou.join('; ') || 'nothing'}`, `You both have: ${c.both.join('; ') || 'nothing'}`,
];
const rivalNames = (rivals: Scan[]) => rivals.map((r) => domainOf(r.site)).join(', ');

/** The request for "Draw a strategy with Claude": everything the scan proves, the ticked findings with their proof, what the person says, and the rules. */
export function strategyPrompt(scan: Scan, picked: string[], whose: Whose, brief: Brief = NO_BRIEF, rivals: Scan[] = []): string {
  const ticked = scan.findings.filter((f) => picked.includes(f.id));
  const cards =ticked.filter((f) => groupOf(f) !== 'measured');
  const measured = ticked.filter((f) => groupOf(f) === 'measured');
  const list = (xs: string[], none: string) => (xs.length ? xs.map((x) => `- ${x}`).join('\n') : `- ${none}`);
  const said = briefLines(brief), answered = answeredOf(brief, scan.questions);
  const told = said.length > 0 || answered.length > 0;
  const paths = (s: Scan) => s.pages.map((p) => new URL(p.url).pathname).slice(0, SITE_PAGES).join(', ');
  return [
    whose === 'competitor'
      ? `Draw the funnel strategy of a competitor, ${scan.site}, from what its own website proves: what they appear to run, and the gaps the person could use against them.`
      : whose === 'client'
        ? `Draw a full funnel strategy for ${scan.site}, the business of the person's client, from what its website proves: from the first touch to the goal. The client will read the map: write plainly, for them.`
        : `Draw a full funnel strategy for ${scan.site}, the person's own business, from what its website proves: from the first touch to the goal.`,
    `Name the map "${strategyName(scan, whose)}". Write in the language of the site's pages.`,
    '',
    ...(said.length ? [
      `What the person says about ${whose === 'competitor' ? 'their own business, the one competing with this site' : whose === 'client' ? "the client's business" : 'the business'} (build on it; never contradict it; a field left empty is unknown, never guess it):`,
      list(said, ''), '',
    ] : []),
    ...(answered.length ? ['Answers to what the site cannot show (from the person):', list(answered.map((q) => `${q} Answer: ${brief.answers[q].trim()}`), ''), ''] : []),
    ...(rivals.length ? [
      'Competitors, each read the same way (what its own pages prove; none of it is on this site, so none of it is a found card here):',
      list(rivals.map((r) => `${domainOf(r.site)}: ${[...haveOf(r.findings).values()].join(', ') || 'nothing found'}. Pages: ${paths(r) || 'none listed'}`), ''),
      'Compared with this site:', list(compareLines(compareSites(scan, picked, rivals)), ''), '',
    ] : []),
    'Found on the site (each one ticked by the person, with its proof; its description must start with the line after "Card:"):',
    list(cards.map((f) => `${f.label} [${groupOf(f)}]. Proof: ${f.proof}. Card: "${proofLine(f, scan.site)}"`), 'nothing was ticked'),
    '',
    'Measured on the site (never a card: put each in "fires" of the step it was found on):',
    list(measured.map((f) => `${measuredLabel(f)}, ${placeOf(f.where, scan.site)}`), 'nothing'),
    '',
    `The site's pages (a page card for one of these starts its description with "Found: <its path> on the site"):`,
    list(scan.pages.map((p) => `${new URL(p.url).pathname}${p.title ? ` "${p.title}"` : ''}${p.summary ? `: ${p.summary}` : ''}`), 'none listed'),
    '',
    'What the website cannot show (answer none of these yourself):',
    list(scan.questions.filter((q) => !answered.includes(q)), 'nothing'),
    '',
    'What the read could not see:',
    list(scan.limits, 'nothing'),
    '',
    'Rules:',
    '- Keep one card for every finding under "Found on the site", and start its description with its "Card:" line, word for word.',
    `- Every other step is not proved by the site: start its description with "${PROPOSED}" and say why in a few words (such as "${PROPOSED}nothing on the site follows up a booking").`,
    whose === 'competitor'
      ? `- Add the steps this competitor likely runs but the site does not prove, and the gaps the person could use, each one "${PROPOSED}…".`
      : `- Add the missing steps of a full funnel for this business, from the first touch to the goal, each one "${PROPOSED}…".`,
    '- Never invent numbers, prices, results, testimonials or names of people. Where a step needs one, say what to find out.',
    `- Give every "${PROPOSED.trim()}" step a "priority": "now" for the few to do first (what the funnel cannot work without${told ? ', within the time and budget given' : ''}), "next" for what follows, "later" for what can wait. Every other step's priority is "".`,
    ...(told ? [
      '- Every proposal must fit the goal, offer, audience, ad budget and time the person gave. No ad budget given: propose no paid channel, unless the person says they run or want one. Little time each week: fewer steps, and automated ones.',
      '- Use only the numbers the person gave; invent no other.',
      `- A step the person's brief or answers say already exists is not proved by the site either: start its description with "${SAID}" and a few words of what they said (such as "${SAID}a welcome email goes out after each order"). Everything else the site does not prove stays "${PROPOSED}…".`,
    ] : []),
    ...(rivals.length ? [
      `- Where a competitor has a step this business lacks, propose it only when it fits this business, and name the competitor in its reason (such as "${PROPOSED}${domainOf(rivals[0].site)} takes bookings on WhatsApp"). Say nothing of a competitor's results: their pages do not show them.`,
      '- What this business has and the competitors lack is an edge: after its "Card:" line, a found card may say so in a few words.',
    ] : []),
  ].join('\n');
}

/**
 * Claude's strategy map, made honest: a step whose description does not start with a proof the scan holds (a ticked
 * finding's proof line, the home page or a page of the site) starts with "Proposed: ". One that starts with "Said: " (the
 * person says it exists) stays Said only when the brief says something: with nothing said, it is a proposal. A card for
 * something only measured (analytics, Tag Manager) is removed, its arrows joined across it. Named after the scan; the
 * description says what "Said:" and "Proposed:" mean. The brief gives the map its goal and audience and one note "The brief"; only the questions
 * left unanswered are notes. With competitors (`rivals`), one note "Compared with …" under the brief (compareSites): a
 * competitor's proof never makes a card found here, since only this site's proofs count.
 */
export function markProposed(doc: MapDoc, scan: Scan, picked: string[], whose: Whose, brief: Brief = NO_BRIEF, rivals: Scan[] = []): MapDoc {
  const ticked = scan.findings.filter((f) => picked.includes(f.id));
  const proofs = [
    ...ticked.filter((f) => groupOf(f) !== 'measured').map((f) => proofStart(f, scan.site)),
    `Found: the home page`, ...scan.pages.map((p) => `Found: ${new URL(p.url).pathname} on the site`),
  ];
  const measured = scan.findings.filter((f) => groupOf(f) === 'measured');
  const isMeasure = (n: StepNode) => {
    const label = n.data.label.toLowerCase();
    return measured.some((f) => (!!f.platform && n.data.platform === f.platform) || (n.data.note ?? '').startsWith(proofStart(f, scan.site))
      || label.startsWith(plainLabel(f).replace(/ container.*$/i, '').toLowerCase()));
  };
  const gone = new Set(doc.nodes.filter((n) => n.type === 'step' && isMeasure(n)).map((n) => n.id));
  const answered = answeredOf(brief, scan.questions);
  const heard = briefLines(brief).length > 0 || answered.length > 0;
  const nodes = doc.nodes.filter((n) => !gone.has(n.id)).map((n) => {
    if (n.type !== 'step') return n;
    const note = (n.data.note ?? '').trim();
    const kept = proofs.some((p) => note.startsWith(p)) || note.startsWith(PROPOSED) || (heard && note.startsWith(SAID));
    const data = kept ? n.data : { ...n.data, note: note.startsWith(SAID) ? swapOrigin(note, 'proposed') : `${PROPOSED}${note || 'not on the site.'}` };
    // A priority belongs to a proposal: a card that stays Found or Said keeps none.
    if (data.priority && originOf(data.note) !== 'proposed') return { ...n, data: { ...data, priority: undefined } };
    return data === n.data ? n : { ...n, data };
  });
  // An arrow into removed cards is joined to the cards they led to, so the journey stays in one piece.
  const kept = doc.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target));
  const joined = new Set(kept.map((e) => `${e.source}>${e.target}`));
  for (const a of doc.edges.filter((e) => gone.has(e.target) && !gone.has(e.source))) {
    const walk = [a.target], seen = new Set(walk);
    for (const id of walk) {
      for (const b of doc.edges.filter((e) => e.source === id)) {
        if (gone.has(b.target)) { if (!seen.has(b.target)) { seen.add(b.target); walk.push(b.target); } continue; }
        if (joined.has(`${a.source}>${b.target}`)) continue;
        joined.add(`${a.source}>${b.target}`);
        kept.push(makeEdge({ id: `${a.source}>${b.target}`, source: a.source, target: b.target, sourceHandle: 'r', targetHandle: 'l' }));
      }
    }
  }
  const said = `Drawn by Claude from a scan of ${domainOf(scan.site)}${rivals.length ? `, compared with ${rivalNames(rivals)}` : ''}. A card that starts with "Found" or "Linked from" is on the site; one that starts with "${SAID.trim()}" is a step the person says exists, not seen on the site; one that starts with "${PROPOSED.trim()}" is Claude's proposal, not seen on the site.`;
  // On top of the question column: the brief (amber), then the comparison with competitors (orange). A question answered
  // in the brief is no note of its own.
  const told = [...briefLines(brief), ...answered.map((q) => `${q} ${brief.answers[q].trim()}`)];
  const heads = [
    told.length && ['brief', 'amber', ['The brief', ...told].join('\n')],
    rivals.length && ['compare', 'orange', [`Compared with ${rivalNames(rivals)}`, ...compareLines(compareSites(scan, picked, rivals))].join('\n')],
  ].filter(Boolean) as [string, NoteColor, string][];
  const notes = questionNotes(nodes, [...heads.map((h) => h[2]), ...scan.questions.filter((q) => !answered.includes(q))]);
  heads.forEach(([id, color], i) => { if (notes[i]) notes[i] = { ...notes[i], id, data: { ...notes[i].data, color } }; });
  const goal = brief.goal.trim(), audience = brief.audience.trim();
  return {
    ...doc, name: strategyName(scan, whose), description: short(`${said} ${doc.description ?? ''}`.trim(), 600), nodes: [...nodes, ...notes], edges: kept,
    ...(goal ? { goal } : {}), ...(audience ? { plan: { ...doc.plan, audience } } : {}),
  };
}
