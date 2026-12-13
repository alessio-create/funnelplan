// Picks the default numbers of the simulation from docs/benchmarks/research.json and writes them, with their
// sources, into the generated block of src/benchmarks.ts. This script is how a number in the app is re-checked:
//   node scripts/pick-benchmarks.mjs           rewrite the block
//   node scripts/pick-benchmarks.mjs --check   exit 1 if the committed block no longer matches the research file
//   node scripts/pick-benchmarks.mjs --table   print what was picked, one line per number
// Rules: only rows the research marks verified; a number is copied, never computed; where the source has no
// figure for a niche, there is no row for it (the app falls back to "all industries" and says so).
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const research = JSON.parse(readFileSync(new URL('docs/benchmarks/research.json', root), 'utf8'));
// The one gate every row passes: verified, with a number.
const verified = research.filter((e) => e.verified === true && typeof e.value === 'number' && Number.isFinite(e.value));

// Our niches, and the source categories that stand for each, best fit first. The first one found is the
// default for that niche; the others are offered as alternatives. A category not listed here is not used.
const NICHE = {
  legal: [/^legal services$/],
  saas: [/^B2B SaaS/],
  services: [/^business services \(B2B\)$/, /^professional services/, /^consulting$/],
  education: [/^coaching$/, /^education/],
  ecommerce: [/^e-commerce$/, /^shopping, collectibles/, /^retail$/, /^apparel/],
  local: [/^home (&|and) /, /^personal services/],
  health: [/^health$/, /^health & fitness$/, /^physicians/, /^health \(/, /^dentists$/],
  finance: [/^finance/, /^insurance$/],
  realestate: [/^real estate$/],
};
const nicheOf = (label) => {
  if (label === 'all') return { niche: 'all', rank: 0 };
  for (const [niche, list] of Object.entries(NICHE)) {
    const rank = list.findIndex((re) => re.test(label));
    if (rank >= 0) return { niche, rank };
  }
  return null;
};

const from = (re) => (e) => re.test(e.source_name);
const BRACKETS = ['1-5K', '5-10K', '10-50K', '50-100K', '100K-1M'];
const bracketOf = (e) => BRACKETS.indexOf((/followers bracket: ([\dKM-]+)\./i.exec(e.note) ?? [])[1]);
const accounts = (e) => (/(?:Under 15|Only \d+) accounts/.test(e.note) ? `${/(\d+) accounts\./.exec(e.note)[1]} accounts` : undefined);
const TIKTOK_FLAG = 'e-commerce data, no sample size';

// One entry per series of numbers. `rows` picks its research rows; `alt` names the regions offered as
// alternatives (with a caution to show, if any); `anyNiche` marks a series whose only figure serves every niche.
const SERIES = [
  { metric: 'cpm', platform: 'meta', what: 'Cost per 1,000 impressions of Meta ads, median across campaigns',
    rows: (e) => e.channel === 'meta' && e.metric === 'cpm' && from(/^Superads/)(e), main: 'global', alt: { Italy: 'currency not stated by the source' } },
  { metric: 'cpm', platform: 'linkedin', what: 'Cost per 1,000 impressions of LinkedIn ads, median account',
    rows: (e) => e.channel === 'linkedin' && e.metric === 'cpm' && from(/^ZenABM/)(e) && !/Format:/.test(e.note), main: 'global', alt: { EU: undefined, Italy: '5 accounts' }, flag: accounts },
  { metric: 'cpm', platform: 'tiktok', what: 'Cost per 1,000 impressions of TikTok ads',
    rows: (e) => e.channel === 'tiktok' && e.metric === 'cpm' && from(/^Lebesgue/)(e), anyNiche: true, flag: () => TIKTOK_FLAG },
  { metric: 'cpc', platform: 'googleads', what: 'Cost per click of search ads (Google Ads and Microsoft Ads)',
    rows: (e) => e.channel === 'google_search' && e.metric === 'cpc' && from(/^LocaliQ/)(e) },
  { metric: 'rate', kind: 'ad', platform: 'meta', what: 'Click-through rate of Facebook ads, traffic campaigns',
    rows: (e) => e.channel === 'meta' && e.metric === 'ctr' && from(/^LocaliQ/)(e) && /traffic campaigns/.test(e.period) },
  { metric: 'rate', kind: 'ad', platform: 'linkedin', what: 'Landing-page click-through rate of LinkedIn ads: clicks that reach the site',
    rows: (e) => e.channel === 'linkedin' && e.metric === 'ctr' && from(/^ZenABM/)(e) },
  { metric: 'rate', kind: 'ad', platform: 'tiktok', what: 'Click-through rate of TikTok ads',
    rows: (e) => e.channel === 'tiktok' && e.metric === 'ctr' && from(/^Lebesgue/)(e), anyNiche: true, flag: () => TIKTOK_FLAG },
  { metric: 'rate', kind: 'ad', platform: 'googleads', what: 'Click-through rate of search ads (Google Ads and Microsoft Ads)',
    rows: (e) => e.channel === 'google_search' && e.metric === 'ctr' && from(/^LocaliQ/)(e) },
  { metric: 'views', platform: 'instagram', what: 'Average views per Reel', brackets: true,
    rows: (e) => e.channel === 'instagram_reels' && e.metric === 'views_per_post' },
  { metric: 'views', platform: 'tiktok', what: 'Average views per video', brackets: true,
    rows: (e) => e.channel === 'tiktok' && e.metric === 'views_per_post' && from(/Video Statistics/)(e) },
  { metric: 'views', platform: 'facebook', what: 'Average views per Reel', brackets: true,
    rows: (e) => e.channel === 'facebook_reels' && e.metric === 'views_per_post' },
  // LinkedIn has seven format series; the one picked is text posts (the plainest post, and the only series that
  // rises with every follower bracket).
  { metric: 'views', platform: 'linkedin', what: 'Average impressions per text post, company pages', brackets: true,
    rows: (e) => e.channel === 'linkedin' && e.metric === 'impressions_per_post' && /Format: text;/.test(e.note) },
  { metric: 'rate', kind: 'page', what: 'Median conversion rate of landing pages',
    rows: (e) => e.channel === 'landing_page' && e.metric === 'conversion_rate' && from(/^Unbounce Conversion Benchmark Report/)(e) },
  { metric: 'rate', kind: 'email', what: 'Median click rate of email campaigns',
    rows: (e) => e.channel === 'email' && e.metric === 'click_rate' && from(/^MailerLite/)(e), main: 'global', alt: { Europe: undefined } },
  { metric: 'open', what: 'Median open rate of email campaigns',
    rows: (e) => e.channel === 'email' && e.metric === 'open_rate' && from(/^MailerLite/)(e), main: 'global', alt: { Europe: undefined }, flag: () => 'inflated by Apple Mail privacy' },
];

const SHORT = [/^Superads/, /^LocaliQ/, /^ZenABM/, /^Lebesgue/, /^Socialinsider/, /^Unbounce/, /^MailerLite/];
const sources = [];
const sourceOf = (e) => {
  let i = sources.findIndex((s) => s.url === e.source_url);
  if (i < 0) {
    const brand = SHORT.find((re) => re.test(e.source_name)).source.slice(1);
    const year = (/(20\d\d)$/.exec(e.source_name) ?? /(20\d\d)/.exec(e.published))[1];
    i = sources.push({ name: e.source_name, short: `${brand} ${year}`, url: e.source_url, published: e.published }) - 1;
  }
  return i;
};
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

const rows = [];
for (const s of SERIES) {
  const mine = verified.filter(s.rows);
  if (!mine.length) throw new Error(`No verified row for ${s.metric} ${s.platform ?? s.kind}`);
  const row = (e, extra) => clean({
    metric: s.metric, platform: s.platform, kind: s.kind, niche: 'all', value: e.value, what: s.what, region: e.region, period: e.period,
    note: e.note.replace(/\s*(Format: [a-z ]+; )?followers bracket: [\dKM-]+\./i, '').trim(), flag: s.flag?.(e), src: sourceOf(e), ...extra,
  });
  for (const b of s.brackets ? BRACKETS.keys() : [undefined]) {
    const set = mine.filter((e) => b === undefined || bracketOf(e) === b);
    if (s.brackets && set.length !== 1) throw new Error(`${s.platform} views: ${set.length} rows for bracket ${BRACKETS[b]}`);
    const extra = b === undefined ? {} : { bracket: b };
    if (s.anyNiche) { rows.push(row(set[0], { ...extra, category: cap(set[0].niche) })); continue; }
    const main = set.filter((e) => !s.main || e.region === s.main);
    // By niche: the best-fitting category is the default, the others are alternatives.
    const byNiche = new Map();
    for (const e of main) {
      const n = nicheOf(e.niche);
      if (n) (byNiche.get(n.niche) ?? byNiche.set(n.niche, []).get(n.niche)).push({ e, rank: n.rank });
    }
    for (const [niche, list] of byNiche) {
      list.sort((a, b2) => a.rank - b2.rank);
      if (niche === 'all' && list.length !== 1) throw new Error(`${s.metric} ${s.platform ?? s.kind}: ${list.length} rows for all industries`);
      list.forEach(({ e }, i) => rows.push(row(e, { ...extra, niche, category: niche === 'all' ? undefined : cap(e.niche), alt: i ? cap(e.niche) : undefined })));
    }
    // By region: offered next to the default, never used by itself.
    for (const [region, flag] of Object.entries(s.alt ?? {})) {
      for (const e of set.filter((x) => x.region === region && x.niche === 'all')) rows.push(row(e, { ...extra, alt: region, flag: flag ?? s.flag?.(e) }));
    }
  }
}

const block = [
  '// BEGIN GENERATED by scripts/pick-benchmarks.mjs from docs/benchmarks/research.json. Do not edit by hand.',
  `export const SOURCES: Source[] = [\n${sources.map((s) => `  ${JSON.stringify(s)},`).join('\n')}\n];`,
  `export const ROWS: Row[] = [\n${rows.map((r) => `  ${JSON.stringify(r)},`).join('\n')}\n];`,
  '// END GENERATED',
].join('\n');

const file = new URL('src/benchmarks.ts', root);
const onDisk = readFileSync(file, 'utf8');
const crlf = onDisk.includes('\r\n'); // a Windows checkout: compare and write in the file's own line endings
const before = onDisk.replace(/\r\n/g, '\n');
const a = before.indexOf('// BEGIN GENERATED');
const z = before.indexOf('// END GENERATED');
if (a < 0 || z < 0) throw new Error('src/benchmarks.ts has lost its generated block markers');
const after = before.slice(0, a) + block + before.slice(z + '// END GENERATED'.length);

if (process.argv.includes('--table')) {
  for (const r of rows) console.log([r.metric, r.platform ?? r.kind ?? '', r.niche, r.bracket === undefined ? '' : BRACKETS[r.bracket], r.value, r.alt ? `alt: ${r.alt}` : 'default', r.category ?? '', r.flag ?? '', sources[r.src].short].join(' | '));
} else if (process.argv.includes('--check')) {
  if (after !== before) { console.error('src/benchmarks.ts is out of date: run node scripts/pick-benchmarks.mjs'); process.exit(1); }
  console.log(`${rows.length} benchmark rows from ${sources.length} source pages: up to date.`);
} else {
  writeFileSync(file, crlf ? after.replace(/\n/g, '\r\n') : after);
  console.log(`Wrote ${rows.length} benchmark rows from ${sources.length} source pages.`);
}
