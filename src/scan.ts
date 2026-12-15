/*
 * Start from a website: what a site's own pages PROVE about the marketing channels in play. Pure: no fetching here
 * (server/scan.ts does that). Nothing is guessed: a finding exists only when the page holds its proof, and its proof is
 * the exact text found. What a website cannot show becomes a question or a stated limit.
 */
import { compact, type Kind } from './model.ts';

/**
 * One channel or fact the site proves. id: the rule's (one finding per channel). kind and platform: the app's own
 * (model.ts, platforms.ts). proof: the text found, saying where in the page it sits. where: the URL the proof is on (a
 * page, or the Tag Manager container read for it). pages: every URL it was seen on, `where` first.
 * kind 'data' is a fact for the list (analytics, a Tag Manager container), not a channel card.
 */
export type Finding = { id: string; kind: Kind; platform?: string; label: string; proof: string; where: string; pages: string[] };
/** pages[].summary: what a page read says (summaryOf), for the strategy Claude drafts. Only pages that were read have one. */
export type Scan = { site: string; findings: Finding[]; pages: { url: string; title: string; summary?: string }[]; questions: string[]; limits: string[] };

/**
 * How a rule is proved, each regex on one part of the page:
 * link: the address of a link (a href, a form's action), absolute. tag: a script, iframe or image address, or the code of
 * an inline script (and the whole text of a script file, such as a Tag Manager container). form: the HTML of one <form>.
 * each: one finding per value of the regex's first group (a container id), not one per rule.
 */
type Rule = { id: string; kind: Kind; platform?: string; label: string; link?: RegExp; tag?: RegExp; form?: RegExp; each?: true };

// "/" may be written "\/" inside a script's strings (Tag Manager containers do).
const S = String.raw`\\?\/`;
const re = (src: string, flags = 'i') => new RegExp(src, flags);
// A profile link: the host, then a first path part that is not one of the given ones (share intents, posts, help pages).
const profile = (host: string, not: string, path = String.raw`[\w.%-]+`) =>
  re(String.raw`^https?://(?:[\w-]+\.)*${host}/(?!(?:${not})(?:[/?#.]|$))${path}`);

