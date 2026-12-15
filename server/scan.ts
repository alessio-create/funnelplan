// Start from a website: reads a public site's home page, its sitemap, a few pages that matter and its Tag Manager
// containers, and returns what they prove (src/scan.ts). It runs on the person's own computer, so it refuses every
// address on their own network: only public http and https sites are read.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { detect, detectScript, limitsOf, mergeFindings, pageKey, pagesOf, questions, sitemapPages, titleOf, type Finding, type Scan } from '../src/scan.ts';

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Lookup = (host: string) => Promise<{ address: string }[]>;

const UA = 'SitemapStudio-scan/0.1 (+https://sitemapstudio.xyz)';
const TIMEOUT = 8_000, MAX_BYTES = 2_000_000, MAX_HOPS = 3, MAX_PAGES = 60, MAX_READ = 5;

// Loopback, private, link-local, carrier-grade NAT, "this network", multicast and reserved: never the open web.
const PRIVATE = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) PRIVATE.addSubnet(net, bits, 'ipv6');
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
 * One page, guarded: every hop's host is checked before it is asked, 3 redirects at most, 8 seconds, the first 2 MB.
 * ponytail: the name is resolved twice (here, then by fetch), so a DNS server that answers differently the second time
 * could still reach a private address; pin the resolved IP in a custom dispatcher if that ever matters.
 */
async function get(start: string, fetchImpl: Fetch, resolve: Lookup): Promise<Got> {
  let url = new URL(start);
  for (let hop = 0; ; hop++) {
    await guard(url, resolve);
    const res = await fetchImpl(url.href, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml,text/xml,*/*;q=0.5' } });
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

// The pages worth reading after the home: the ones where people sign up, book, buy or write in. Earlier = read first.
const WORTH = [/contact|contatt|kontakt/i, /book|prenot|appointment|appuntament|calendar|consult/i, /pricing|prezz|tariff|price|plans|listino/i,
  /newsletter|subscribe|iscri|sign-?up|free|guide|download/i, /shop|store|negozio/i, /about|chi-siamo|chi siamo|studio|team/i];
const worth = (p: { url: string; title: string }) => { const i = WORTH.findIndex((r) => r.test(`${new URL(p.url).pathname} ${p.title}`)); return i < 0 ? WORTH.length : i; };

/** Reads the site at `raw` and says what it proves. Throws a plain message when the site cannot be read at all. */
export async function scanSite(raw: string, fetchImpl: Fetch = fetch, resolve: Lookup = (h) => lookup(h, { all: true })): Promise<Scan> {
  let start: URL;
  // "example.com:8080" has no scheme: only "x://" or a known one-colon scheme is one.
  try { start = new URL(/^(?:[a-z][a-z0-9+.-]*:\/\/|(?:mailto|tel|javascript|data|file):)/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { throw new Error('That is not a website address.'); }
  const read = (u: string) => get(u, fetchImpl, resolve);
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
  const site = new URL('/', home.url).href;
  const found: Finding[][] = [detect(home.text, home.url)];
  limits.push(...limitsOf(home.text, home.url));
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
  const done: string[] = [], away = new Set<string>();
  for (const [i, g] of (await Promise.all(picks.map((p) => read(p.url).catch(() => null)))).entries()) {
    if (!g) continue;
    note(g);
    if (!own(g.url)) { away.add(pageKey(picks[i].url)); continue; } // it sends people to another site: that site's tags are not this one's
    done.push(new URL(g.url).pathname);
    found.push(detect(g.text, g.url));
    limits.push(...limitsOf(g.text, g.url));
    titles.set(pageKey(g.url), titleOf(g.text));
  }

  // Tag Manager containers: the tags they load are read from the container itself.
  const containers = mergeFindings(found).filter((f) => f.id.startsWith('gtm-')).slice(0, 3);
  for (const c of containers) {
    const url = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(c.id.slice(4))}`;
    try { const g = await read(url); if (g.status < 400) found.push(detectScript(g.text, url)); else note(g); } catch { limits.push(`The Tag Manager container ${c.id.slice(4)} could not be read: the tags inside it are not known.`); }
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
    `Read: the home page${done.length ? ` and ${done.length} more (${done.join(', ')})` : ''}${containers.length ? `, plus ${containers.length} Tag Manager container${containers.length > 1 ? 's' : ''}` : ''}. Tags only on other pages are not seen.`,
    'A tag on the site shows an account is connected, not that ads are running now or what they cost.',
  );
  return { site, findings, pages: [...pages].map(([url, title]) => ({ url, title })), questions: questions(findings), limits };
}
