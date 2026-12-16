// Start from a website: reads a public site's home page, its sitemap, a few pages that matter and its Tag Manager
// and Google tag containers, and returns what they prove (src/scan.ts). It runs on the person's own computer, so it refuses every
// address on their own network: only public http and https sites are read.
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { BlockList, isIP } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { consentToolOf, detect, detectOwnScript, detectScript, limitsOf, ownScripts, mergeFindings, pageKey, pagesOf, questions, sitemapPages, summaryOf, titleOf, type Finding, type Scan } from '../src/scan.ts';

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Lookup = (host: string) => Promise<{ address: string }[]>;
/** A page as a browser shows it once its scripts ran: the HTML of its DOM. */
export type Render = (url: string) => Promise<string>;

const UA = 'Funnelplan-scan/0.4 (+https://github.com/alessio-create/funnelplan)';
const TIMEOUT = 8_000, MAX_BYTES = 2_000_000, MAX_HOPS = 3, MAX_PAGES = 60, MAX_READ = 5;
/** The longest a whole read of a site may take: what is not read by then is left out, and the limits say so. */
export const SCAN_LIMIT = 60_000;

// Loopback, private, link-local, carrier-grade NAT, "this network", multicast and reserved: never the open web.
const PRIVATE = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
// IPv6: unspecified, loopback and IPv4-compatible (::/96), NAT64, 6to4 (each can carry a private IPv4), unique local, link-local, multicast.
for (const [net, bits] of [['::', 96], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) PRIVATE.addSubnet(net, bits, 'ipv6');
const isPrivate = (ip: string) => {
  const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  return v4 ? PRIVATE.check(v4, 'ipv4') : PRIVATE.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
};

/** Throws a plain message unless the address is a public http(s) site. */
async function guard(u: URL, resolve: Lookup) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https addresses can be read.');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || /\.(?:localhost|local|internal|home\.arpa)\.?$/.test(host) || !host.includes('.') && !isIP(host)) throw new Error(`${host} is on your own network: only public websites can be read.`);
  let ips: string[];
  try { ips = isIP(host) ? [host] : (await resolve(host)).map((a) => a.address); } catch { throw new Error(`${host} could not be found: check the address.`); }
  if (!ips.length || ips.some(isPrivate)) throw new Error(`${host} is on your own network: only public websites can be read.`);
}

type Got = { url: string; status: number; text: string; cut: boolean };
/**
 * One page, guarded: every hop's host is checked before it is asked, 3 redirects at most, 8 seconds (less when the
 * scan's time, `until`, runs out sooner), the first 2 MB. Past `until` it throws LATE.
 * ponytail: the name is resolved twice (here, then by fetch), so a DNS server that answers differently the second time
 * could still reach a private address; pin the resolved IP in a custom dispatcher if that ever matters.
 */
