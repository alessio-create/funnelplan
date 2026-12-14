// Libraries of ready pages and sections: page kinds, project blueprints, industries and how to write each section.
// Pure data and small pure functions, shared by the site board, Claude and the MCP server.
// Ported from the earlier hosted Sitemap Studio (same author, MIT), mapped onto today's section types.
import { UTILITY_KINDS, sitePages, standardId, type AppEdge, type AppNode, type Section, type SectionType, type Site, type StandardPage, type StepData, type UtilityKind } from './model.ts';
import { planSite } from './flow.ts';

// ---------- Standard pages: every site has the four. Each starts from a short outline, never legal advice ----------
const OUTLINE = 'An outline to start from: have the final text checked by whoever handles your legal matters before you publish.';
const STANDARD: Record<UtilityKind, { title: string; sections: Omit<Section, 'id'>[] }> = {
  'not-found': { title: 'Page not found', sections: [{ type: 'hero', title: 'This page does not exist', copy: 'The link may be old or mistyped.', cta: { text: 'Back to the home page' } }] },
  privacy: { title: 'Privacy policy', sections: [
    { type: 'custom', title: 'Who runs this site', copy: `The name and contact details of whoever is responsible for your data. ${OUTLINE}` },
    { type: 'custom', title: 'What data is collected and why', copy: 'What people type in forms, what is measured on visits, and what each is used for.' },
    { type: 'custom', title: 'How long it is kept and who receives it', copy: 'The tools that process the data (email, analytics, payments) and for how long.' },
    { type: 'custom', title: 'Your rights', copy: 'How to see, correct or delete your data, and whom to write to.' },
  ] },
  cookies: { title: 'Cookie policy', sections: [
    { type: 'custom', title: 'What cookies are', copy: `Small files a site stores in the browser. ${OUTLINE}` },
    { type: 'custom', title: 'Which cookies this site uses', copy: 'Each tool that sets cookies, what for, and for how long.' },
    { type: 'custom', title: 'How to change your choice', copy: 'Where to reopen the cookie settings, and how to clear cookies in the browser.' },
  ] },
  terms: { title: 'Terms of use', sections: [
    { type: 'custom', title: 'Who runs this site', copy: `Name and contact details. ${OUTLINE}` },
    { type: 'custom', title: 'Using the site', copy: 'What visitors may and may not do with the site and its content.' },
    { type: 'custom', title: 'Purchases, if you sell here', copy: 'Payments, delivery, cancellations and refunds.' },
    { type: 'custom', title: 'Changes and contact', copy: 'How these terms change and how to reach you.' },
  ] },
};
/**
 * A site's four standard pages (404, privacy, cookies, terms), always the four and in that order: the one stored on the
 * home where the person edited it, else its starting outline. An outline's ids never change, so the site board can
 * open it and a button can point at it before anything is stored; its 404 button goes back to the home.
 */
export function standardPages(home: { id: string; data: StepData }): StandardPage[] {
  const stored = home.data.site?.standard ?? [];
  return UTILITY_KINDS.map((k) => stored.find((p) => p.utility === k) ?? {
    id: standardId(k), utility: k, title: STANDARD[k].title,
    sections: STANDARD[k].sections.map((s, i) => ({ ...s, id: `${k}-${i + 1}`, ...(s.cta && { cta: { ...s.cta, to: home.id } }) })),
  });
}
/**
 * The standard pages listed outside the site board (the home's card on the map, Copy as prompt, get_site): the four for a
 * site of two pages or more, or once one of them was edited. A page on its own lists none: its card stays clean.
 */
export function shownStandard(nodes: AppNode[], id: string): StandardPage[] {
  const site = sitePages(nodes, id);
  const home = site[0]?.node;
  return home && (site.length > 1 || home.data.site?.standard?.length) ? standardPages(home) : [];
}

export type Sec = { type: SectionType; title: string };
export type PageKind = { label: string; description: string; sections: Sec[] };
const s = (type: SectionType, title: string): Sec => ({ type, title });

export const WEBSITE_KINDS = ['home', 'about', 'services', 'service-detail', 'pricing', 'case-studies', 'case-study', 'blog', 'blog-post', 'contact'] as const;
export const FUNNEL_KINDS = ['landing', 'opt-in', 'quiz', 'results', 'vsl', 'sales', 'order', 'upsell', 'downsell', 'thank-you', 'confirmation', 'webinar-registration', 'webinar-replay', 'booking'] as const;
export type PageKindId = (typeof WEBSITE_KINDS)[number] | (typeof FUNNEL_KINDS)[number];

