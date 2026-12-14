import type { Edge, Node } from '@xyflow/react';

// Touchpoint kinds. Icons live in nodes.tsx so this file stays free of React.
export const KIND_KEYS = [
  'start', 'ad', 'social', 'content', 'email', 'message', 'page', 'form',
  'call', 'booking', 'payment', 'community', 'data', 'system', 'task', 'goal',
] as const;
export type Kind = (typeof KIND_KEYS)[number];
/** The colour each kind of touchpoint gets when it is added. */
export const KIND_COLOR: Record<Kind, Color> = {
  start: 'green', ad: 'blue', social: 'pink', content: 'gray', email: 'blue', message: 'orange', page: 'yellow',
  form: 'yellow', call: 'red', booking: 'green', payment: 'green', community: 'pink', data: 'gray',
  system: 'gray', task: 'blue', goal: 'red',
};
/** Which answer an arrow carries: "Yes" (or the Italian "Sì") / "No" / neither. One rule for health, order, Feed and simulation. */
export const answerOf = (label: unknown): 'yes' | 'no' | null =>
  /^(yes|s[iì])$/i.test(String(label ?? '')) ? 'yes' : /^no$/i.test(String(label ?? '')) ? 'no' : null;
/**
 * Pieces with something to write (the email, the ad, the page). Start, goal and checklist tasks have none, and neither
 * have a list or an internal system: nobody reads them. A body already written on one still shows and still counts.
 */
export const takesContent = (k: Kind) => !['start', 'goal', 'task', 'data', 'system'].includes(k);

// One accent per color; cards tint their chip, border and glow from it, in dark and light.
export const COLORS = {
  yellow: '#e9b949',
  orange: '#f08a4b',
  pink: '#ec6fb0',
  blue: '#5b9dff',
  green: '#3fbf7f',
  red: '#ef6461',
  gray: '#8b8b8b',
} as const;
export type Color = keyof typeof COLORS;

// note = one-line description on the card; body = the real content (the email, the ad...) written in the feed.
// rate (0-1) and days are the piece's own numbers for the journey simulation.
// platform: an id from platforms.ts, or 'none'; unset = detected from the words.
// site: the website a page or form opens into: its pages as a tree, each with its sections top to bottom.
// url: the live address of a page or form, shown embedded in the panel. todo: how to carry the step out, three short instructions.
export type Comment = { id: string; text: string; at: number; by?: 'claude' };
// fields: the short named parts around the body where they earn it: an email's subject and preview line, an ad's
// headline and button. body stays the main text (the email itself, the ad's primary text).
export type StepData = {
  label: string; kind: Kind; color: Color; note?: string; body?: string; fields?: Record<string, string>; emoji?: string; done?: boolean;
  rate?: number; days?: number; platform?: string; comments?: Comment[]; site?: Site; url?: string; todo?: string[];
  reach?: Reach;
};
/**
 * How a step brings people in by itself, over the plan's window. budget: money spent on it. cpm: cost per 1,000 views;
 * cpc: cost per click, for channels bought by the click (search). posts: pieces published. views: views per post, or with
 * no posts the people reached once (a list, an audience). followers: picks the published views per post.
 * An empty field uses the published benchmark (src/benchmarks.ts), where there is one.
 */
export type Reach = { budget?: number; cpm?: number; cpc?: number; posts?: number; views?: number; followers?: number };
/** Pieces that are built as pages on the site, so they have sections and go into the build prompt. */
export const hasSections = (k: Kind) => k === 'page' || k === 'form';

/** The named fields each kind has, in order, with the soft length a reader takes in at a glance. */
export const FIELDS: Partial<Record<Kind, { key: string; name: string; soft: number }[]>> = {
  email: [{ key: 'subject', name: 'Subject', soft: 50 }, { key: 'preview', name: 'Preview line', soft: 90 }],
  ad: [{ key: 'headline', name: 'Headline', soft: 40 }, { key: 'button', name: 'Button', soft: 20 }],
};
const fieldName = (k: string) => Object.values(FIELDS).flat().find((f) => f!.key === k)?.name ?? k;

/** A section is written once any of its words are. */
const sectionWritten = (s: Section) => !!(s.copy?.trim() || s.headline?.trim() || s.subhead?.trim());
/** Written: the body, any field, or (a page) any section with words. */
export const isWritten = (d: StepData) =>
  !!d.body?.trim() || Object.values(d.fields ?? {}).some((v) => v.trim()) || (hasSections(d.kind) && rootSections(d).some(sectionWritten));