const LATE = 'out of time';
async function get(start: string, fetchImpl: Fetch, resolve: Lookup, until = Infinity): Promise<Got> {
  let url = new URL(start);
  for (let hop = 0; ; hop++) {
    await guard(url, resolve);
    const left = until - Date.now();
    if (left <= 0) throw new Error(LATE);
    const res = await fetchImpl(url.href, { redirect: 'manual', signal: AbortSignal.timeout(Math.min(TIMEOUT, left)), headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml,text/xml,*/*;q=0.5' } });
    const to = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && to) {
      await res.body?.cancel();
      if (hop >= MAX_HOPS) throw new Error(`${start} redirects more than ${MAX_HOPS} times.`);
      url = new URL(to, url);
      continue;
    }
    const { text, cut } = await readCapped(res);
    return { url: url.href, status: res.status, text, cut };
  }
}

async function readCapped(res: Response) {
  const chunks: Uint8Array[] = [];
  let size = 0, cut = false;
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    if (size > MAX_BYTES) { cut = true; await reader.cancel(); break; }
  }
  const all = new Uint8Array(Math.min(size, MAX_BYTES));
  let at = 0;
  for (const c of chunks) { all.set(c.subarray(0, all.length - at), at); at += Math.min(c.length, all.length - at); }
  return { text: new TextDecoder().decode(all), cut };
}

/**
 * The Chrome or Edge already on this computer: FUNNELPLAN_BROWSER, else where they install. None: null (a page built in
 * the browser is then read as served, and the limit says so).
 */
export function browserBin(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  if (env.FUNNELPLAN_BROWSER) return existsSync(env.FUNNELPLAN_BROWSER) ? env.FUNNELPLAN_BROWSER : null;
  const paths = platform === 'win32'
    ? [env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', env.ProgramFiles ?? 'C:/Program Files', env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [join(d!, 'Microsoft/Edge/Application/msedge.exe'), join(d!, 'Google/Chrome/Application/chrome.exe')])
    : platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : (env.PATH ?? '').split(delimiter).filter(Boolean).flatMap((d) => ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].map((n) => join(d, n)));
  return paths.find((p) => existsSync(p)) ?? null;
}

const RENDER_TIMEOUT = 20_000;
/**
 * Opens `url` in the browser at `bin`, headless, with a new empty profile deleted afterwards, and gives the HTML of the
 * page once its scripts ran (8 s of page time at most). Stopped after 20 s; the first 2 MB are kept. Started directly,
 * never through a shell. Call it only with an address the private-network guard passed: the page's own scripts run in
 * that browser as on any visit.
 */
export function renderPage(url: string, bin: string): Promise<string> {
  const profile = mkdtempSync(join(tmpdir(), 'funnelplan-render-'));
  return new Promise<string>((done, fail) => {
    const child = spawn(bin, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`,
      // The browser's own updates and syncing, off: with them, a page that took 3 s could take 20.
      '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
      '--virtual-time-budget=8000', '--dump-dom', url,
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '', ended = false;
    const end = (why?: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      child.kill(); // a browser that printed its page can take seconds more to quit: it is not waited for
      if (why) fail(new Error(why)); else if (text.trim()) done(text.slice(0, MAX_BYTES)); else fail(new Error('the browser gave no page'));
    };
    const timer = setTimeout(() => end('it took longer than 20 seconds'), RENDER_TIMEOUT);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => {
      text += d;
      // The whole page is printed (or the first 2 MB of it, the rest not read, as with a page fetched).
      if (/<\/html>\s*$/i.test(text) || text.length >= MAX_BYTES) end();
    });
    child.on('error', (e) => end(e.message));
    child.on('close', () => {
      end();
      // The browser's helper processes may hold the profile for a moment after it ends.
      rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => { /* left in the temp folder */ });
    });
  });
}
const defaultRender = (): Render | null => { const bin = browserBin(); return bin ? (u) => renderPage(u, bin) : null; };

// The pages worth reading after the home: the ones where people sign up, book, buy or write in. Earlier = read first.
const WORTH = [/contact|contatt|kontakt/i, /book|prenot|appointment|appuntament|calendar|consult/i, /pricing|prezz|tariff|price|plans|listino/i,
  /newsletter|subscribe|iscri|sign-?up|free|guide|download/i, /shop|store|negozio/i, /about|chi-siamo|chi siamo|studio|team/i];
const worth = (p: { url: string; title: string }) => { const i = WORTH.findIndex((r) => r.test(`${new URL(p.url).pathname} ${p.title}`)); return i < 0 ? WORTH.length : i; };

/**
 * Reads the site at `raw` and says what it proves. Throws a plain message when the site cannot be read at all. The whole
 * read takes `limitMs` (SCAN_LIMIT) at most: what is left by then (pages, containers, scripts) is not read, and a browser
 * is not opened for a page when it could not finish in time.
 */
export async function scanSite(raw: string, fetchImpl: Fetch = fetch, resolve: Lookup = (h) => lookup(h, { all: true }), render: Render | null = defaultRender(), limitMs = SCAN_LIMIT): Promise<Scan> {
  const until = Date.now() + limitMs;
  let late = false;
  let start: URL;
  // "example.com:8080" has no scheme: only "x://" or a known one-colon scheme is one.
  try { start = new URL(/^(?:[a-z][a-z0-9+.-]*:\/\/|(?:mailto|tel|javascript|data|file):)/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { throw new Error('That is not a website address.'); }
  const read = (u: string) => get(u, fetchImpl, resolve, until).catch((e) => {
    // Out of time, or a fetch cut short by it: noted once, and the page counts as not read.
    if ((e as Error).message === LATE || ((e as Error).name === 'TimeoutError' && Date.now() >= until - 50)) late = true;
    throw e;
  });
  const limits: string[] = [];
  const note = (g: Got) => {
    if (g.cut) limits.push(`${g.url}: only its first 2 MB were read.`);
    if (g.status >= 400) limits.push(`${g.url} answered ${g.status}: it may refuse automated reading, so what it holds is not known.`);
  };

  let home: Got;
  try { home = await read(start.href); } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    throw new Error(/own network|http and https|not a website|could not be found|redirects/.test(msg) ? msg : `${start.hostname} could not be read: ${msg || 'no answer'}.`);
  }
  note(home);
  // A page built in the browser holds little until its scripts run: it is opened in the local browser and read as shown.
  // Only pages read above (each hop through the guard), and only the home and the pages that matter.
  const shown = async (g: Got): Promise<string> => {
    const built = limitsOf(g.text, g.url);
    if (!built.length || g.status >= 400) return g.text;
    if (!render) { limits.push(`${built[0]} No Chrome or Edge was found to open it: set FUNNELPLAN_BROWSER to the path of one.`); return g.text; }
    if (until - Date.now() < RENDER_TIMEOUT) { late = true; return g.text; } // a browser could not finish in time: the page as fetched
    try {
      const html = await render(g.url);
      limits.push(limitsOf(html, g.url).length
        ? `${built[0]} It was opened in a browser on this computer too, and still showed little.`
        : `${g.url}: the page is built in the browser, so it was opened in a browser on this computer (headless, an empty profile) and read as it showed. Its own scripts ran there, as on any visit.`);
      return html;
    } catch (e) {
      limits.push(`${built[0]} Opening it in a browser on this computer failed (${e instanceof Error ? e.message : 'no page'}).`);
      return g.text;
    }
  };
  home = { ...home, text: await shown(home) };
  const site = new URL('/', home.url).href;
  const found: Finding[][] = [detect(home.text, home.url)];
  const linked = pagesOf(home.text, home.url);

  // The sitemap: its pages, or the first sitemaps of an index (WordPress and Shopify split theirs).
  let mapped: string[] = [];
  try {
    const sm = await read(new URL('/sitemap.xml', site).href);
    if (sm.status < 400) {
      mapped = sitemapPages(sm.text);
      if (/<sitemapindex/i.test(sm.text)) {
        const subs = mapped.sort((a, b) => Number(/page|post/i.test(b)) - Number(/page|post/i.test(a))).slice(0, 3);
        mapped = (await Promise.all(subs.map((u) => read(u).then((g) => sitemapPages(g.text), () => [])))).flat();
      }
    }
  } catch { /* no sitemap: the links on the home page are the page list */ }
  if (!mapped.length) limits.push('No sitemap.xml was found: the page list holds only the pages the home page links to.');

  // The pages that matter most, read too.
  const own = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') === new URL(site).hostname.replace(/^www\./, ''); } catch { return false; } };
  const homeKey = pageKey(home.url);
  const picks = linked.filter((p) => pageKey(p.url) !== homeKey && worth(p) < WORTH.length).sort((a, b) => worth(a) - worth(b)).slice(0, MAX_READ);
  const titles = new Map<string, string>([[homeKey, titleOf(home.text)]]);
  const summaries = new Map<string, string>([[homeKey, summaryOf(home.text)]]);
  const done: string[] = [], away = new Set<string>(), texts: Got[] = [home];
  // ponytail: the pages that matter are opened in parallel, up to 5 browsers at once; one at a time if memory ever matters.
  for (const [i, g] of (await Promise.all(picks.map((p) => read(p.url).then(async (g) => ({ ...g, text: own(g.url) ? await shown(g) : g.text }), () => null)))).entries()) {
    if (!g) continue;
    note(g);
    if (!own(g.url)) { away.add(pageKey(picks[i].url)); continue; } // it sends people to another site: that site's tags are not this one's
    done.push(new URL(g.url).pathname);
    found.push(detect(g.text, g.url));
    texts.push(g);
    titles.set(pageKey(g.url), titleOf(g.text));
    summaries.set(pageKey(g.url), summaryOf(g.text));
  }

  // Tag Manager and Google tag (GT-) containers: the tags they load are read from the container itself. A container held
  // back for cookie consent holds back its tags too, and their proofs say so.
  const containers = mergeFindings(found).filter((f) => /^(?:gtm|gtag)-/.test(f.id)).slice(0, 3);
  for (const c of containers) {
    const id = c.id.slice(c.id.indexOf('-') + 1);
    const url = id.startsWith('GT-') ? `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}` : `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
    const held = c.proof.slice(0, c.proof.indexOf(':')).match(/, loads after cookie consent.*/)?.[0] ?? '';
    try { const g = await read(url); if (g.status < 400) found.push(detectScript(g.text, url, held)); else note(g); } catch { limits.push(`The container ${id} could not be read: the tags inside it are not known.`); }
  }

  // No Google Analytics seen yet: the site's own scripts on the pages read may add it themselves, often only after cookie
  // consent. Each script once, those held back for consent first. ponytail: 3 at most; more if sites hide it deeper.
  const scripts = mergeFindings(found).some((f) => f.id === 'ga4') ? [] : [...new Map(texts.flatMap((g) => ownScripts(g.text, g.url)
    .map((x) => [x.url, { ...x, tool: consentToolOf(g.text) }] as const))).values()].sort((a, b) => Number(!!b.held) - Number(!!a.held)).slice(0, 3);
  for (const x of scripts) {
    try { const g = await read(x.url); if (g.status < 400 && own(g.url)) found.push(detectOwnScript(g.text, x.url, x.held, x.tool)); } catch { /* a script that cannot be read proves nothing */ }
  }

  const findings = mergeFindings(found);
  const pages = new Map<string, string>();
  for (const p of [{ url: home.url, title: '' }, ...linked, ...mapped.filter(own).map((url) => ({ url, title: '' }))]) {
    let key: string;
    try { key = pageKey(p.url); } catch { continue; }
    if (pages.size >= MAX_PAGES) break;
    if (!pages.has(key) && !away.has(key)) pages.set(key, titles.get(key) || p.title || new URL(key).pathname);
  }
  limits.push(
    `Read: the home page${done.length ? ` and ${done.length} more (${done.join(', ')})` : ''}${containers.length ? `, plus the ${containers.map((c) => c.label.replace(/^Google Tag/, 'Tag')).join(', ')}` : ''}${scripts.length ? `, plus ${scripts.length} of the site's own scripts (to find Google Analytics added by its code)` : ''}. Tags only on other pages are not seen.`,
    'A tag on the site shows an account is connected, not that ads are running now or what they cost.',
  );
  if (late) limits.unshift(`The site was slow: the read stopped at ${Math.round(limitMs / 1000)} seconds, so some of its pages, tag containers or scripts were not read.`);
  return { site, findings, pages: [...pages].map(([url, title]) => (summaries.get(url) ? { url, title, summary: summaries.get(url) } : { url, title })), questions: questions(findings), limits };
}