export const PAGE_KINDS: Record<PageKindId, PageKind> = {
  home: { label: 'Home', description: 'The front door: who it is for, what you offer, the next step.',
    sections: [s('hero', 'Hero with the promise'), s('features', 'What you get'), s('testimonials', 'What clients say'), s('cta', 'Next step')] },
  about: { label: 'About', description: 'The story, the mission and the people behind it.',
    sections: [s('hero', 'Who we are'), s('custom', 'Our story'), s('team', 'Team'), s('cta', 'Next step')] },
  services: { label: 'Services', description: 'Everything you offer, at a glance.',
    sections: [s('hero', 'Services'), s('features', 'What we offer'), s('steps', 'How it works'), s('cta', 'Next step')] },
  'service-detail': { label: 'Service detail', description: 'One service in depth.',
    sections: [s('hero', 'The service'), s('features', 'What is included'), s('faq', 'Questions'), s('cta', 'Next step')] },
  pricing: { label: 'Pricing', description: 'Plans and what each one includes.',
    sections: [s('hero', 'Pricing'), s('pricing', 'Plans'), s('faq', 'Questions about pricing')] },
  'case-studies': { label: 'Case studies', description: 'An index of the work done.',
    sections: [s('hero', 'Case studies'), s('gallery', 'Projects')] },
  'case-study': { label: 'Case study', description: 'One project and what came of it.',
    sections: [s('hero', 'The project'), s('before-after', 'Before and after'), s('stats', 'Results'), s('cta', 'Next step')] },
  blog: { label: 'Blog', description: 'The list of articles.',
    sections: [s('hero', 'Blog'), s('blog-list', 'Latest articles')] },
  'blog-post': { label: 'Blog post', description: 'One article, then a next step.',
    sections: [s('custom', 'Article'), s('cta', 'Next step')] },
  contact: { label: 'Contact', description: 'How to reach you, and what happens next.',
    sections: [s('contact', 'Get in touch'), s('faq', 'Questions')] },

  landing: { label: 'Landing page', description: 'One page with one goal.',
    sections: [s('hero', 'Hero with the promise'), s('features', 'What you get'), s('testimonials', 'What clients say'), s('cta', 'Next step')] },
  'opt-in': { label: 'Opt-in page', description: 'An email in exchange for a free resource.',
    sections: [s('hero', 'Hero with the free resource'), s('features', 'What is inside'), s('form', 'Get it free')] },
  quiz: { label: 'Quiz', description: 'A few questions that sort visitors.',
    sections: [s('hero', 'Quiz intro'), s('features', 'Why take it'), s('form', 'The questions')] },
  results: { label: 'Results', description: 'The answer to the quiz and what to do with it.',
    sections: [s('hero', 'Your result'), s('features', 'What we recommend'), s('cta', 'Next step')] },
  vsl: { label: 'VSL page', description: 'A sales video, then the offer.',
    sections: [s('video', 'Sales video'), s('pricing', 'The offer'), s('faq', 'Questions'), s('cta', 'Final call to action')] },
  sales: { label: 'Sales page', description: 'The long case for the offer, with its price.',
    sections: [s('hero', 'Hero with the promise'), s('custom', 'The problem'), s('features', 'The solution'), s('testimonials', 'What clients say'), s('pricing', 'The offer'), s('faq', 'Questions'), s('cta', 'Final call to action')] },
  order: { label: 'Order page', description: 'Checkout: the summary and the payment form.',
    sections: [s('pricing', 'Order summary'), s('form', 'Order form'), s('cta', 'Guarantee')] },
  upsell: { label: 'Upsell', description: 'A one-time offer right after the purchase.',
    sections: [s('hero', 'One more thing'), s('pricing', 'One-time offer'), s('cta', 'Add to my order')] },
  downsell: { label: 'Downsell', description: 'A lighter offer when the upsell is declined.',
    sections: [s('hero', 'Before you go'), s('pricing', 'A lighter option'), s('cta', 'Add it')] },
  'thank-you': { label: 'Thank-you page', description: 'Confirms the action and gives the next step.',
    sections: [s('hero', 'Thank you'), s('steps', 'Next steps'), s('cta', 'Next step')] },
  confirmation: { label: 'Confirmation', description: 'Confirms a registration or a booking.',
    sections: [s('hero', 'Confirmed'), s('steps', 'What happens next')] },
  'webinar-registration': { label: 'Webinar registration', description: 'Sign-up for a live or recorded webinar.',
    sections: [s('hero', 'Hero with the webinar'), s('features', 'What you will learn'), s('form', 'Save my seat')] },
  'webinar-replay': { label: 'Webinar replay', description: 'The replay with the main offer.',
    sections: [s('video', 'Replay'), s('pricing', 'The offer'), s('faq', 'Questions'), s('cta', 'Final call to action')] },
  booking: { label: 'Booking', description: 'Pick a time for a call or a meeting.',
    sections: [s('form', 'Pick a time'), s('steps', 'What to expect')] },
};
const isKind = (k: unknown): k is PageKindId => typeof k === 'string' && Object.hasOwn(PAGE_KINDS, k);
/** The name of a page's kind: the library's label when it is one of its kinds, else the words as typed. */
export const kindLabel = (k?: string) => (isKind(k) ? PAGE_KINDS[k].label : k);