/** Everything written on a step as plain lines: its fields, the page's sections, then the body. For copying, counting and Claude. */
export function stepText(d: StepData): string {
  const out = Object.entries(d.fields ?? {}).filter(([, v]) => v.trim()).map(([k, v]) => `${fieldName(k)}: ${v.trim()}`);
  if (hasSections(d.kind)) {
    for (const s of rootSections(d).filter(sectionWritten)) {
      out.push(`[${s.title || SECTION_NAMES[s.type]}]`);
      if (s.headline?.trim()) out.push(`Headline: ${s.headline.trim()}`);
      if (s.subhead?.trim()) out.push(`Subhead: ${s.subhead.trim()}`);
      if (s.copy?.trim()) out.push(s.copy.trim());
      if (s.cta?.text.trim()) out.push(`Button: ${s.cta.text.trim()}`);
    }
  }
  if (d.body?.trim()) out.push(...(out.length ? ['', d.body.trim()] : [d.body.trim()]));
  return out.join('\n');
}
/** Words written on a step: fields, sections and body (labels not counted). */
export const wordsOf = (d: StepData) => [
  ...Object.values(d.fields ?? {}), d.body ?? '',
  ...(hasSections(d.kind) ? rootSections(d).flatMap((s) => [s.headline ?? '', s.subhead ?? '', s.copy ?? '', s.cta?.text ?? '']) : []),
].join(' ').split(/\s+/).filter(Boolean).length;

// ---------- The website behind a page card ----------
export const SECTION_TYPES = ['hero', 'features', 'testimonials', 'cta', 'pricing', 'faq', 'form', 'video', 'steps', 'stats', 'comparison', 'before-after', 'logo-ticker', 'gallery', 'team', 'blog-list', 'contact', 'countdown', 'banner', 'footer', 'custom'] as const;
export type SectionType = (typeof SECTION_TYPES)[number];
/** cta.to: a SitePage id of the same site, or an https URL. */
/** title: the block's name on the site board. headline, subhead, copy (the body) and cta.text: the words people read. */
export type Section = { id: string; type: SectionType; title: string; headline?: string; subhead?: string; copy?: string; visual?: string; cta?: { text: string; to?: string } };
export const UTILITY_KINDS = ['not-found', 'privacy', 'cookies', 'terms'] as const;
export type UtilityKind = (typeof UTILITY_KINDS)[number];
/** The root page (parentId null, not utility) is the page the journey card stands for. */
export type SitePage = { id: string; title: string; kind?: string; parentId: string | null; sections: Section[]; url?: string; goal?: string; utility?: UtilityKind };
/** project and industry: the library choice the site started from (src/library.ts), kept for suggestions and Claude. */
export type Site = { pages: SitePage[]; project?: string; industry?: string };

export const SECTION_NAMES: Record<SectionType, string> = {
  hero: 'Hero', features: 'Features', testimonials: 'Testimonials', cta: 'Call to action', pricing: 'Pricing', faq: 'FAQ', form: 'Form',
  video: 'Video', steps: 'Steps', stats: 'Stats', comparison: 'Comparison', 'before-after': 'Before and after', 'logo-ticker': 'Logo strip',
  gallery: 'Gallery', team: 'Team', 'blog-list': 'Blog list', contact: 'Contact', countdown: 'Countdown', banner: 'Banner', footer: 'Footer', custom: 'Custom',
};
export const UTILITY_NAMES: Record<UtilityKind, string> = { 'not-found': '404', privacy: 'Privacy', cookies: 'Cookies', terms: 'Terms' };

// First match wins: the specific kinds before the broad ones (a "Book a call" button is a call to action, "Proof" is testimonials).
const GUESS: [RegExp, SectionType][] = [
  [/footer/, 'footer'], [/\bfaq\b|frequently asked/, 'faq'], [/pric/, 'pricing'], [/testimonial|review|proof|case stud/, 'testimonials'],
  [/video|\bvsl\b/, 'video'], [/comparison|compare|\bvs\b/, 'comparison'], [/\bsteps?\b|how it works|how .* works|process/, 'steps'],
  [/\bstats?\b|results|numbers/, 'stats'], [/contact/, 'contact'], [/\bform\b|opt-?in|sign[- ]?up|subscribe/, 'form'],
  [/\bteam\b|\babout\b/, 'team'], [/feature|benefit|what you get|services/, 'features'], [/hero|headline/, 'hero'],
  [/\bcta\b|call to action|\bbook\b|\bjoin\b/, 'cta'],
];
/** A section's type from its name: "Hero with the offer" is a hero, "Testimonials" testimonials, anything else custom. */
export const guessType = (title: string): SectionType => GUESS.find(([re]) => re.test(title.toLowerCase()))?.[1] ?? 'custom';

