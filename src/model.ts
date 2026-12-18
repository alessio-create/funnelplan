import type { Edge, Node } from '@xyflow/react';
import { platformOf } from './platforms.ts';
import { AGENT_WORD, authorName } from './agents.ts';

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
  system: 'gray', task: 'blue', goal: 'green',
};
/** Which answer an arrow carries: "Yes" (or the Italian "Sì") / "No" / neither. One rule for health, order, Feed and simulation. */
export const answerOf = (label: unknown): 'yes' | 'no' | null =>
  /^(yes|s[iì])$/i.test(String(label ?? '')) ? 'yes' : /^no$/i.test(String(label ?? '')) ? 'no' : null;
/**
 * Pieces with something to write (the email, the ad, the page). Start, goal and checklist tasks have none, and neither
 * have a list or an internal system: nobody reads them. A body already written on one still shows and still counts.
 */
/** The kinds that can happen by themselves: what a system sends, shows or does. A person's action (a form, a call, a payment) never is. */
export const AUTO_KINDS: Kind[] = ['email', 'message', 'page', 'data', 'system', 'task'];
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
// sections: a page's or form's own sections, top to bottom. page: where the page sits in its site. site: on a site's home
// only, the library choice and the standard pages. fires: what is tracked or triggered when someone gets here.
// url: the live address of a page or form, shown embedded in the panel. todo: how to carry the step out, three short instructions.
// lead: people leave their contact here and become leads; unset = the default for the step (capturesLead). On an email,
// a message or a call, true says its people are contacts already: a list the person owns.
// posts: on an organic channel (social, content), the posts of its editorial calendar, each on the day it goes out.
// A comment's author: none, the person; by 'claude', an agent through the MCP server (the name is from when Claude was the
// only one), and since agents are told apart `agent` says which one (src/agents.ts agentIn). The server keeps the record
// of what agents wrote (server/store.ts vouch): the app's own saves cannot claim an agent. `imported`: an agent's item
// from a map that came from elsewhere (a share link, another computer), named in words and never marked as proven here.
export type Comment = { id: string; text: string; at: number; by?: 'claude'; agent?: string; imported?: true };
// fields: the short named parts around the body where they earn it: an email's subject and preview line, an ad's
// headline and button. body stays the main text (the email itself, the ad's primary text).
export type StepData = {
  sections?: Section[]; page?: PageRef; fires?: string[];
  label: string; kind: Kind; color: Color; note?: string; body?: string; fields?: Record<string, string>; emoji?: string; done?: boolean;
  rate?: number; days?: number; platform?: string; comments?: Comment[]; site?: Site; url?: string; todo?: string[];
  reach?: Reach; lead?: boolean; posts?: Post[];
  /** It happens by itself after the step before (sent, shown or done by the system): people go on from it without acting on it. */
  auto?: boolean;
  /** What the step is for, in four lines the person keeps: Claude reads them before it writes the step or answers about it. */
  brief?: Brief;
  /** A proposal's turn in the plan (a card whose description starts with "Proposed: "): do it now, next, or later. */
  priority?: Priority;
};
export const PRIORITIES = ['now', 'next', 'later'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const isPriority = (v: unknown): v is Priority => (PRIORITIES as readonly unknown[]).includes(v);
/**
 * A step's brief. job: what it must get done. moment: where people are when they meet it. doubt: what stops them.
 * action: the one thing it asks them to do. Each is one line.
 */
export type Brief = { job?: string; moment?: string; doubt?: string; action?: string };
export const BRIEF: { key: keyof Brief; name: string; hint: string }[] = [
  { key: 'job', name: 'Its job', hint: 'What it must get done, such as: book the call' },
  { key: 'moment', name: 'Their moment', hint: 'Where people are when they meet it' },
  { key: 'doubt', name: 'What stops them', hint: 'The doubt or objection to answer' },
  { key: 'action', name: 'The one action', hint: 'What it asks them to do' },
];
/**
 * How a step brings people in by itself, over the plan's window. budget: money spent on it. cpm: cost per 1,000 views;
 * cpc: cost per click, for channels bought by the click (search). posts: pieces published. views: views per post, or with
 * no posts the people reached once (a list, an audience). followers: picks the published views per post.
 * An empty field uses the published benchmark (src/benchmarks.ts), where there is one.
 */
export type Reach = { budget?: number; cpm?: number; cpc?: number; posts?: number; views?: number; followers?: number };
// ---------- Channels and their editorial calendar ----------
export const POST_FORMATS = ['reel', 'carousel', 'image', 'text', 'video', 'story', 'thread', 'article', 'ad'] as const;
export type PostFormat = (typeof POST_FORMATS)[number];
export const POST_STATUSES = ['idea', 'draft', 'ready', 'out'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];
/**
 * One post on a channel's calendar. date: the day it goes out, yyyy-mm-dd. title: the hook or working title.
 * status: unset means an idea. body: the caption or script. url: where it lives once it is out (https only).
 */
export type Post = { id: string; date: string; title: string; format?: PostFormat; status?: PostStatus; body?: string; url?: string };
/** Whether a channel is paid for or earned: an ad is paid, social and content are organic. Derived, never stored. */
export const trafficOf = (k: Kind): 'Paid' | 'Organic' | undefined => (k === 'ad' ? 'Paid' : k === 'social' || k === 'content' ? 'Organic' : undefined);
/** Posts and their calendar belong to the organic channels. A paid channel has a budget in the Plan; no other step has either. */
export const hasCalendar = (k: Kind) => trafficOf(k) === 'Organic';
/**
 * The posts a step shows and counts: an organic channel's. Posts saved on any other step (an ad, from when ads had a
 * calendar) stay in the file and come back if the step is made organic again; nothing reads them meanwhile.
 */
export const postsOf = (d: Pick<StepData, 'kind' | 'posts'>): Post[] => (hasCalendar(d.kind) ? d.posts ?? [] : []);
/** A channel's name: its platform's ("Instagram", "Meta") when it has one, else the step's own label. */
export const channelName = (d: { label: string; note?: string; platform?: string }) => platformOf(d)?.name ?? d.label;
/** The person's own label where it says more than the channel's name or the kind's ("Instagram reels", not "Instagram" or "Social"); else empty. */
export const ownLabel = (d: Pick<StepData, 'label' | 'kind' | 'note' | 'platform'>) => {
  const own = d.label.trim().toLowerCase();
  return own && own !== channelName(d).trim().toLowerCase() && own !== d.kind ? d.label.trim() : '';
};
/**
 * A channel step is named by its channel. A label that says more ("Instagram reels") moves to the description when that is
 * empty, and the platform it named stays picked; with a description already there the label is left as it is.
 * Applying it again changes nothing, and nothing is ever thrown away.
 */
export function asChannel(d: StepData): StepData {
  const p = trafficOf(d.kind) ? platformOf(d) : undefined;
  if (!p || d.note?.trim() || !ownLabel(d)) return d;
  return { ...d, label: p.name, note: d.label.trim(), platform: p.id };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** A day as yyyy-mm-dd, in the person's own time zone. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const dateOf = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
/** A real day between 2000 and 2199 written yyyy-mm-dd, else undefined: 2026-02-30 is no day. */
export const validDay = (v: unknown) => (typeof v === 'string' && /^2[01]\d\d-\d\d-\d\d$/.test(v) && isoDay(dateOf(v)) === v ? v : undefined);
export const addDays = (day: string, n: number) => { const d = dateOf(day); d.setDate(d.getDate() + n); return isoDay(d); };
/** The plan's window as days: its first (the plan's start, else today) and its last. */
export function planWindow(plan: Pick<Plan, 'start' | 'days'> = {}, today = isoDay(new Date())) {
  const start = plan.start ?? today;
  return { start, last: addDays(start, (plan.days ?? 30) - 1) };
}
/** The posts of a calendar that go out inside the plan's window: the ones the forecast counts. */
export function postsInWindow(d: Pick<StepData, 'kind' | 'posts'>, plan?: Pick<Plan, 'start' | 'days'>, today?: string): Post[] {
  const w = planWindow(plan, today);
  return postsOf(d).filter((p) => p.date >= w.start && p.date <= w.last);
}
/** The days a month's grid shows, from the first of the month given: whole weeks, Monday first, the days of the months around it included. */
export function monthDays(first: string): string[] {
  const lead = (dateOf(first).getDay() + 6) % 7;
  const inMonth = new Date(dateOf(first).getFullYear(), dateOf(first).getMonth() + 1, 0).getDate();
  return Array.from({ length: Math.ceil((lead + inMonth) / 7) * 7 }, (_, i) => addDays(first, i - lead));
}
/** A date every reader parses the same way, whatever the browser's language: "16 Dec 2026", or "16 Dec" without its year. */
export const dateText = (day: string, year = true) => dateOf(day).toLocaleDateString('en-GB', year ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
/** A day in two words, as the calendar and the cards say it: "Tue 16". */
export const dayLabel = (day: string) => `${dateOf(day).toLocaleDateString('en-US', { weekday: 'short' })} ${dateOf(day).getDate()}`;
/** A calendar in a few words: "12 posts · next Tue 16" (the first post from today on), "3 posts" when none is ahead, "No posts yet". */
export function postsLine(posts: Post[] = [], today = isoDay(new Date()), win?: Pick<Plan, 'start' | 'days'>): string {
  if (!posts.length) return 'No posts yet';
  // With the plan's window given, posts outside it are on the calendar but not counted: the line says how many are in it.
  const w = win && planWindow(win, today);
  const inside = w ? posts.filter((p) => p.date >= w.start && p.date <= w.last).length : posts.length;
  if (inside < posts.length) return `${posts.length} post${posts.length === 1 ? '' : 's'} · ${inside} in the window`;
  const next = posts.map((p) => p.date).filter((x) => x >= today).sort()[0];
  return `${posts.length} post${posts.length === 1 ? '' : 's'}${next ? ` · next ${dayLabel(next)}` : ''}`;
}
/**
 * Posts from outside: a real day or the post is dropped; the title cut at 140 characters, the body at 5,000; a format
 * and a status only from the lists (an idea is stored as no status); a live address only over https; 400 posts at most.
 */
export function cleanPosts(v: unknown): Post[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const ids = new Set<string>();
  const list = v.map(obj).filter((p) => validDay(p.date)).slice(0, 400).map((p, i) => {
    let id = pageId(p.id) || `p${i + 1}`;
    while (ids.has(id)) id = `${id}x`.slice(-40);
    ids.add(id);
    return compact({
      id, date: p.date as string, title: str(p.title, 140),
      format: (POST_FORMATS as readonly unknown[]).includes(p.format) ? (p.format as PostFormat) : undefined,
      status: p.status !== 'idea' && (POST_STATUSES as readonly unknown[]).includes(p.status) ? (p.status as PostStatus) : undefined,
      body: str(p.body, 5000) || undefined, url: httpsUrl(p.url),
    });
  });
  return list.length ? list : undefined;
}
/**
 * Posts laid on a calendar: one whose id the calendar already has changes that post (only the fields given), every
 * other one is added. A post with no real day is skipped, and so is one past the 400th. For Claude's plan (Keep all)
 * and the MCP server.
 */
export function mergePosts(have: Post[] = [], incoming: unknown[]): { posts: Post[]; added: number; updated: number; skipped: number } {
  const posts = [...have];
  let added = 0, updated = 0, skipped = 0;
  for (const raw of incoming.map(obj)) {
    const at = posts.findIndex((p) => p.id === raw.id);
    const given = Object.fromEntries(Object.entries(raw).filter(([, x]) => x !== undefined));
    const [post] = cleanPosts([at >= 0 ? { ...posts[at], ...given } : { ...given, id: pageId(raw.id) || crypto.randomUUID().slice(0, 8) }]) ?? [];
    if (!post || (at < 0 && posts.length >= 400)) skipped++;
    else if (at >= 0) { posts[at] = post; updated++; }
    else { posts.push(post); added++; }
  }
  return { posts, added, updated, skipped };
}

/** Pieces that are built as pages on the site, so they have sections and go into the build prompt. */
export const hasSections = (k: Kind) => k === 'page' || k === 'form';

/** The named fields each kind has, in order, with the soft length a reader takes in at a glance. */
export const FIELDS: Partial<Record<Kind, { key: string; name: string; soft: number }[]>> = {
  email: [{ key: 'subject', name: 'Subject', soft: 50 }, { key: 'preview', name: 'Preview line', soft: 90 }],
  ad: [{ key: 'headline', name: 'Headline', soft: 40 }, { key: 'button', name: 'Button', soft: 20 }],
};
const fieldName = (k: string) => Object.values(FIELDS).flat().find((f) => f!.key === k)?.name ?? k;

/**
 * What a step's text is, in the words of its kind, one line per kind and written by hand (a kind's name dropped into a
 * sentence gives "the social itself"). write: the hint in its empty text field. ask: the hint in the chat's field while the
 * chat is about that step, for the kinds that take content.
 */
export const KIND_WORDS: Record<Kind, { write: string; ask?: string }> = {
  start: { write: 'Notes on where people start.' },
  ad: { write: 'Primary text: what the ad says.', ask: 'What should this ad say? Or ask about it' },
  social: { write: 'What this channel posts about, and for whom. The posts are on its calendar.', ask: 'What should this channel post about? Or ask about it' },
  content: { write: 'What this channel publishes, and for whom. The posts are on its calendar.', ask: 'What should this channel publish? Or ask about it' },
  email: { write: 'The email itself: write it here, or let Claude draft it.', ask: 'What should this email say? Or ask about it' },
  message: { write: 'The message people get: write it here, or let Claude draft it.', ask: 'What should this message say? Or ask about it' },
  page: { write: 'Notes on this page', ask: 'What should this page say? Or ask about it' },
  form: { write: 'Notes on this form', ask: 'What should this form ask? Or ask about it' },
  call: { write: 'The call script: how it opens, what to ask, how it ends.', ask: 'What should be said on this call? Or ask about it' },
  booking: { write: 'What people read when they book: what the meeting is, how long it takes, what comes next.', ask: 'What should people read when they book? Or ask about it' },
  payment: { write: 'What people read at the checkout: what they pay for, and what happens after.', ask: 'What should the checkout say? Or ask about it' },
  community: { write: 'What people find when they join: the welcome, the rules, what happens there.', ask: 'What should people find when they join? Or ask about it' },
  data: { write: 'What this list holds, and where it comes from.' },
  system: { write: 'What happens here by itself.' },
  task: { write: 'What has to be done here.' },
  goal: { write: 'What counts as reaching the goal.' },
};

/** A section is written once any of its words are. */
const sectionWritten = (s: Section) => !!(s.copy?.trim() || s.headline?.trim() || s.subhead?.trim());
/** Words on the step itself: the body, any field, or (a page) any section with words. Whether a step counts as written is `stepState`. */
export const isWritten = (d: StepData) =>
  !!d.body?.trim() || Object.values(d.fields ?? {}).some((v) => v.trim()) || (hasSections(d.kind) && !!d.sections?.some(sectionWritten));

/**
 * Where a step stands: one rule for the card's footer, the Feed and the Health count. A ticked task is done. An organic
 * channel's content is its posts (`posts`): it is written as soon as one goes out inside the plan's window, the posts
 * the forecast counts, and it says how many do ("7 posts in plan", "5 of 12 in plan"); words typed on the channel
 * itself are a note, not its content. Any other step with words on it is written, and says how many. A step that takes
 * content and has none is to write; every other step (a goal, a list, a task not ticked) has no state.
 */
export function stepState(d: StepData, plan?: Pick<Plan, 'start' | 'days'>, today?: string): { is: 'done' | 'written' | 'todo'; text: string; posts?: true } | null {
  if (d.kind === 'task' && d.done) return { is: 'done', text: 'Done' };
  if (hasCalendar(d.kind)) {
    const all = postsOf(d).length, inside = postsInWindow(d, plan, today).length;
    return { is: inside ? 'written' : 'todo', posts: true, text: !all ? 'No posts yet' : inside === all ? `${all} post${all === 1 ? '' : 's'} in plan` : `${inside} of ${all} in plan` };
  }
  const words = wordsOf(d);
  if (isWritten(d)) return { is: 'written', text: `${words} word${words === 1 ? '' : 's'}` };
  return takesContent(d.kind) ? { is: 'todo', text: 'To write' } : null;
}

const firstLine = (text?: string) => text?.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
/**
 * The hook: a step's real words once they exist, for the second row of its card. An organic channel's next post (the
 * first one from today on: its day and its title, from its calendar), an ad's headline, an email's subject, a page's or
 * a form's first section headline. For every other step, and where those are still empty, the first line of what is
 * written. what: the name of those words. An empty text: nothing is written yet, and the card shows the description alone.
 */
export function cardHook(d: StepData, today = isoDay(new Date())): { what: string; text: string; day?: string } {
  const next = postsOf(d).filter((p) => p.date >= today && p.title.trim()).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (next?.title.trim()) return { what: 'Next post', text: next.title.trim(), day: dayLabel(next.date) };
  const named = d.kind === 'ad' ? d.fields?.headline : d.kind === 'email' ? d.fields?.subject : undefined;
  if (named?.trim()) return { what: d.kind === 'ad' ? 'Headline' : 'Subject', text: named.trim() };
  const sections = hasSections(d.kind) ? d.sections ?? [] : [];
  const headline = sections.find((s) => s.headline?.trim())?.headline;
  if (headline) return { what: 'Headline', text: headline.trim() };
  return { what: 'First line', text: firstLine(sections.flatMap((s) => [s.subhead, s.copy]).find((x) => x?.trim())) || firstLine(d.body) };
}
/**
 * The description a card shows, under the hook or in its place: the person's own line. On a channel their own label
 * comes first where it says more than the channel's name ("Instagram reels · Three a week"): it is never thrown away.
 */
export const cardDesc = (d: StepData) => (trafficOf(d.kind) ? [ownLabel(d), d.note?.trim()].filter(Boolean).join(' · ') : d.note ?? '');

/** Everything written on a step as plain lines: its fields, the page's sections, then the body. For copying, counting and Claude. */
export function stepText(d: StepData): string {
  const out = Object.entries(d.fields ?? {}).filter(([, v]) => v.trim()).map(([k, v]) => `${fieldName(k)}: ${v.trim()}`);
  if (hasSections(d.kind)) {
    for (const s of (d.sections ?? []).filter(sectionWritten)) {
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
  ...(hasSections(d.kind) ? (d.sections ?? []).flatMap((s) => [s.headline ?? '', s.subhead ?? '', s.copy ?? '', s.cta?.text ?? '']) : []),
].join(' ').split(/\s+/).filter(Boolean).length;

// ---------- Pages and sites: every page of a site is a card on the map ----------
export const SECTION_TYPES = ['hero', 'features', 'testimonials', 'cta', 'pricing', 'faq', 'form', 'video', 'steps', 'stats', 'comparison', 'before-after', 'logo-ticker', 'gallery', 'team', 'blog-list', 'contact', 'countdown', 'banner', 'footer', 'custom'] as const;
export type SectionType = (typeof SECTION_TYPES)[number];
/** cta.to: the card id of a page of the same site, the id of one of its standard pages, or an https URL. */
/** title: the block's name on the site board. headline, subhead, copy (the body) and cta.text: the words people read. */
export type Section = { id: string; type: SectionType; title: string; headline?: string; subhead?: string; copy?: string; visual?: string; cta?: { text: string; to?: string } };
export const UTILITY_KINDS = ['not-found', 'privacy', 'cookies', 'terms'] as const;
export type UtilityKind = (typeof UTILITY_KINDS)[number];
/**
 * A standard page (404, privacy, cookies, terms) is no stage of the journey: it never becomes a card. Every site has
 * the four; only the ones the person edited are stored, on the site's home (`standardPages` in library.ts gives all four).
 */
export type StandardPage = { id: string; utility: UtilityKind; title: string; sections: Section[]; url?: string };
/** The id of a standard page nobody edited yet (it is not stored): a button can already point at it. */
export const standardId = (kind: UtilityKind) => `std-${kind}`;
/**
 * What a site's home carries. project and industry: the library choice the site started from (src/library.ts), kept for suggestions and Claude.
 * fold: on the map the site shows its main pages only (`siteFolds`, below).
 */
export type Site = { project?: string; industry?: string; standard?: StandardPage[]; fold?: boolean };
/**
 * Where a page sits. kind: its library kind (landing, thank-you, pricing...). site: the card id of its site's home; unset
 * means this page is a home, or a page on its own. parent: the page above it in the site; unset means it hangs from the home.
 * keep: the page stays on the map when its site is folded.
 */
export type PageRef = { kind?: string; site?: string; parent?: string; keep?: boolean };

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

/** Sections from their names (and words, when given): a type missing or unknown is guessed from the name. */
export function toSections(list: { type?: string; title: string; headline?: string; subhead?: string; copy?: string }[]): Section[] {
  return list.slice(0, 40).map((s, i) => compact({
    id: `s${i + 1}`, type: (SECTION_TYPES as readonly string[]).includes(s.type ?? '') ? (s.type as SectionType) : guessType(String(s.title ?? '')),
    title: String(s.title ?? '').slice(0, 120), headline: str(s.headline, 300) || undefined, subhead: str(s.subhead, 500) || undefined,
    copy: typeof s.copy === 'string' ? s.copy.slice(0, 4000) || undefined : undefined,
  })).filter((s) => s.title.trim());
}

/** A page or form card: the pieces that have sections and can belong to a site. */
export const isPage = (n: AppNode | undefined): n is StepNode => n?.type === 'step' && hasSections(n.data.kind);

// ---------- Leads: an email, a message or a call only reaches someone who left their contact ----------
type Card = { type?: string; data: object } | undefined;
const stepData = (n: Card) => (n?.type === 'step' ? (n.data as StepData) : undefined);
/** A thank-you page: people only get there by sending the form, so they are leads when they arrive. */
export const isThankYou = (n: Card) => { const d = stepData(n); return !!d && hasSections(d.kind) && d.page?.kind === 'thank-you'; };
/** Steps that need a contact to exist: an email, a message, a call. */
export const needsLead = (n: Card) => ['email', 'message', 'call'].includes(stepData(n)?.kind ?? '');
/**
 * People leave their contact here and become leads. The step's own `lead` wins; unset, the default: a form, a booking,
 * a payment, a page with a form section, a thank-you page. Never a step that itself needs a contact. The one place this rule lives.
 */
export function capturesLead(n: Card): boolean {
  const d = stepData(n);
  if (!d || needsLead(n)) return false;
  return d.lead ?? (['form', 'booking', 'payment'].includes(d.kind) || (d.kind === 'page' && !!d.sections?.some((s) => s.type === 'form')) || isThankYou(n));
}

/**
 * The site tree as pairs: the page above (its parent, else its site's home) and the page. Derived from the pages, never
 * stored as arrows. With `edges`, the pairs an arrow already joins are left out.
 * `shown`: the tree as the map draws it. A page a folded site keeps off the map (`hidden`) has no pair, and a page that
 * shows under one hangs from the nearest page above it that shows (the home always does), so a folded site still reads as one tree.
 */
export function treeLinks(nodes: AppNode[], edges: { source: string; target: string }[] = [], shown = false): { source: string; target: string }[] {
  const pages = new Map(nodes.filter(isPage).map((n) => [n.id, n]));
  const joined = new Set(edges.flatMap((e) => [`${e.source}>${e.target}`, `${e.target}>${e.source}`]));
  const above = (n: StepNode, site: string) => { const { parent } = n.data.page!; return parent && parent !== n.id && pages.get(parent)?.data.page?.site === site ? parent : site; };
  return [...pages.values()].flatMap((n) => {
    const site = n.data.page?.site;
    if (!site || site === n.id || !pages.has(site) || (shown && n.hidden)) return [];
    let up = above(n, site);
    // Parents that loop never reach a page that shows: then the home.
    for (let i = 0; shown && up !== site && pages.get(up)!.hidden; i++) up = i < 60 ? above(pages.get(up)!, site) : site;
    return joined.has(`${up}>${n.id}`) ? [] : [{ source: up, target: n.id }];
  });
}

/**
 * Folding a site. On the map a folded site keeps its main pages: its entry page, every page an arrow touches (solid or
 * dashed, in or out: those are part of the journey) and every page marked to stay (`page.keep`). The others are its side
 * pages: not drawn on the map, and nothing else changes. They stay on the site board, in the Feed, in the Plan, in the
 * file and in what Claude is told.
 * Each site of more than one page: its home's id, how many pages it has, its side pages, and whether it is folded
 * (`site.fold` on its home). A site with no side page has nothing to fold.
 */
export function siteFolds(nodes: AppNode[], edges: { source: string; target: string }[]): { id: string; pages: number; side: string[]; folded: boolean }[] {
  const pages = new Map(nodes.filter(isPage).map((n) => [n.id, n]));
  const touched = new Set(edges.flatMap((e) => [e.source, e.target]));
  const sites = new Map<string, { id: string; pages: number; side: string[]; folded: boolean }>();
  for (const { target } of treeLinks(nodes)) {
    const page = pages.get(target)!.data.page!;
    const home = page.site!;
    const s = sites.get(home) ?? sites.set(home, { id: home, pages: 1, side: [], folded: !!pages.get(home)!.data.site?.fold }).get(home)!;
    s.pages++;
    if (!page.keep && !touched.has(target)) s.side.push(target);
  }
  return [...sites.values()];
}
/**
 * The pages off the map right now: the side pages of every folded site, but for one that is selected. Whatever leads to
 * a page (a list, the panel's arrows, Claude) selects it, so it shows while it is the one being looked at, and the fold
 * the person chose for the other pages stays as it is.
 */
export function foldedAway(nodes: AppNode[], edges: { source: string; target: string }[]): Set<string> {
  const picked = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
  return new Set(siteFolds(nodes, edges).flatMap((s) => (s.folded ? s.side.filter((id) => !picked.has(id)) : [])));
}
/**
 * One line for whoever reads the map as text (Claude over MCP or in the chat, the build prompt): which sites are folded on
 * the map, and that none of their pages is missing. Empty when no site is folded.
 */
export function foldNote(nodes: AppNode[], edges: { source: string; target: string }[]): string {
  const label = (id: string) => (nodes.find((n) => n.id === id) as StepNode).data.label.replace(/\s+/g, ' ');
  const list = siteFolds(nodes, edges).filter((s) => s.folded && s.side.length).map((s) => `"${label(s.id)}" shows ${s.pages - s.side.length} of its ${s.pages} pages`);
  return list.length ? `Folded on the journey map, by the person's choice: ${list.join('; ')} (its entry page, the pages an arrow touches and the ones marked to stay). No page is missing: the others are only not drawn there, and every page is listed here.` : '';
}
/** A home's data with its site folded, or not. */
export function withFold(d: StepData, on: boolean): StepData {
  const site = compact({ ...d.site, fold: on || undefined });
  return compact({ ...d, site: Object.keys(site).length ? site : undefined });
}

/** The pages of the site `id` belongs to: the home first, then each page under the page above it, with its depth. A page on its own is a site of one. */
export function sitePages(nodes: AppNode[], id: string): { node: StepNode; depth: number }[] {
  const pages = new Map(nodes.filter(isPage).map((n) => [n.id, n]));
  const links = treeLinks(nodes);
  const me = pages.get(id);
  if (!me) return [];
  const home = links.some((l) => l.target === id) ? pages.get(me.data.page!.site!)! : me;
  const out = [{ node: home, depth: 0 }];
  const seen = new Set([home.id]);
  const walk = (up: string, depth: number) => {
    for (const l of links) if (l.source === up && !seen.has(l.target)) { seen.add(l.target); out.push({ node: pages.get(l.target)!, depth }); walk(l.target, depth + 1); }
  };
  walk(home.id, 1);
  // Parents that loop never reach the home: those pages still show, right under it.
  for (const n of pages.values()) if (!seen.has(n.id) && n.data.page?.site === home.id) out.push({ node: n, depth: 1 });
  return out;
}

/** What stays when pieces go: the pages under a deleted page hang from the page above it, the pages of a deleted home stand on their own. */
export function unhook(nodes: AppNode[], gone: AppNode[]): AppNode[] {
  const up = new Map(gone.map((g) => [g.id, g.type === 'step' ? g.data.page?.parent : undefined]));
  return nodes.map((n) => {
    const p = n.type === 'step' ? n.data.page : undefined;
    if (!p || n.type !== 'step') return n;
    if (p.site && up.has(p.site)) return { ...n, data: compact({ ...n.data, page: p.kind ? { kind: p.kind } : undefined }) };
    let parent = p.parent;
    for (let i = 0; parent && up.has(parent) && i < 100; i++) parent = up.get(parent);
    return parent === p.parent ? n : { ...n, data: { ...n.data, page: compact({ ...p, parent }) } };
  });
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
export type NoteData = { text: string; color?: NoteColor; by?: 'you' | 'claude'; agent?: string; imported?: true };
/** How a note looks and who it says made it: amber and "You" unless it says otherwise; an agent by its name, never its mark (a note is on the map). */
export const noteLook = (d: NoteData) => ({ ...NOTE_COLORS[d.color ?? 'amber'], by: authorName(d) });

type Author = { by?: string; agent?: string; imported?: true };
/**
 * Who wrote each comment and note as the server saved them (its answer to the app's save), put on the pieces on screen
 * or in an undo step: where the words are the ones saved (the server's verdict is on those words), the rest as it is,
 * so what was typed meanwhile is kept.
 */
export function withAuthors<N extends AppNode | MapDoc['nodes'][number]>(nodes: N[], saved: MapDoc): N[] {
  const was = new Map(saved.nodes.map((n) => [n.id, n]));
  const who = <T extends Author & { text: string }>(x: T, s: Author & { text: string }) => {
    if (x.text !== s.text) return x;
    const { by: _b, agent: _a, imported: _i, ...rest } = x;
    return compact({ ...rest, by: s.by, agent: s.agent, imported: s.imported }) as unknown as T;
  };
  return nodes.map((n) => {
    const s = was.get(n.id);
    if (n.type === 'note' && s?.type === 'note') return { ...n, data: who(n.data as NoteData, s.data) };
    if (n.type !== 'step' || s?.type !== 'step' || !(n.data as StepData).comments) return n;
    const cs = new Map((s.data.comments ?? []).map((c) => [c.id, c]));
    return { ...n, data: { ...n.data, comments: (n.data as StepData).comments!.map((c) => (cs.has(c.id) ? who(c, cs.get(c.id)!) : c)) } };
  });
}

const claims = (x: Author) => x.by === 'claude' || !!x.agent;
/**
 * A map whose agents' items this computer cannot vouch for (a share link, a file, a map new here: src/share.ts
 * fromElsewhere, server/store.ts vouch): every comment and note that claims an agent is imported, read as
 * "Imported · says Codex" and never as the agent's own (agents.ts authorName).
 */
export function asImported(d: MapDoc): MapDoc {
  const imp = <T extends Author>(x: T): T => (claims(x) ? { ...x, by: 'claude', imported: true } : x);
  return { ...d, nodes: d.nodes.map((n) => {
    if (n.type === 'note') return { ...n, data: imp(n.data) };
    return n.type === 'step' && n.data.comments ? { ...n, data: { ...n.data, comments: n.data.comments.map(imp) } } : n;
  }) as MapDoc['nodes'] };
}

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
 * id: the map's own, made once and kept in files and share links. The library of maps files each map under it
 * (src/mapLibrary.ts); a map from before ids, a template or a drawing by Claude has none until it is opened.
 */
export type MapDoc = { version: 1; id?: string; name: string; description?: string; goal?: string; topic?: string; plan?: Plan; runs?: SimRun[]; nodes: AppNode[]; edges: AppEdge[] };
/** What if: one step's share that moves on (a decision's share that says yes), changed for a run only. The map keeps its own. */
export type WhatIf = { id: string; rate: number };
/**
 * One finished run of Simulate, kept with the map: the newest RUNS_KEPT. people: the number typed (none: the example);
 * days: the window it ran over; drop: the step most people left at. Names are read from the map when shown.
 */
export type SimRun = { id: string; at: number; people?: number; days: number; whatIf?: WhatIf; entered: number; leads: number; converted: number; drop?: string };
export const RUNS_KEPT = 12;
/**
 * What a map id looks like: 4 to 24 lowercase letters and digits. It names a file on disk, so it is checked wherever one
 * comes from outside; "com1" to "lpt9" are left out because Windows reads those names as devices, not files.
 */
export const MAP_ID = /^(?!(?:com|lpt)\d$)[a-z0-9]{4,24}$/;
export const newMapId = () => crypto.randomUUID().slice(0, 8);
/**
 * The plan around the map. audience: who it is for. niche: picks the benchmark column. days: the window budgets and posts
 * are planned over (30 when unset). currency: how money is shown; nothing is converted. target: how many people should
 * reach the goal in the window. strategy: the strategy text, typed or drafted by Claude. start: the first day of the
 * window, yyyy-mm-dd; unset means today.
 */
export type Plan = { audience?: string; niche?: Niche; days?: number; currency?: Currency; target?: number; strategy?: string; start?: string };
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
    target: within(p.target, 0, 1e9), strategy: str(p.strategy, 8000) || undefined, start: validDay(p.start),
  });
};
const platform = (v: unknown) => (typeof v === 'string' && /^[a-z0-9]{1,30}$/.test(v) ? v : undefined);
/** Which agent wrote it, kept as written when well formed (an agent this version does not know still loads: it reads as "other"), and whether it was imported. */
const marks = (x: Record<string, unknown>) => {
  const agent = typeof x.agent === 'string' && AGENT_WORD.test(x.agent) ? x.agent : undefined;
  return { agent, imported: (x.by === 'claude' || agent) && x.imported === true ? (true as const) : undefined };
};
const comments = (v: unknown) => {
  if (!Array.isArray(v)) return undefined;
  const list = v.slice(0, 200).map((c) => obj(c)).filter((c) => typeof c.text === 'string' && c.text)
    .map((c) => compact({ id: str(c.id, 40) || Math.random().toString(36).slice(2, 10), text: str(c.text, 2000), at: num(c.at), by: c.by === 'claude' ? ('claude' as const) : undefined, ...marks(c) }));
  return list.length ? list : undefined;
};
const httpsUrl = (v: unknown) => (typeof v === 'string' && /^https:\/\/[^\s]{3,500}$/.test(v) ? v : undefined);
const slug = (v: unknown) => (typeof v === 'string' && /^[a-z][a-z-]{0,29}$/.test(v) ? v : undefined);
const pageId = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : '');

/**
 * A page's sections, at most 40. Unknown types become "custom" (the words are kept); a button with no text is no button.
 * A section saved as its name alone (maps from before sections had types) gets its type from the name.
 */
function sectionList(v: unknown): Section[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const sids = new Set<string>();
  const list = v.filter((x) => (typeof x === 'string' ? x.trim() : x && typeof x === 'object')).slice(0, 40).map((x, j) => {
    const s = typeof x === 'string' ? { title: x, type: guessType(x) } : obj(x);
    let sid = pageId(s.id) || `s${j + 1}`;
    while (sids.has(sid)) sid = `${sid}x`.slice(-40);
    sids.add(sid);
    const c = obj(s.cta);
    const cta = str(c.text, 80).trim() ? compact({ text: str(c.text, 80), to: httpsUrl(c.to) ?? (str(c.to, 100) || undefined) }) : undefined;
    return compact({
      id: sid, type: (SECTION_TYPES as readonly string[]).includes(s.type as string) ? (s.type as SectionType) : 'custom',
      title: str(s.title, 120), headline: str(s.headline, 300) || undefined, subhead: str(s.subhead, 500) || undefined,
      copy: str(s.copy, 4000) || undefined, visual: str(s.visual, 1000) || undefined, cta,
    });
  });
  return list.length ? list : undefined;
}

/** What a home carries from outside: a known library choice and one standard page of each kind. Nothing valid = no site. */
export function sanitizeSite(raw: unknown): Site | undefined {
  const r = obj(raw);
  const seen = new Set<string>();
  const standard = (Array.isArray(r.standard) ? r.standard : []).map(obj).flatMap((p, i) => {
    const utility = (UTILITY_KINDS as readonly string[]).includes(p.utility as string) ? (p.utility as UtilityKind) : undefined;
    if (!utility || seen.has(utility)) return [];
    seen.add(utility);
    return [compact({ id: pageId(p.id) || `std${i + 1}`, utility, title: str(p.title, 120), sections: sectionList(p.sections) ?? [], url: webUrl(p.url) })];
  });
  const site = compact({ project: slug(r.project), industry: slug(r.industry), standard: standard.length ? standard : undefined, fold: r.fold === true ? true : undefined });
  return Object.keys(site).length ? site : undefined;
}
const pageRef = (v: unknown): PageRef | undefined => {
  const p = obj(v);
  const ref = compact({ kind: str(p.kind, 40) || undefined, site: str(p.site, 100) || undefined, parent: str(p.parent, 100) || undefined, keep: p.keep === true ? true : undefined });
  return Object.keys(ref).length ? ref : undefined;
};

/**
 * A map saved when a site lived inside its page card (`data.site.pages`). The root page becomes the card itself, every
 * other page a card of its own under it, and the standard pages stay on the home. A page keeps its id as its card's id
 * when that id is free, so buttons still find it; otherwise the buttons follow the new id.
 */
function unnest(rawNodes: unknown[]): unknown[] {
  const taken = new Set(rawNodes.map((n) => obj(n).id));
  return rawNodes.flatMap((raw) => {
    const n = obj(raw);
    const d = obj(n.data);
    const site = obj(d.site);
    if (n.type !== 'step' || !Array.isArray(site.pages)) return [raw];
    const all = site.pages.slice(0, 60).map(obj);
    const standard = all.filter((p) => (UTILITY_KINDS as readonly unknown[]).includes(p.utility));
    const plain = all.filter((p) => !standard.includes(p));
    const root = plain.find((p) => p.parentId == null) ?? plain[0] ?? {};
    const ids = new Map<unknown, unknown>([[root.id, n.id]]);
    for (const p of plain) {
      if (p === root) continue;
      let id = pageId(p.id) || 'page';
      for (let k = 2; taken.has(id); k++) id = `${pageId(p.id) || 'page'}-${k}`;
      taken.add(id);
      ids.set(p.id, id);
    }
    const moved = (list: unknown) => (Array.isArray(list) ? list : []).map((s) => {
      const c = obj(obj(s).cta);
      return ids.has(c.to) ? { ...obj(s), cta: { ...c, to: ids.get(c.to) } } : s;
    });
    const at = obj(n.position);
    const note = [str(d.note), str(root.goal)].filter(Boolean);
    return [
      { ...n, data: {
        ...d, sections: moved(root.sections), page: { kind: root.kind }, url: d.url ?? root.url,
        // One line now says what the page is for: the card's description, then the old goal when both were written.
        note: note.length > 1 && note[0] !== note[1] ? `${note[0].replace(/[.\s]+$/, '')}. Goal: ${note[1]}` : note[0],
        site: { project: site.project, industry: site.industry, standard: standard.map((p) => ({ ...p, sections: moved(p.sections) })) },
      } },
      // ponytail: a plain grid under the home, four across; it may land on other cards (opening a map pushes those apart). Arrange lays it out properly.
      ...plain.filter((p) => p !== root).map((p, i) => ({
        id: ids.get(p.id), type: 'step', position: { x: num(at.x) + (i % 4) * 300, y: num(at.y) + 260 * (1 + Math.floor(i / 4)) },
        data: { label: p.title, kind: 'page', color: KIND_COLOR.page, note: p.goal, url: p.url, sections: moved(p.sections),
          page: { kind: p.kind, site: n.id, parent: ids.get(p.parentId) === n.id ? undefined : ids.get(p.parentId) } },
      })),
    ];
  });
}

/**
 * Page links that hold, the rest dropped. A site names a home: another page card that is itself in no site. A parent
 * is another page of the same site, and parents never loop. A button goes to a page of its own site, one of the site's
 * standard pages or an https address. Only a home keeps a library choice, a fold and standard pages; only a page of a
 * site keeps its mark to stay on the map.
 */
function linkPages(nodes: AppNode[]): AppNode[] {
  const steps = new Map(nodes.filter((n): n is StepNode => n.type === 'step').map((n) => [n.id, n]));
  // Read before anything is changed, so the answer never depends on the order of the cards.
  const homeOf = new Map([...steps.values()].map((n) => {
    const h = n.data.page?.site && n.data.page.site !== n.id ? steps.get(n.data.page.site) : undefined;
    return [n.id, h && !h.data.page?.site ? h.id : undefined];
  }));
  const parentOf = new Map([...steps.values()].map((n) => {
    const site = homeOf.get(n.id);
    const up = n.data.page?.parent;
    return [n.id, site && up && up !== n.id && up !== site && homeOf.get(up) === site ? up : undefined];
  }));
  for (const n of steps.values()) {
    if (!n.data.page) continue;
    const site = homeOf.get(n.id);
    // Walk up: a parent chain that never ends (a loop) is cut, so the page hangs from the home.
    let up = parentOf.get(n.id);
    for (let i = 0; up && i <= steps.size; i++) up = parentOf.get(up);
    const ref = compact({ kind: n.data.page.kind, site, parent: up ? undefined : parentOf.get(n.id), keep: site ? n.data.page.keep : undefined });
    n.data = compact({ ...n.data, page: Object.keys(ref).length ? ref : undefined, site: site ? undefined : n.data.site });
  }
  for (const n of steps.values()) {
    const home = steps.get(homeOf.get(n.id) ?? n.id)!;
    const stored = home.data.site?.standard ?? [];
    // The site's standard pages: the stored ones by their id, the others by the id they have before anyone edits them.
    const std = UTILITY_KINDS.map((k) => stored.find((p) => p.utility === k)?.id ?? standardId(k));
    const known = (to?: string) => (!to || httpsUrl(to) || to === home.id || std.includes(to) || homeOf.get(to) === home.id ? to : undefined);
    const fix = (list: Section[]) => { for (const s of list) if (s.cta && s.cta.to !== known(s.cta.to)) s.cta = { text: s.cta.text }; };
    fix(n.data.sections ?? []);
    for (const p of n.data.site?.standard ?? []) fix(p.sections);
  }
  return nodes;
}
const lines =(v: unknown, max: number, len: number) => {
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
/** Saved runs as kept: whole numbers in range, a what-if only on a step that is still on the map, the newest RUNS_KEPT. */
export function runsOf(v: unknown, ids: Set<string>): SimRun[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const count = (x: unknown) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 10_000_000 ? (x as number) : undefined);
  const list = v.flatMap((raw): SimRun[] => {
    const r = obj(raw);
    const w = obj(r.whatIf);
    const days = whole(r.days, 1, 365), at = typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : undefined;
    const entered = count(r.entered), leads = count(r.leads), converted = count(r.converted);
    if (typeof r.id !== 'string' || !r.id || days === undefined || at === undefined || entered === undefined || leads === undefined || converted === undefined) return [];
    const whatIf = typeof w.id === 'string' && ids.has(w.id) && unit(w.rate) !== undefined ? { id: w.id, rate: unit(w.rate)! } : undefined;
    return [compact({ id: str(r.id, 16), at, people: whole(r.people, 10, 20000), days, whatIf, entered, leads, converted, drop: typeof r.drop === 'string' && ids.has(r.drop) ? r.drop : undefined })];
  });
  return list.length ? list.slice(-RUNS_KEPT) : undefined;
}
/** A brief as saved: its four lines, each one line of 300 characters at most; none written is no brief. */
export function briefOf(v: unknown): Brief | undefined {
  const o = obj(v);
  const b: Brief = compact(Object.fromEntries(BRIEF.map(({ key }) => [key, str(o[key], 300).replace(/\s+/g, ' ').trim() || undefined])));
  return Object.keys(b).length ? b : undefined;
}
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
        data: asChannel(compact({
          // A goal was red until 14/12/2026: red now means people lost, so a red goal comes back green.
          label: str(d.label), kind: kind(d.kind), color: kind(d.kind) === 'goal' && d.color === 'red' ? 'green' : color(d.color),
          sections: sectionList(d.sections), page: pageRef(d.page), fires: lines(d.fires, 8, 80),
          note: str(d.note) || undefined, body: str(d.body, 20000) || undefined, fields: fields(d.fields), emoji: str(d.emoji, 8) || undefined,
          done: d.done === true ? true : undefined,
          rate: unit(d.rate), days: daysNum(d.days), platform: platform(d.platform), comments: comments(d.comments),
          site: sanitizeSite(d.site), url: webUrl(d.url), todo: lines(d.todo, 10, 300),
          reach: reach(d.reach), lead: typeof d.lead === 'boolean' ? d.lead : undefined, posts: cleanPosts(d.posts), brief: briefOf(d.brief), auto: d.auto === true && AUTO_KINDS.includes(kind(d.kind)) ? true : undefined,
          priority: isPriority(d.priority) ? d.priority : undefined,
        })),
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
        data: compact({ text: str(d.text), color: typeof d.color === 'string' && Object.hasOwn(NOTE_COLORS, d.color) ? (d.color as NoteColor) : undefined, by: d.by === 'claude' || d.by === 'you' ? (d.by as 'claude' | 'you') : undefined, ...marks(d) }),
      });
  }
  return null;
}

// Every map from outside (file, share link, browser storage) passes through here:
// only known fields survive, so a crafted file cannot inject styles or props.
export function sanitize(raw: unknown): MapDoc {
  const r = obj(raw);
  if (!Array.isArray(r.nodes) || !Array.isArray(r.edges)) throw new Error('This is not a Funnelplan map.');
  if (r.nodes.length > 2000 || r.edges.length > 5000) throw new Error('Map too large.');
  const nodes = linkPages(unnest(r.nodes).map(cleanNode).filter((n): n is AppNode => n !== null));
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
  return compact({ version: 1 as const, id: typeof r.id === 'string' && MAP_ID.test(r.id) ? r.id : undefined,
    name: str(r.name, 120) || 'Untitled map', description: str(r.description, 600) || undefined,
    goal: str(r.goal, 300) || undefined, topic: str(r.topic, 600) || undefined, plan: plan(r.plan), runs: runsOf(r.runs, new Set(nodes.map((n) => n.id))), nodes, edges });
}