// ---------- Project types: a starter tree of pages, parent by index ----------
export type Step = { kind: PageKindId; title?: string; parent: number | null; sections?: Sec[] };
export type Project = { label: string; description: string; funnel: boolean; pages: Step[] };
export const PROJECT_IDS = ['website', 'landing', 'lead-magnet', 'webinar', 'sales', 'quiz', 'booking'] as const;
export type ProjectId = (typeof PROJECT_IDS)[number];
export const PROJECTS: Record<ProjectId, Project> = {
  website: { label: 'Website', description: 'Home, about, services, pricing, contact', funnel: false, pages: [
    { kind: 'home', parent: null }, { kind: 'about', parent: 0 }, { kind: 'services', parent: 0 }, { kind: 'service-detail', parent: 2 },
    { kind: 'pricing', parent: 0 }, { kind: 'contact', parent: 0 }] },
  landing: { label: 'Landing page', description: 'One page that converts, and its thank-you', funnel: true, pages: [
    { kind: 'landing', parent: null }, { kind: 'thank-you', parent: 0 }] },
  'lead-magnet': { label: 'Lead magnet', description: 'A free resource for an email, then an offer', funnel: true, pages: [
    { kind: 'opt-in', parent: null }, { kind: 'thank-you', parent: 0 }, { kind: 'sales', parent: 1 }] },
  webinar: { label: 'Webinar', description: 'Registration, confirmation, replay and order', funnel: true, pages: [
    { kind: 'webinar-registration', parent: null }, { kind: 'confirmation', parent: 0 }, { kind: 'webinar-replay', parent: 0 }, { kind: 'order', parent: 2 }] },
  sales: { label: 'Sales or VSL', description: 'Sales page, order, upsell and thank-you', funnel: true, pages: [
    { kind: 'sales', parent: null }, { kind: 'order', parent: 0 }, { kind: 'upsell', parent: 1 }, { kind: 'thank-you', parent: 1 }] },
  quiz: { label: 'Quiz', description: 'A quiz, the personal result, then the offer', funnel: true, pages: [
    { kind: 'quiz', parent: null }, { kind: 'results', parent: 0 }, { kind: 'thank-you', parent: 1 }] },
  booking: { label: 'Booking', description: 'A page that leads to a booked call or an application', funnel: true, pages: [
    { kind: 'landing', parent: null }, { kind: 'booking', parent: 0 }, { kind: 'confirmation', parent: 1 }] },
};

// ---------- Industries: the same blueprints in the words of a trade ----------
/**
 * rename: page titles per kind. drop: kinds left out. add: extra pages for a website, under the first page of kind `under`
 * (else the home). swap: a section type replaced by another block, or null to leave it out. words: section titles retitled.
 */