/** The page the journey card stands for. */
export const siteRoot = (site?: Site) => site?.pages.find((p) => p.parentId === null && !p.utility);
export const rootSections = (d: StepData): Section[] => siteRoot(d.site)?.sections ?? [];

/** Non-utility pages in tree order (a page, then its children), with their depth; the root is first. */
export function treeOrder(site?: Site): { page: SitePage; depth: number }[] {
  if (!site) return [];
  const out: { page: SitePage; depth: number }[] = [];
  const walk = (p: SitePage, depth: number) => {
    out.push({ page: p, depth });
    for (const c of site.pages) if (c.parentId === p.id && !c.utility) walk(c, depth + 1);
  };
  const root = siteRoot(site);
  if (root) walk(root, 0);
  return out;
}

/**
 * The root page's sections replaced by `list` (types guessed from titles when missing); the other pages stay.
 * A site left with nothing but an empty root page is no site at all.
 */
export function withRootSections(site: Site | undefined, label: string, list: { type?: string; title: string; headline?: string; subhead?: string; copy?: string }[]): Site | undefined {
  const sections = list.slice(0, 40).map((s, i) => compact({
    id: `s${i + 1}`, type: (SECTION_TYPES as readonly string[]).includes(s.type ?? '') ? (s.type as SectionType) : guessType(String(s.title ?? '')),
    title: String(s.title ?? '').slice(0, 120), headline: str(s.headline, 300) || undefined, subhead: str(s.subhead, 500) || undefined,
    copy: typeof s.copy === 'string' ? s.copy.slice(0, 4000) || undefined : undefined,
  })).filter((s) => s.title.trim());
  const root = siteRoot(site);
  const pages = root ? site!.pages.map((p) => (p === root ? { ...p, sections } : p)) : [{ id: 'home', title: label, parentId: null, sections }, ...(site?.pages ?? [])];
  return pages.length === 1 && !sections.length ? undefined : sanitizeSite({ ...site, pages });
}

/**
 * A planned site (from Claude or the MCP server): pages whose `parent` is another page's id or title; the first page
 * without a parent is the root. Standard pages and the root's address carry over from the current site.
 */
export function planToSite(plan: { id?: string; title: string; kind?: string; parent?: string; goal?: string; sections: { type?: string; title: string; copy?: string }[] }[], prev?: Site): Site | undefined {
  const ids = plan.map((p, i) => (p.id && /^[\w-]{1,40}$/.test(p.id) ? p.id : `p${i + 1}`));
  const byRef = new Map<string, string>();
  plan.forEach((p, i) => { byRef.set(p.title.trim().toLowerCase(), ids[i]); byRef.set(ids[i], ids[i]); if (p.id) byRef.set(p.id, ids[i]); });
  const root = siteRoot(prev);
  const pages = plan.map((p, i) => {
    const parent = p.parent ? byRef.get(p.parent) ?? byRef.get(p.parent.trim().toLowerCase()) : undefined;
    const sections = withRootSections(undefined, p.title, p.sections)?.pages[0].sections ?? [];
    return compact({ id: ids[i], title: p.title, kind: p.kind || undefined, parentId: parent && parent !== ids[i] ? parent : null, sections, goal: p.goal || undefined,
      url: i === 0 ? root?.url : undefined });
  });
  return sanitizeSite({ ...prev, pages: [...pages, ...(prev?.pages.filter((p) => p.utility) ?? [])] });
}
export type DecisionData = { label: string; rate?: number };
export type LaneData = { label: string; color: Color };
/**
 * Sticky notes take Snail's pastel squares: a light fill with dark text, on the dark board on purpose. A note saved
 * before colours existed has none and shows amber; by: who wrote it ('claude' when the MCP server made it).
 */