export const RULES: Rule[] = [
  // Social profiles linked from the page. Share buttons (sharer.php, intent/tweet...) are no profile.
  { id: 'instagram', kind: 'social', platform: 'instagram', label: 'Instagram profile', link: profile(String.raw`instagram\.com`, 'p|reel|reels|explore|accounts|share|stories|tv') },
  { id: 'facebook', kind: 'social', platform: 'facebook', label: 'Facebook page', link: profile(String.raw`(?:facebook|fb)\.com`, 'sharer|share|dialog|plugins|tr|login|privacy|policies|help|watch|events|groups|hashtag|business') },
  { id: 'linkedin', kind: 'social', platform: 'linkedin', label: 'LinkedIn page', link: re(String.raw`^https?://(?:[\w-]+\.)*linkedin\.com/(?:company|in|school|showcase)/[\w.%-]+`) },
  { id: 'youtube', kind: 'social', platform: 'youtube', label: 'YouTube channel', link: re(String.raw`^https?://(?:[\w-]+\.)*youtube\.com/(?:@[\w.%-]+|channel/[\w-]+|c/[\w.%-]+|user/[\w.%-]+)`) },
  { id: 'tiktok', kind: 'social', platform: 'tiktok', label: 'TikTok profile', link: re(String.raw`^https?://(?:[\w-]+\.)*tiktok\.com/@[\w.]+`) },
  { id: 'x', kind: 'social', platform: 'x', label: 'X profile', link: re(String.raw`^https?://(?:www\.|mobile\.)?(?:twitter|x)\.com/(?!(?:intent|share|home|hashtag|search|i|privacy|tos|login|signup)(?:[/?#]|$))\w{1,15}(?:[/?#]|$)`) },
  { id: 'pinterest', kind: 'social', platform: 'pinterest', label: 'Pinterest profile', link: profile(String.raw`pinterest\.[a-z.]+`, 'pin|search|ideas|today', String.raw`[\w-]+`) },

  // Ad and tracking tags: the tag on the page proves the ad account is wired to the site, not that ads are running.
  { id: 'meta-pixel', kind: 'ad', platform: 'meta', label: 'Meta pixel (Facebook and Instagram ads)', tag: re(String.raw`fbq\(\s*['"]init['"]\s*,\s*['"]?\d+|connect\.facebook\.net${S}\w+${S}fbevents\.js|facebook\.com${S}tr\?id=\d+|pixel_id\W+\d+\W+pixel_type\W+facebook_pixel`) },
  { id: 'google-ads', kind: 'ad', platform: 'googleads', label: 'Google Ads tag', tag: re(String.raw`\bAW-\d{6,}|googleadservices\.com${S}pagead${S}conversion|"function":"__(?:awct|sp)"`) },
  { id: 'linkedin-insight', kind: 'ad', platform: 'linkedin', label: 'LinkedIn Insight tag (LinkedIn ads)', tag: re(String.raw`_linkedin_partner_id\s*=\s*['"]?\d+|snap\.licdn\.com${S}li\.lms-analytics|px\.ads\.linkedin\.com|"function":"__bzi"`) },
  { id: 'tiktok-pixel', kind: 'ad', platform: 'tiktok', label: 'TikTok pixel (TikTok ads)', tag: re(String.raw`analytics\.tiktok\.com${S}i18n${S}pixel|ttq\.load\(\s*['"][A-Z0-9]+`) },
  { id: 'ga4', kind: 'data', platform: 'googleanalytics', label: 'Google Analytics 4', tag: re(String.raw`gtag${S}js\?id=G-[A-Z0-9]+|gtag\(\s*['"]config['"]\s*,\s*['"]G-[A-Z0-9]+|"vtp_(?:measurementId(?:Override)?|tagId)":"G-[A-Z0-9]+|google_tag_ids\W+G-[A-Z0-9]+`) },
  { id: 'gtm', kind: 'data', label: 'Google Tag Manager container', each: true, tag: re(String.raw`googletagmanager\.com${S}(?:gtm\.js|ns\.html)\?id=(GTM-[A-Z0-9]{4,10})|['"](GTM-[A-Z0-9]{4,10})['"]`) },

  // Email capture.
  // An email field, in a form that is no cart, checkout, login or search (a gift card's recipient is no signup).
  { id: 'email-form', kind: 'form', label: 'Form that asks for an email', form: /(?<=^(?!<form\b[^>]*\saction\s*=\s*["']?[^"'\s>]*(?:cart|checkout|login|account|search))[\s\S]*)<input\b[^>]*\b(?:type\s*=\s*["']?email\b|name\s*=\s*["']?e-?mail(?:address)?["'\s>])[^>]*>/i },
  { id: 'mailchimp', kind: 'email', platform: 'mailchimp', label: 'Mailchimp (email list)', link: /^https?:\/\/[\w.-]*list-manage\.com\//i, tag: re(String.raw`[\w.-]*list-manage\.com${S}|chimpstatic\.com${S}mcjs-connected`) },
  { id: 'klaviyo', kind: 'email', label: 'Klaviyo (email list)', tag: re(String.raw`static\.klaviyo\.com${S}onsite|klaviyo\.com${S}media${S}js${S}onsite`) },
  { id: 'brevo', kind: 'email', platform: 'brevo', label: 'Brevo (email list)', link: /^https?:\/\/[\w.-]*(?:sibforms\.com|sendinblue\.com)\//i, tag: re(String.raw`[\w.-]*sibforms\.com${S}|sibautomation\.com|sendinblue\.com${S}`) },
  { id: 'kit', kind: 'email', label: 'Kit (email list)', link: /^https?:\/\/(?:[\w-]+\.ck\.page|app\.(?:kit|convertkit)\.com\/forms)\//i, tag: re(String.raw`[\w-]+\.ck\.page|convertkit\.com${S}|app\.kit\.com${S}forms|[\w-]+\.kit\.com${S}[a-f0-9]{8,}${S}index\.js`) },
  { id: 'hubspot-form', kind: 'form', platform: 'hubspot', label: 'HubSpot form', link: /^https?:\/\/share(?:-eu1)?\.hsforms\.com\//i, tag: re(String.raw`js(?:-eu1)?\.hsforms\.net|hbspt\.forms\.create`) },

  // Booking.
  { id: 'calendly', kind: 'booking', platform: 'calendly', label: 'Calendly booking', link: /^https?:\/\/(?:www\.)?calendly\.com\/[\w.-]+/i, tag: re(String.raw`assets\.calendly\.com${S}assets${S}external${S}widget|calendly\.com${S}[\w-]+${S}[\w-]+`) },
  { id: 'caldotcom', kind: 'booking', platform: 'caldotcom', label: 'Cal.com booking', link: /^https?:\/\/(?:app\.)?cal\.com\/[\w.-]+/i, tag: re(String.raw`app\.cal\.com${S}embed|Cal\(\s*["']init["']`) },
  { id: 'acuity', kind: 'booking', label: 'Acuity Scheduling booking', link: /^https?:\/\/(?:[\w-]+\.as\.me\/|app\.acuityscheduling\.com\/schedule)/i, tag: re(String.raw`acuityscheduling\.com${S}(?:schedule|embed)|[\w-]+\.as\.me${S}`) },
  { id: 'hubspot-meetings', kind: 'booking', platform: 'hubspot', label: 'HubSpot meetings booking', link: /^https?:\/\/meetings(?:-eu1)?\.hubspot\.com\/[\w.-]+/i, tag: re(String.raw`meetings(?:-eu1)?\.hubspot\.com${S}[\w.-]+|MeetingsEmbedCode`) },
  { id: 'google-booking', kind: 'booking', platform: 'google', label: 'Google Calendar appointment booking', link: /^https?:\/\/(?:calendar\.app\.google\/\w+|calendar\.google\.com\/calendar\/(?:u\/\d+\/)?appointments\/)/i, tag: re(String.raw`calendar\.google\.com${S}calendar${S}scheduling-button-script|calendar\.google\.com${S}calendar${S}(?:u${S}\d+${S})?appointments${S}`) },

  // Chat.
  { id: 'whatsapp', kind: 'message', platform: 'whatsapp', label: 'WhatsApp chat', link: /^(?:https?:\/\/(?:wa\.me\/\+?\d{6,}|(?:api|web)\.whatsapp\.com\/send\/?\?(?:[^#]*&)?phone=\+?\d{6,})|whatsapp:\/\/send\?(?:[^#]*&)?phone=\+?\d{6,})/i },
  { id: 'intercom', kind: 'message', label: 'Intercom chat', tag: re(String.raw`widget\.intercom\.io|js\.intercomcdn\.com|intercomSettings\s*=`) },
  { id: 'crisp', kind: 'message', label: 'Crisp chat', tag: re(String.raw`client\.crisp\.chat|CRISP_WEBSITE_ID\s*=`) },
  { id: 'tawk', kind: 'message', label: 'Tawk.to chat', tag: re(String.raw`embed\.tawk\.to${S}`) },
  { id: 'drift', kind: 'message', label: 'Drift chat', tag: re(String.raw`js\.driftt\.com|drift\.load\(`) },

  // Shop and payment.
  { id: 'shopify', kind: 'payment', platform: 'shopify', label: 'Shopify shop', tag: re(String.raw`cdn\.shopify\.com${S}|Shopify\.shop\s*=|[\w-]+\.myshopify\.com`) },
  { id: 'woocommerce', kind: 'payment', label: 'WooCommerce shop', tag: re(String.raw`${S}plugins${S}woocommerce${S}|wc_add_to_cart_params`) },
  { id: 'stripe', kind: 'payment', platform: 'stripe', label: 'Stripe checkout', link: /^https?:\/\/(?:buy|checkout)\.stripe\.com\/[\w-]+/i, tag: re(String.raw`js\.stripe\.com${S}v\d|(?:buy|checkout)\.stripe\.com${S}[\w-]+`) },
];

// HTML entities in one pass ("&amp;lt;" reads "&lt;"): numbers, and the names page titles use. An unknown name stays as written.
const NAMED: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', copy: '©', reg: '®', trade: '™' };
const decode = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (m, d, h, n) => {
  const code = d ? Number(d) : h ? parseInt(h, 16) : -1;
  return code >= 0 ? (code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m) : NAMED[n.toLowerCase()] ?? m;
});
// Escapes inside script strings (\" and \/) are dropped, so a proof reads as written: pixel_id":"708...
const short = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\s+/g, ' ').replace(/\\+(?=["'/])/g, '');
const abs = (href: string, base: string) => { try { return new URL(decode(href.trim()), base).href; } catch { return ''; } };
const attr = (tag: string, name: string) => decode(tag.match(re(String.raw`\s${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`))?.slice(1).find((x) => x !== undefined) ?? '');

/** The parts of a page the rules read. */
function partsOf(html: string, pageUrl: string) {
  const links = [...html.matchAll(/<(?:a|area)\b[^>]*>/gi)].map((m) => attr(m[0], 'href'))
    .concat([...html.matchAll(/<form\b[^>]*>/gi)].map((m) => attr(m[0], 'action')))
    .filter(Boolean).map((h) => (/^(?:whatsapp|mailto|tel):/i.test(h) ? h : abs(h, pageUrl))).filter(Boolean);
  const tags = [...html.matchAll(/<(script|iframe|img)\b[^>]*>/gi)]
    .map((m) => [m[1].toLowerCase(), attr(m[0], 'src') || attr(m[0], 'data-src')] as const).filter(([, src]) => src)
    .map(([el, src]) => ({ text: abs(src, pageUrl) || src, say: `${el} src` }))
    .concat([...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/\ssrc\s*=/i.test(m[1]) && m[2].trim())
      .map((m) => ({ text: m[2], say: 'inline script' })));
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  return { links, tags, forms };
}

/** Each rule's first proof among some texts: the finding, or none. A rule with `each` gives one per value of its group. */
function prove(rule: Rule, where: string, out: Finding[], texts: { text: string; say: string }[], rx: RegExp | undefined) {
  if (!rx) return;
  for (const { text, say } of texts) {
    for (const m of rule.each ? text.matchAll(new RegExp(rx.source, `${rx.flags}g`)) : [text.match(rx)].filter((x) => x !== null)) {
      const id = rule.each ? `${rule.id}-${m.slice(1).find(Boolean) ?? m[0]}` : rule.id;
      if (out.some((f) => f.id === id)) continue;
      const label = rule.each ? `${rule.label} ${m.slice(1).find(Boolean) ?? ''}`.trim() : rule.label;
      out.push(compact({ id, kind: rule.kind, platform: rule.platform, label, proof: `${say}: ${short(say === 'form' ? `${text.match(/<form\b[^>]*>/i)![0]} … ${m[0]}` : say === 'link' ? text : m[0])}`, where, pages: [where] }));
      if (!rule.each) return;
    }
  }
}

/** What one page proves, each finding once, in the order of the rules. */
export function detect(html: string, pageUrl: string): Finding[] {
  const { links, tags, forms } = partsOf(html, pageUrl);
  const out: Finding[] = [];
  for (const rule of RULES) {
    prove(rule, pageUrl, out, links.map((text) => ({ text, say: 'link' })), rule.link);
    prove(rule, pageUrl, out, tags, rule.tag);
    prove(rule, pageUrl, out, forms.map((text) => ({ text, say: 'form' })), rule.form);
  }
  return out;
}

/** What a script file proves (a Tag Manager container): the tag rules, on its whole text. */
export function detectScript(js: string, url: string): Finding[] {
  const out: Finding[] = [];
  for (const rule of RULES) prove(rule, url, out, [{ text: js, say: 'script file' }], rule.tag);
  return out;
}

/** Findings from many pages as one list: one per id, the first proof kept, every page it was seen on listed. */
export function mergeFindings(lists: Finding[][]): Finding[] {
  const by = new Map<string, Finding>();
  for (const f of lists.flat()) {
    const have = by.get(f.id);
    if (!have) by.set(f.id, { ...f, pages: [...f.pages] });
    else for (const p of f.pages) if (!have.pages.includes(p)) have.pages.push(p);
  }
  return [...by.values()];
}

const host = (u: URL) => u.hostname.replace(/^www\./, '');
/** One way to write a page's address: no hash, no trailing slash but the root's. */
export const pageKey = (u: string) => { const x = new URL(u); x.hash = ''; x.pathname = x.pathname.replace(/(.)\/$/, '$1'); return x.href; };
const FILE = /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|docx?|xlsx?|pptx?|css|js|xml|ico)(?:[?#]|$)/i;
const textOf = (html: string) => decode(html.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The site's own pages a page links to, with the link's words (else the image's alt), each page once. */
export function pagesOf(html: string, siteUrl: string): { url: string; title: string }[] {
  const site = new URL(siteUrl);
  const seen = new Map<string, string>();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(`<a ${m[1]}>`, 'href');
    const url = href && !/^(?:#|mailto:|tel:|javascript:)/i.test(href) ? abs(href, siteUrl) : '';
    if (!url || FILE.test(url)) continue;
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || host(u) !== host(site)) continue;
    const key = pageKey(url);
    const title = textOf(m[2]) || attr(m[2], 'alt') || attr(`<a ${m[1]}>`, 'aria-label');
    if (!seen.get(key)) seen.set(key, short(title, 80));
  }
  return [...seen].map(([url, title]) => ({ url, title }));
}

/** The addresses a sitemap lists: pages, or the sitemaps a sitemap index points to. */
export const sitemapPages = (xml: string) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decode(m[1]));
/** A page's own title. */
export const titleOf = (html: string) => short(textOf(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''), 120);

/**
 * What a page says, in at most 400 characters: its meta description, its first h1, its first h2s and the words of its
 * main buttons (a <button>, or a link styled or marked as one). Empty when the page holds none of them.
 */
export function summaryOf(html: string): string {
  const meta = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]).find((t) => /^(?:og:)?description$/i.test(attr(t, 'name') || attr(t, 'property')));
  const heads = (n: number) => [...html.matchAll(re(`<h${n}\\b[^>]*>([\\s\\S]*?)</h${n}>`, 'gi'))].map((m) => short(textOf(m[1]), n === 1 ? 100 : 60)).filter(Boolean);
  const buttons = [...new Set([...html.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi)]
    .filter((m) => m[1].toLowerCase() === 'button' || /\b(?:btn|button|cta)\b/i.test(attr(`<a ${m[2]}>`, 'class')) || /role\s*=\s*["']?button/i.test(m[2]))
    .map((m) => textOf(m[3])).filter((t) => t && t.length <= 40))].slice(0, 4);
  const parts = [
    meta && attr(meta, 'content').trim() ? `Description: ${short(attr(meta, 'content').trim(), 160)}` : '',
    heads(1)[0] ? `Headline: ${heads(1)[0]}` : '',
    heads(2).length ? `Sections: ${heads(2).slice(0, 3).join('; ')}` : '',
    buttons.length ? `Buttons: ${buttons.join(', ')}` : '',
  ].filter(Boolean).join('. ').replace(/([.!?…])\. /g, '$1 ');
  return parts.length > 400 ? `${parts.slice(0, 399).trimEnd()}…` : parts;
}

/** What the scan could not read on this page: said, never filled in. */
export function limitsOf(html: string, pageUrl: string): string[] {
  const code = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].reduce((n, m) => n + m[1].length, 0);
  const external = (html.match(/<script\b[^>]*\ssrc\s*=/gi) ?? []).length;
  return textOf(html).length < 300 && (code > 20_000 || external > 0)
    ? [`${pageUrl}: the page is built in the browser, so little was readable. Links, forms and tags that it adds after loading are not seen.`]
    : [];
}

const names = (fs: Finding[]) => [...new Set(fs.map((f) => f.label.replace(/\s*\(.*\)$/, '')))].join(', ');
/** The questions a website cannot answer, from what it showed and what it did not. */
export function questions(findings: Finding[]): string[] {
  const of = (...k: Kind[]) => findings.filter((f) => k.includes(f.kind));
  const q: string[] = [];
  const ads = of('ad');
  q.push(ads.length
    ? `The site carries ${names(ads)}. Are these ads running now, what do they cost, and where do they send people?`
    : 'No ad tag was found on the pages read. Does the business run ads anyway (ads can run without a tag on the site)?');
  if (of('form', 'email').length) q.push('What happens after someone signs up: is there an email sequence, and what does it say?');
  else q.push('No email signup was found. Are emails collected anywhere else: a checkout, a lead magnet, in person?');
  if (of('social').length) q.push(`Which of these profiles are active (${names(of('social'))}), how often do they post, and do they bring customers?`);
  if (of('booking').length) q.push('What happens around a booked call: a form before it, reminders, a follow-up after it?');
  if (of('message').length) q.push('Who answers the chat or WhatsApp, how fast, and what do they send people to?');
  if (of('payment').length) q.push('What do people buy here, and what do they get after paying: an email, a follow-up, an offer for the next purchase?');
  if (!findings.some((f) => f.platform === 'googleanalytics')) q.push('No Google Analytics tag was found. How are visits and sales measured?');
  q.push('Where do most customers come from today: referrals, search, social, ads, partners?');
  return q;
}