export type Industry = {
  label: string; note?: string; short?: string; brief?: string; hideSections?: SectionType[]; rename?: Partial<Record<PageKindId, string>>; drop?: PageKindId[];
  add?: (Omit<Step, 'parent'> & { title: string; under?: PageKindId })[]; swap?: Partial<Record<SectionType, Sec | null>>; words?: Record<string, string>;
};
export const INDUSTRY_IDS = ['general', 'law-firm', 'saas', 'coach', 'local', 'ecommerce', 'agency'] as const;
export type IndustryId = (typeof INDUSTRY_IDS)[number];
export const INDUSTRIES: Record<IndustryId, Industry> = {
  general: { label: 'General' },
  'law-firm': {
    label: 'Law firm',
    note: 'Lawyers\' advertising is regulated and the rules vary by country and bar (in Italy art. 35 and art. 37 of the Codice Deontologico Forense). Many of them limit or ban testimonials, naming clients (in Italy even with their consent), comparisons with other lawyers, self-praise such as "best" or "leading", anything that promises or hints at a result, and free offers or urgency used to win clients. This set uses credentials, how the firm works, practice areas, fees, questions and a consultation instead: headlines say what the firm does and for whom, and each lawyer shows their professional title and bar. This is not legal advice: check your own bar\'s rules before publishing.',
    // The line the start panel shows; the full note opens under it and always goes to Claude.
    short: 'Lawyers\' advertising is regulated and varies by country and bar (in Italy art. 35 and art. 37 of the Codice Deontologico Forense). This set leaves out testimonials, client names, comparisons, self-praise and promised results. Not legal advice: check your bar\'s rules.',
    // Only for Claude: how to write fees and the booking form.
    brief: 'Fees: say how they are set (fixed, hourly or agreed in writing before work starts), what is included and what is billed separately; never compare with other firms\' fees, and no "no win, no fee" unless the rules allow it and you say what the client still pays. The booking form asks for contact details and the area of law only; case details wait for the meeting.',
    hideSections: ['testimonials', 'stats', 'comparison', 'before-after', 'logo-ticker', 'countdown'],
    rename: { about: 'The firm', services: 'Practice areas', 'service-detail': 'Practice area', pricing: 'Fees', blog: 'Insights', booking: 'Book a consultation' },
    drop: ['case-studies', 'case-study', 'upsell', 'downsell'],
    add: [
      { kind: 'about', title: 'Lawyer profiles', under: 'about', sections: [s('hero', 'Our lawyers'), s('team', 'Lawyer profiles'), s('features', 'Credentials and memberships')] },
      { kind: 'booking', title: 'Book a consultation', sections: [s('hero', 'Book a consultation'), s('form', 'Pick a time'), s('steps', 'How the first meeting works')] },
    ],
    swap: { testimonials: s('features', 'Credentials and memberships'), 'before-after': s('steps', 'How we work'), stats: null, comparison: null },
    words: { 'What you get': 'How we can help', 'What we offer': 'Areas we cover', 'What is included': 'How we handle it', 'The service': 'The practice area', 'Next step': 'Book a consultation',
      'Plans': 'How fees work', 'Questions about pricing': 'Questions about fees', 'Pick a time': 'Book a consultation',
      // Generic funnel titles that would carry a promise into a lawyer's page (compliance review 13/12).
      'Hero with the promise': 'Who we help and how', 'Guarantee': 'What the fee covers', 'The solution': 'How we approach it',
      'The offer': 'Fees for this service', 'Final call to action': 'Book a consultation', 'Your result': 'Your answers, in short',
      'What we recommend': 'What to bring to a consultation' },
  },
  saas: {
    label: 'SaaS',
    rename: { services: 'Features', 'service-detail': 'Use case', 'case-studies': 'Customers', 'case-study': 'Customer story', booking: 'Book a demo' },
    add: [
      { kind: 'blog', title: 'Docs', sections: [s('hero', 'Docs'), s('blog-list', 'Guides'), s('faq', 'Questions')] },
      { kind: 'blog', title: 'Changelog', sections: [s('hero', 'Changelog'), s('blog-list', 'Updates')] },
    ],
    words: { 'What you get': 'Key features', 'What we offer': 'Features', 'Next step': 'Sign up', 'Pick a time': 'Book a demo' },
  },
  coach: {
    label: 'Coach or creator',
    rename: { about: 'About me', services: 'Programs', 'service-detail': 'Program', 'case-studies': 'Client stories', 'case-study': 'Client story', booking: 'Book a discovery call', 'opt-in': 'Free guide' },
    add: [{ kind: 'booking', title: 'Book a discovery call', sections: [s('hero', 'Book a discovery call'), s('form', 'Pick a time'), s('steps', 'What we will cover')] }],
    words: { 'What we offer': 'Programs', 'Team': 'About me', 'Next step': 'Book a discovery call' },
  },
  local: {
    label: 'Local business',
    rename: { about: 'About us', contact: 'Visit us', booking: 'Book an appointment' },
    add: [
      { kind: 'contact', title: 'Locations', sections: [s('hero', 'Where to find us'), s('gallery', 'The place'), s('contact', 'Opening hours and directions')] },
      { kind: 'booking', title: 'Book an appointment', sections: [s('form', 'Pick a time'), s('steps', 'What to expect')] },
    ],
    words: { 'What clients say': 'Reviews', 'Next step': 'Book or call us' },
  },
  ecommerce: {
    label: 'E-commerce',
    rename: { about: 'Our story', services: 'Shop', 'service-detail': 'Product', 'case-studies': 'Reviews', order: 'Checkout' },
    drop: ['pricing'],
    add: [
      { kind: 'order', title: 'Cart', under: 'services', sections: [s('pricing', 'Your cart'), s('cta', 'Go to checkout')] },
      { kind: 'contact', title: 'Shipping and returns', sections: [s('hero', 'Shipping and returns'), s('steps', 'How delivery works'), s('faq', 'Questions about returns')] },
    ],
    words: { 'What you get': 'Best sellers', 'What we offer': 'Categories', 'What is included': 'Details', 'What clients say': 'Reviews', 'Next step': 'Shop now' },
  },
  agency: {
    label: 'Agency',
    rename: { 'case-studies': 'Work', 'case-study': 'Project', blog: 'Insights' },
    add: [
      { kind: 'case-studies', title: 'Work', sections: [s('hero', 'Work'), s('gallery', 'Projects'), s('logo-ticker', 'Clients')] },
      { kind: 'case-study', title: 'Project', under: 'case-studies' },
    ],
    words: { 'Next step': 'Start a project' },
  },
};
const industry = (id?: string) => INDUSTRIES[INDUSTRY_IDS.includes(id as IndustryId) ? (id as IndustryId) : 'general'];
const project = (id?: string) => PROJECTS[PROJECT_IDS.includes(id as ProjectId) ? (id as ProjectId) : 'website'];