export const NOTE_COLORS = {
  slate: { fill: '#e2e8f0', text: '#0f172a' },
  red: { fill: '#fecaca', text: '#7f1d1d' },
  orange: { fill: '#fed7aa', text: '#7c2d12' },
  amber: { fill: '#fde68a', text: '#78350f' },
  green: { fill: '#bbf7d0', text: '#14532d' },
  sky: { fill: '#bae6fd', text: '#0c4a6e' },
  violet: { fill: '#ddd6fe', text: '#4c1d95' },
  pink: { fill: '#fbcfe8', text: '#831843' },
} as const;
export type NoteColor = keyof typeof NOTE_COLORS;
export type NoteData = { text: string; color?: NoteColor; by?: 'you' | 'claude' };
/** How a note looks and who it says made it: amber and "You" unless it says otherwise. */
export const noteLook = (d: NoteData) => ({ ...NOTE_COLORS[d.color ?? 'amber'], by: d.by === 'claude' ? 'Claude' : 'You' });

export type StepNode = Node<StepData, 'step'>;
export type DecisionNode = Node<DecisionData, 'decision'>;
export type LaneNode = Node<LaneData, 'lane'>;
export type NoteNode = Node<NoteData, 'note'>;
export type AppNode = StepNode | DecisionNode | LaneNode | NoteNode;

export type EdgeData = { dashed: boolean };
export type AppEdge = Edge<EdgeData>;

/** The industries the published benchmarks are split by (src/benchmarks.ts). 'all' = no split. */
export const NICHES = ['all', 'legal', 'saas', 'services', 'education', 'ecommerce', 'local', 'health', 'finance', 'realestate'] as const;
export type Niche = (typeof NICHES)[number];

/**
 * goal: what the journey is for, in one line (the outcome to reach). topic: what it is about and for whom.
 * Together they are the brief Claude writes every step and every instruction from.
 */
export type MapDoc = { version: 1; name: string; description?: string; goal?: string; topic?: string; plan?: Plan; nodes: AppNode[]; edges: AppEdge[] };
/**
 * The plan around the map. audience: who it is for. niche: picks the benchmark column. days: the window budgets and posts
 * are planned over (30 when unset). currency: how money is shown; nothing is converted. target: how many people should
 * reach the goal in the window. strategy: the strategy text, typed or drafted by Claude.
 */
export type Plan = { audience?: string; niche?: Niche; days?: number; currency?: Currency; target?: number; strategy?: string };
export const CURRENCIES = ['€', '$', '£'] as const;
export type Currency = (typeof CURRENCIES)[number];

export type EdgeSpec = {
  id?: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  dashed?: boolean;
};

let edgeSeq = 0;

export function makeEdge(e: EdgeSpec): AppEdge {
  const edge: AppEdge = {
    id: e.id ?? `e${++edgeSeq}-${e.source}-${e.target}`,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
    type: 'smoothstep',
    markerEnd: { type: 'arrowclosed', width: 18, height: 18 },
    data: { dashed: !!e.dashed },
  };
  // Rounder corners than the default; pathOptions exists on smoothstep edges at runtime but not on the generic Edge type.
  Object.assign(edge, { pathOptions: { borderRadius: 14 } });
  if (e.label) edge.label = e.label;
  if (e.dashed) edge.style = { strokeDasharray: '6 5' };
  return edge;
}

// Drop undefined keys so a saved file round-trips to the same JSON.
export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
// Purple was retired: maps saved with it come back gray.
const color = (v: unknown): Color => (typeof v === 'string' && v in COLORS ? (v as Color) : v === 'purple' ? 'gray' : 'yellow');
const kind = (v: unknown): Kind =>
  (KIND_KEYS as readonly string[]).includes(v as string) ? (v as Kind) : 'page';
const unit = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : undefined);
const daysNum = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 365 ? v : undefined);
const within = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined);
const whole = (v: unknown, min: number, max: number) => (Number.isInteger(v) ? within(v, min, max) : undefined);
const orNone = <T extends object>(o: T) => (Object.keys(compact(o)).length ? compact(o) : undefined);
/** Reach numbers: never negative, a cost never zero (it divides the budget), posts whole. Nothing valid = no reach. */
const reach = (v: unknown): Reach | undefined => {
  const r = obj(v);
  return orNone({ budget: within(r.budget, 0, 1e9), cpm: within(r.cpm, 0.01, 1e5), cpc: within(r.cpc, 0.01, 1e5), posts: whole(r.posts, 0, 1e5), views: within(r.views, 0, 1e10), followers: within(r.followers, 0, 1e10) });
};
/** The plan: a known niche and currency, a window of 1 to 365 whole days, a target that is not negative. Nothing valid = no plan. */
const plan = (v: unknown): Plan | undefined => {
  const p = obj(v);
  return orNone({
    audience: str(p.audience, 600) || undefined, niche: (NICHES as readonly unknown[]).includes(p.niche) ? (p.niche as Niche) : undefined,
    days: whole(p.days, 1, 365), currency: (CURRENCIES as readonly unknown[]).includes(p.currency) ? (p.currency as Currency) : undefined,
    target: within(p.target, 0, 1e9), strategy: str(p.strategy, 8000) || undefined,
  });
};
const platform = (v: unknown) => (typeof v === 'string' && /^[a-z0-9]{1,30}$/.test(v) ? v : undefined);
const comments = (v: unknown) => {
  if (!Array.isArray(v)) return undefined;
  const list = v.slice(0, 200).map((c) => obj(c)).filter((c) => typeof c.text === 'string' && c.text)
    .map((c) => compact({ id: str(c.id, 40) || Math.random().toString(36).slice(2, 10), text: str(c.text, 2000), at: num(c.at), by: c.by === 'claude' ? ('claude' as const) : undefined }));
  return list.length ? list : undefined;
};
const httpsUrl = (v: unknown) => (typeof v === 'string' && /^https:\/\/[^\s]{3,500}$/.test(v) ? v : undefined);
const slug = (v: unknown) => (typeof v === 'string' && /^[a-z][a-z-]{0,29}$/.test(v) ? v : undefined);
const pageId = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : '');

/**
 * Every site from outside passes through here. Unknown section types become "custom" (the words are kept), button
 * targets must be a page of the same site or an https address, and the pages always form one tree under one root:
 * a lost or looping parent hangs the page under the root. At most 60 pages and 40 sections a page.
 */
export function sanitizeSite(raw: unknown): Site | undefined {
  const r = obj(raw);
  if (!Array.isArray(r.pages)) return undefined;
  const seen = new Set<string>();
  const kinds = new Set<string>();
  const pages = r.pages.slice(0, 60).map(obj).flatMap((p, i) => {
    let id = pageId(p.id) || `p${i + 1}`;
    while (seen.has(id)) id = `${id}x`.slice(-40);
    const utility = (UTILITY_KINDS as readonly string[]).includes(p.utility as string) ? (p.utility as UtilityKind) : undefined;
    if (utility && kinds.has(utility)) return [];
    if (utility) kinds.add(utility);
    seen.add(id);
    return [{ p, id, utility }];
  });
  const plain = pages.filter((x) => !x.utility).map((x) => x.id);
  if (!plain.length) return undefined;
  const parentOf = new Map(pages.map(({ p, id, utility }) => [id, !utility && plain.includes(p.parentId as string) && p.parentId !== id ? (p.parentId as string) : null]));
  const rootId = plain.find((id) => parentOf.get(id) === null) ?? plain[0];
  parentOf.set(rootId, null);
  for (const id of plain) {
    if (id === rootId) continue;
    // Walk up: a page that never reaches the root (no parent, or a loop) hangs under the root.
    const path = new Set([id]);
    let up = parentOf.get(id);
    while (up && up !== rootId && !path.has(up)) { path.add(up); up = parentOf.get(up); }
    if (up !== rootId) parentOf.set(id, rootId);
  }
  const ids = new Set(pages.map((x) => x.id));
  const target = (v: unknown) => (typeof v === 'string' && ids.has(v) ? v : httpsUrl(v));
  return compact({
    pages: pages.map(({ p, id, utility }) => {
      const sids = new Set<string>();
      const sections = (Array.isArray(p.sections) ? p.sections : []).slice(0, 40).map(obj).map((s, j) => {
        let sid = pageId(s.id) || `s${j + 1}`;
        while (sids.has(sid)) sid = `${sid}x`.slice(-40);
        sids.add(sid);
        const c = obj(s.cta);
        const cta = str(c.text, 80).trim() ? compact({ text: str(c.text, 80), to: target(c.to) }) : undefined;
        return compact({
          id: sid, type: (SECTION_TYPES as readonly string[]).includes(s.type as string) ? (s.type as SectionType) : 'custom',
          title: str(s.title, 120), headline: str(s.headline, 300) || undefined, subhead: str(s.subhead, 500) || undefined,
          copy: str(s.copy, 4000) || undefined, visual: str(s.visual, 1000) || undefined, cta,
        });
      });
      return compact({
        id, title: str(p.title, 120), kind: str(p.kind, 40) || undefined, parentId: parentOf.get(id) ?? null, sections,
        url: webUrl(p.url), goal: str(p.goal, 300) || undefined, utility,
      });
    }),
    project: slug(r.project), industry: slug(r.industry),
  });
}