/** A page of a kind, in an industry's words: its title and its sections top to bottom. A section named like the kind takes the page's title. */
export function libraryPage(kind: PageKindId, industryId?: string, step?: { title?: string; sections?: Sec[] }) {
  const ind = industry(industryId);
  const title = step?.title ?? ind.rename?.[kind] ?? PAGE_KINDS[kind].label;
  const seen = new Set<string>();
  const sections = (step?.sections ?? PAGE_KINDS[kind].sections).flatMap((sec) => {
    const to = ind.swap && Object.hasOwn(ind.swap, sec.type) ? ind.swap[sec.type] : sec;
    const out = to && { type: to.type, title: to.title === PAGE_KINDS[kind].label ? title : ind.words?.[to.title] ?? to.title };
    if (!out || seen.has(out.type + out.title)) return [];
    seen.add(out.type + out.title);
    return [out];
  });
  return { kind, title, sections };
}

/** A project's starter pages in an industry: the industry's pages added (websites only), its dropped kinds removed. */
export function blueprint(projectId?: string, industryId?: string) {
  const p = project(projectId);
  const ind = industry(industryId);
  const steps: Step[] = [...p.pages];
  if (!p.funnel) for (const a of ind.add ?? []) steps.push({ ...a, parent: Math.max(0, steps.findIndex((x) => x.kind === a.under)) });
  // The first page stays; a page under a dropped one moves up to the home.
  const keep = steps.map((x, i) => i === 0 || !ind.drop?.includes(x.kind));
  const at = keep.map((_, i) => keep.slice(0, i).filter(Boolean).length);
  return steps.flatMap((x, i) => (keep[i] ? [{ ...libraryPage(x.kind, industryId, x), parent: x.parent === null ? null : keep[x.parent] ? at[x.parent] : 0 }] : []));
}

/**
 * A whole site from the library, laid on the map: the first page is the card `at` (it keeps its title), every other page
 * a card of its own. A funnel's pages come in the order people meet them, so they are joined with arrows from the first
 * second; a website's pages hang in its tree only. Standard pages and the home's address carry over.
 */
export function buildSite(nodes: AppNode[], edges: AppEdge[], at: string, projectId: string, industryId: string) {
  const pages = blueprint(projectId, industryId).map((p) => ({ title: p.title, kind: p.kind, parent: p.parent ?? undefined, sections: p.sections }));
  return planSite(nodes, edges, at, pages, { chain: project(projectId).funnel, site: { project: projectId, industry: industryId } });
}