/** A map saved before sites existed: its `sections: string[]` become the root page of a one-page site. */
const legacySite = (v: unknown, label: string) =>
  Array.isArray(v) ? withRootSections(undefined, str(label, 120), v.filter((x) => typeof x === 'string' && x.trim()).map((title) => ({ title }))) : undefined;
const lines = (v: unknown, max: number, len: number) => {
  if (!Array.isArray(v)) return undefined;
  const list = v.slice(0, max).filter((x) => typeof x === 'string').map((x) => str(x, len)).filter(Boolean);
  return list.length ? list : undefined;
};
/** Named fields: at most 12, short lowercase keys, text values up to 1000 characters; empty ones dropped. */
const fields = (v: unknown) => {
  const list = Object.entries(obj(v)).filter(([k, x]) => /^[a-z][a-z0-9_]{0,19}$/.test(k) && typeof x === 'string' && x.trim()).slice(0, 12);
  return list.length ? Object.fromEntries(list.map(([k, x]) => [k, str(x, 1000)])) : undefined;
};
const webUrl = (v: unknown) => (typeof v === 'string' && /^https?:\/\/[^\s]{3,500}$/.test(v) ? v : undefined);
const handle = (v: unknown) => (['t', 'r', 'b', 'l'].includes(v as string) ? (v as string) : null);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};

function cleanNode(raw: unknown): AppNode | null {
  const n = obj(raw);
  const id = str(n.id, 100);
  if (!id) return null;
  const p = obj(n.position);
  const position = { x: num(p.x), y: num(p.y) };
  const d = obj(n.data);
  switch (n.type) {
    case 'step':
      return {
        id, type: 'step', position,
        data: compact({
          label: str(d.label), kind: kind(d.kind), color: color(d.color),
          note: str(d.note) || undefined, body: str(d.body, 20000) || undefined, fields: fields(d.fields), emoji: str(d.emoji, 8) || undefined,
          done: d.done === true ? true : undefined,
          rate: unit(d.rate), days: daysNum(d.days), platform: platform(d.platform), comments: comments(d.comments),
          site: sanitizeSite(d.site) ?? legacySite(d.sections, str(d.label)), url: webUrl(d.url), todo: lines(d.todo, 10, 300),
          reach: reach(d.reach),
        }),
      };
    case 'decision':
      return { id, type: 'decision', position, data: compact({ label: str(d.label), rate: unit(d.rate) }) };
    case 'lane':
      return {
        id, type: 'lane', position, zIndex: -1,
        width: num(n.width) || 400, height: num(n.height) || 300,
        data: { label: str(d.label), color: color(d.color) },
      };
    case 'note':
      return compact({
        id, type: 'note' as const, position, width: num(n.width) || 200,
        height: num(n.height) || undefined,
        data: compact({ text: str(d.text), color: typeof d.color === 'string' && Object.hasOwn(NOTE_COLORS, d.color) ? (d.color as NoteColor) : undefined, by: d.by === 'claude' || d.by === 'you' ? (d.by as 'claude' | 'you') : undefined }),
      });
  }
  return null;
}

// Every map from outside (file, share link, browser storage) passes through here:
// only known fields survive, so a crafted file cannot inject styles or props.
export function sanitize(raw: unknown): MapDoc {
  const r = obj(raw);
  if (!Array.isArray(r.nodes) || !Array.isArray(r.edges)) throw new Error('This is not a Sitemap Studio map.');
  if (r.nodes.length > 2000 || r.edges.length > 5000) throw new Error('Map too large.');
  const nodes = r.nodes.map(cleanNode).filter((n): n is AppNode => n !== null);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = r.edges.flatMap((raw) => {
    const e = obj(raw);
    const source = str(e.source, 100);
    const target = str(e.target, 100);
    if (!ids.has(source) || !ids.has(target)) return [];
    return [makeEdge({
      id: str(e.id, 200) || undefined, source, target,
      sourceHandle: handle(e.sourceHandle), targetHandle: handle(e.targetHandle),
      label: str(e.label, 200), dashed: obj(e.data).dashed === true,
    })];
  });
  return compact({ version: 1 as const, name: str(r.name, 120) || 'Untitled map', description: str(r.description, 600) || undefined,
    goal: str(r.goal, 300) || undefined, topic: str(r.topic, 600) || undefined, plan: plan(r.plan), nodes, edges });
}