/** The kinds an industry leaves out of its pickers, as from its blueprints (a law firm shows no case studies). */
export const leftOut = (industryId?: string): readonly PageKindId[] => industry(industryId).drop ?? [];

/** What usually follows a page of this kind; the first is the main suggestion. */
const FOLLOW: Partial<Record<PageKindId, PageKindId[]>> = {
  home: ['about', 'services', 'pricing', 'case-studies', 'blog', 'contact'],
  services: ['service-detail', 'pricing', 'contact'], 'service-detail': ['pricing', 'case-study', 'contact'],
  'case-studies': ['case-study', 'contact'], 'case-study': ['contact', 'services'], blog: ['blog-post'], 'blog-post': ['contact', 'opt-in'],
  landing: ['thank-you', 'booking', 'order'], 'opt-in': ['thank-you', 'confirmation', 'webinar-replay', 'sales'],
  quiz: ['results', 'thank-you'], results: ['sales', 'booking', 'opt-in', 'thank-you'],
  vsl: ['order', 'upsell', 'thank-you', 'downsell'], sales: ['order', 'upsell', 'thank-you', 'confirmation', 'downsell'],
  order: ['upsell', 'downsell', 'thank-you'], upsell: ['downsell', 'thank-you'], downsell: ['thank-you'],
  'thank-you': ['upsell', 'sales', 'blog-post'], confirmation: ['webinar-replay', 'thank-you', 'upsell'],
  'webinar-registration': ['confirmation', 'webinar-replay', 'thank-you'], 'webinar-replay': ['order', 'thank-you'],
  booking: ['confirmation', 'thank-you'],
};
export function nextKinds(kind: string | undefined, projectId?: string): PageKindId[] {
  if (isKind(kind) && FOLLOW[kind]) return FOLLOW[kind];
  const funnel = PROJECT_IDS.includes(projectId as ProjectId) ? project(projectId).funnel : isKind(kind) && (FUNNEL_KINDS as readonly string[]).includes(kind);
  return funnel ? ['sales', 'opt-in', 'thank-you', 'upsell', 'booking'] : ['service-detail', 'pricing', 'case-study', 'blog-post', 'contact'];
}

/** The site's project and industry, in words, for Claude. Empty when the site was not started from the library. */
export function libraryBrief(site?: Site): string {
  if (!site?.project && !site?.industry) return '';
  const ind = site.industry ? industry(site.industry) : undefined;
  return [site.project ? `Project type: ${project(site.project).label}.` : '', ind && site.industry !== 'general' ? `Industry: ${ind.label}.` : '', ind?.note ?? '', ind?.brief ?? '']
    .filter(Boolean).join(' ');
}

// ---------- How to write each section ----------
export const SECTION_ADVICE: Record<SectionType, { copy: string[]; visual: string[] }> = {
  hero: {
    copy: ['Say what you do and who it is for in one headline of about ten words.', 'The line under it answers how, or for whom, without repeating the headline.', 'The button names what people get ("Get my plan"), not the click ("Submit").'],
    visual: ['Show the real product, place or person at once: a photo, a screenshot or a short loop.', 'One button colour; any second action is a plain text link.', 'Pick the single strongest image instead of a slider.'],
  },
  features: {
    copy: ['One benefit per item, starting with a verb.', 'Pair each benefit with the need it answers.', 'Six items at most; move the rest to their own section.'],
    visual: ['One icon style throughout, all line or all filled.', 'Three columns on a wide screen, one on a phone, cards of equal height.'],
  },
  testimonials: {
    copy: ['Open each quote with what changed for the person, not with praise.', 'Give the real name, role and company, with their permission.', 'Use only real words from real people: never write them yourself.'],
    visual: ['Real photos of the people, never illustrations or generated faces.', 'Make one strong quote larger than the rest.'],
  },
  cta: {
    copy: ['Restate in one line what the visitor came for.', 'The button says what happens after the click ("Book my call").', 'Add a line that lowers the risk, only if it is true and the rules of your field allow it: "No card needed", "Cancel anytime".'],
    visual: ['Centre it on a band that contrasts with the page, with room around it.', 'One button only.'],
  },
  pricing: {
    copy: ['Name each plan after who it is for, not after a tier.', 'Lead each plan with what it covers, then the list.', 'Say clearly what is billed, how often, and what is included.'],
    visual: ['Three plans read best; mark the recommended one with more than colour.', 'Put the main button in the recommended plan.'],
  },
  faq: {
    copy: ['Write questions the way visitors ask them ("Can I cancel?").', 'Start with doubts and objections, end with practical details.', 'Keep answers to three sentences and link out for more.'],
    visual: ['An accordion that opens one answer at a time.', 'End with a way to ask anything not covered.'],
  },
  form: {
    copy: ['The headline says what people get by filling it in, not "Sign up".', 'Ask only for what you need now: every extra field is one more reason to stop.', 'The button names what they receive ("Send me the checklist").'],
    visual: ['One column, labels above the fields.', 'Show errors next to the field as people type.', 'Put a privacy line next to the button.'],
  },
  video: {
    copy: ['Script the first seconds: the hook, then the promise.', 'Add a one-line summary above the player for people who skim.', 'Below the video, a button that matches what the video asks for.'],
    visual: ['A custom thumbnail with a face or the product, never a black frame.', 'Show the length; never autoplay with sound.'],
  },
  steps: {
    copy: ['Three to five steps, each starting with a verb.', 'One sentence per step.', 'Make the last step the outcome, not another task.'],
    visual: ['Number the steps clearly.', 'Join them with a thin line so the order is obvious.'],
  },
  stats: {
    copy: ['One number per card, with a short label.', 'Only numbers you can prove, with their source and date.', 'Say the unit: percent, hours, customers.'],
    visual: ['The number much larger than its label.', 'Three or four cards in one row.'],
  },
  comparison: {
    copy: ['Compare with the way people do it today; name other options only where the rules of your field allow it.', 'Group rows by theme and keep them few.', 'Use yes and no marks rather than scores.'],
    visual: ['Highlight your column with a soft background.', 'On a phone, turn the table into stacked cards.'],
  },
  'before-after': {
    copy: ['Same structure on both sides: as many points, in the same order.', 'Anchor it in time ("Before", "After"), not in opinion.', 'Describe only changes that really happened.'],
    visual: ['Side by side, or a slider.', 'Same crop, light and angle on both images; label both sides.'],
  },
  'logo-ticker': {
    copy: ['A short line that frames the logos ("Teams that use it").', 'Only logos you have permission to show.', 'Leave it out if your audience would not recognise the names.'],
    visual: ['All logos in one tone so none stands out.', 'A slow scroll, or a still row.'],
  },
  gallery: {
    copy: ['Caption each image with context, not just a name.', 'A one-line intro that says why these images are here.'],
    visual: ['A grid with the same proportions in each row.', 'A larger view on click, with keyboard navigation.'],
  },
  team: {
    copy: ['Name, role and one human sentence for each person.', 'Start with the people the visitor will actually meet.'],
    visual: ['Same crop and light on every photo.', 'Three or four across on a wide screen, one on a phone.'],
  },
  'blog-list': {
    copy: ['Lead with the newest or most useful article.', 'Each summary says what the reader gains, with reading time and topic.'],
    visual: ['One featured article wide, the rest in a grid.', 'Original images rather than stock.'],
  },
  contact: {
    copy: ['Say when you reply, and keep that promise.', 'Two ways at most: a form, and an email or a booking link.', 'Say what happens after the message is sent.'],
    visual: ['The form on one side; address, hours and map on the other.', 'Show the confirmation in place, without leaving the page.'],
  },
  countdown: {
    copy: ['Count down only to a real deadline, and never restart the timer.', 'Say in one line what ends at zero.', 'Write what the page says once the deadline has passed.'],
    visual: ['Days, hours, minutes, in figures of fixed width so they do not jump.', 'On a long page, a slim bar that stays in view.'],
  },
  banner: {
    copy: ['One sentence and one link.', 'Lead with the date or the news, not the brand.'],
    visual: ['A full-width strip at the very top that can be closed.', 'Strong contrast with the page.'],
  },
  footer: {
    copy: ['Group links by purpose: offer, company, resources, legal.', 'Contact details, the legal pages, and one line on what you do.'],
    visual: ['A darker band that marks the end of the page.', 'Four or five columns at most, folding on a phone.'],
  },
  custom: {
    copy: ['Lead with the one idea the visitor must remember.', 'Speak to one audience about one outcome; cut words that add nothing.', 'End with one clear next step.'],
    visual: ['One focal element that supports the headline.', 'Plenty of space around it.'],
  },
};
