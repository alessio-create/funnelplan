import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { detect, detectScript, limitsOf, mergeFindings, pagesOf, questions, sitemapPages, summaryOf, titleOf, type Finding } from './scan.ts';
import { browserBin, scanSite } from '../server/scan.ts';

const URL0 = 'https://shop.example/';
const ids = (html: string, url = URL0) => detect(html, url).map((f) => f.id);
const one = (html: string, id: string) => detect(html, URL0).find((f) => f.id === id);
const a = (href: string, text = 'x') => `<a href="${href}">${text}</a>`;
const js = (code: string) => `<script>${code}</script>`;
const src = (s: string) => `<script async src="${s}"></script>`;

test('social profiles linked from the page, share buttons ignored', () => {
  const html = [
    a('https://www.instagram.com/acme.studio/'), a('https://facebook.com/acmestudio'), a('https://www.linkedin.com/company/acme'),
    a('https://www.youtube.com/@acme'), a('https://www.tiktok.com/@acme'), a('https://x.com/acme'), a('https://it.pinterest.com/acme/'),
  ].join('');
  assert.deepEqual(ids(html), ['instagram', 'facebook', 'linkedin', 'youtube', 'tiktok', 'x', 'pinterest']);
  const ig = one(html, 'instagram')!;
  assert.deepEqual(ig, { id: 'instagram', kind: 'social', platform: 'instagram', label: 'Instagram profile', proof: 'link: https://www.instagram.com/acme.studio/', where: URL0, pages: [URL0] });
  const shares = [
    a('https://www.facebook.com/sharer/sharer.php?u=x'), a('https://www.facebook.com/sharer.php?u=x'), a('https://twitter.com/intent/tweet?text=x'),
    a('https://x.com/intent/post?url=x'), a('https://twitter.com/share?url=x'), a('https://www.linkedin.com/shareArticle?url=x'),
    a('https://www.linkedin.com/sharing/share-offsite/?url=x'), a('https://pinterest.com/pin/create/button/?url=x'), a('https://www.instagram.com/p/Cx1/'),
    a('https://api.whatsapp.com/send?text=look'), a('https://wa.me/?text=look'), a('https://www.facebook.com/'), a('https://www.youtube.com/watch?v=abc'),
  ].join('');
  assert.deepEqual(ids(shares), [], 'share intents, posts, bare hosts and single videos prove no profile');
});

test('ad and tracking tags', () => {
  const meta = js("!function(f,b,e,v,n,t,s){}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init', '123456789');");
  assert.equal(one(meta, 'meta-pixel')?.platform, 'meta');
  assert.equal(one(meta, 'meta-pixel')?.kind, 'ad');
  assert.match(one(meta, 'meta-pixel')!.proof, /^inline script: connect\.facebook\.net\/en_US\/fbevents\.js/);
  assert.deepEqual(ids('<img height="1" src="https://www.facebook.com/tr?id=99887766&ev=PageView&noscript=1">'), ['meta-pixel']);
  assert.deepEqual(ids(src('https://connect.facebook.net/en_US/sdk.js')), [], 'the Facebook SDK (a like button) is no pixel');
  assert.deepEqual(ids(src('https://www.googletagmanager.com/gtag/js?id=AW-123456789')), ['google-ads']);
  assert.deepEqual(ids(js("gtag('config', 'AW-987654321');")), ['google-ads']);
  assert.deepEqual(ids(src('https://www.googleadservices.com/pagead/conversion.js')), ['google-ads']);
  assert.deepEqual(ids(js('_linkedin_partner_id = "1234567";')), ['linkedin-insight']);
  assert.equal(one(src('https://snap.licdn.com/li.lms-analytics/insight.min.js'), 'linkedin-insight')?.platform, 'linkedin');
  assert.deepEqual(ids(js("ttq.load('C4ABCDEF123');")), ['tiktok-pixel']);
  const ga = one(src('https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ9'), 'ga4')!;
  assert.deepEqual([ga.kind, ga.platform], ['data', 'googleanalytics'], 'GA4 is a fact, not a channel');
  assert.deepEqual(ids(js("gtag('config', 'G-ABC123XYZ9');")), ['ga4']);
  // Shopify installs both through its sales channels: their ids sit in the web pixels' settings, escaped.
  const shopify = js(String.raw`webPixelsConfigList:[{"configuration":"{\"pixel_id\":\"708583142555117\",\"pixel_type\":\"facebook_pixel\"}"},{"configuration":"{\"config\":\"{\\\"google_tag_ids\\\":[\\\"G-Q39M3TMSTY\\\"]}\"}"}]`);
  assert.deepEqual(ids(shopify), ['meta-pixel', 'ga4']);
  assert.equal(one(shopify, 'meta-pixel')!.proof, 'inline script: pixel_id":"708583142555117","pixel_type":"facebook_pixel', 'the proof reads without its escapes');
  assert.deepEqual(ids(js('var label = "G-STRING"; var x = "AW-12";')), [], 'a G- or AW- that is no tag id proves nothing');
});

test('Tag Manager containers: one finding per container, from the snippet or the noscript frame', () => {
  const html = js("(function(w,d,s,l,i){})(window,document,'script','dataLayer','GTM-ABC123');") +
    '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-ZZZ999"></iframe></noscript>' + js("x('GTM-ABC123')");
  const gtm = detect(html, URL0).filter((f) => f.id.startsWith('gtm-'));
  // Addresses (script, iframe, image) are read before inline code.
  assert.deepEqual(gtm.map((f) => [f.id, f.label, f.kind]), [['gtm-GTM-ZZZ999', 'Google Tag Manager container GTM-ZZZ999', 'data'], ['gtm-GTM-ABC123', 'Google Tag Manager container GTM-ABC123', 'data']]);
});

test('a Tag Manager container is read like code, its slashes written \\/', () => {
  const container = String.raw`var data = {"resource":{"tags":[{"function":"__html","vtp_html":"<script>!function(f,b,e,v,n,t,s){}(window,document,\"script\",\"https:\/\/connect.facebook.net\/en_US\/fbevents.js\");fbq(\"init\",\"555\");"},{"function":"__awct","vtp_conversionId":"111"},{"function":"__googtag","vtp_tagId":"G-QWERTY1234"},{"function":"__bzi","vtp_id":"42"}]}}`;
  const url = 'https://www.googletagmanager.com/gtm.js?id=GTM-ABC123';
  const found = detectScript(container, url);
  assert.deepEqual(found.map((f) => f.id), ['meta-pixel', 'google-ads', 'linkedin-insight', 'ga4']);
  assert.ok(found.every((f) => f.where === url && f.proof.startsWith('script file: ')));
});

test('email capture: a form with an email field, and the email tools', () => {
  const form = '<form action="/subscribe" method="post"><input type="email" name="EMAIL"><button>Join</button></form>';
  const f = one(form, 'email-form')!;
  assert.equal(f.kind, 'form');
  assert.equal(f.proof, 'form: <form action="/subscribe" method="post"> … <input type="email" name="EMAIL">');
  assert.deepEqual(ids('<form><input name="email" type="text"></form>'), ['email-form']);
  assert.deepEqual(ids('<form role="search"><input type="search" name="s"></form>'), [], 'a search form asks for no email');
  assert.deepEqual(ids('<input type="email">'), [], 'an email field outside any form sends nothing anywhere');
  assert.deepEqual(ids('<form method="post" action="/cart/add"><input type="email" name="properties[Recipient email]"></form><form action="/account/login"><input type="email"></form>'), [],
    'a gift card recipient or a login is no signup');
  assert.deepEqual(ids('<form action="https://acme.us1.list-manage.com/subscribe/post?u=1&amp;id=2"><input type="email"></form>'), ['email-form', 'mailchimp']);
  assert.deepEqual(ids(src('https://chimpstatic.com/mcjs-connected/js/users/abc/def.js')), ['mailchimp']);
  assert.deepEqual(ids(src('https://static.klaviyo.com/onsite/js/klaviyo.js?company_id=AbC')), ['klaviyo']);
  assert.deepEqual(ids('<iframe src="https://abcd.sibforms.com/serve/MUIEA"></iframe>'), ['brevo']);
  assert.deepEqual(ids(src('https://acme.kit.com/0123abcd45/index.js')), ['kit']);
  assert.deepEqual(ids(a('https://acme.ck.page/guide')), ['kit']);
  assert.deepEqual(ids(src('//js.hsforms.net/forms/embed/v2.js') + js('hbspt.forms.create({portalId:"1"})')), ['hubspot-form']);
  assert.equal(one(src('https://js.hsforms.net/forms/embed/v2.js'), 'hubspot-form')?.platform, 'hubspot');
});

test('booking, chat, shop and payment', () => {
  assert.deepEqual(ids(a('https://calendly.com/acme/30min', 'Book a call')), ['calendly']);
  assert.deepEqual(ids(src('https://assets.calendly.com/assets/external/widget.js')), ['calendly']);
  assert.deepEqual(ids(a('https://cal.com/acme/intro')), ['caldotcom']);
  assert.deepEqual(ids(a('https://www.medical.com/acme')), [], 'cal.com only as its own host');
  assert.deepEqual(ids(a('https://acme.as.me/schedule')), ['acuity']);
  assert.deepEqual(ids(a('https://meetings-eu1.hubspot.com/anna')), ['hubspot-meetings']);
  assert.deepEqual(ids(a('https://calendar.app.google/AbCdEf123')), ['google-booking']);
  assert.deepEqual(ids(a('https://wa.me/393331234567')), ['whatsapp']);
  assert.deepEqual(ids(a('https://api.whatsapp.com/send?phone=393331234567&amp;text=Ciao')), ['whatsapp']);
  assert.equal(one(a('https://wa.me/393331234567'), 'whatsapp')?.kind, 'message');
  assert.deepEqual(ids(js("window.intercomSettings = { app_id: 'x' };")), ['intercom']);
  assert.deepEqual(ids(js('window.$crisp=[];window.CRISP_WEBSITE_ID="x";')), ['crisp']);
  assert.deepEqual(ids(js("s1.src='https://embed.tawk.to/abc/default';")), ['tawk']);
  assert.deepEqual(ids(src('https://js.driftt.com/include/1/abc.js')), ['drift']);
  assert.deepEqual(ids(src('https://cdn.shopify.com/s/files/1/theme.js')), ['shopify']);
  assert.deepEqual(ids(src('https://shop.example/wp-content/plugins/woocommerce/assets/js/frontend/cart.js')), ['woocommerce']);
  assert.deepEqual(ids(a('https://buy.stripe.com/test_abc123')), ['stripe']);
  assert.equal(one(a('https://buy.stripe.com/test_abc123'), 'stripe')?.kind, 'payment');
});

test('dedupe: one finding per channel, the first proof kept, every page listed', () => {
  const p1 = detect(a('https://instagram.com/acme') + a('https://instagram.com/acme_two'), 'https://shop.example/');
  assert.equal(p1.filter((f) => f.id === 'instagram').length, 1, 'once per page');
  const p2 = detect(a('https://www.instagram.com/acme_other'), 'https://shop.example/contact');
  const merged = mergeFindings([p1, p2, p2]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].proof, 'link: https://instagram.com/acme');
  assert.deepEqual(merged[0].pages, ['https://shop.example/', 'https://shop.example/contact']);
  assert.deepEqual(p1[0].pages, ['https://shop.example/'], 'the lists merged are left as they were');
});

test('the site\'s pages, the sitemap, and a page built in the browser', () => {
  const html = a('/about/', 'About us') + a('https://www.shop.example/contact#form', 'Contact') + a('/about', 'Dup') + a('https://other.example/x', 'Away') +
    a('/files/menu.pdf', 'Menu') + a('mailto:hi@shop.example', 'Mail') + a('#top', 'Top') + '<a href="/team"><img alt="Our team" src="t.png"></a>';
  assert.deepEqual(pagesOf(html, 'https://shop.example/'), [
    { url: 'https://shop.example/about', title: 'About us' }, { url: 'https://www.shop.example/contact', title: 'Contact' }, { url: 'https://shop.example/team', title: 'Our team' },
  ]);
  assert.deepEqual(sitemapPages('<urlset><url><loc>https://shop.example/</loc></url><url><loc> https://shop.example/a?x=1&amp;y=2 </loc></url></urlset>'), ['https://shop.example/', 'https://shop.example/a?x=1&y=2']);
  assert.equal(titleOf('<title>Subscribe &amp; Save &ndash; Death&#8217;s &#x41; &amp;lt; &bogus;</title>'), 'Subscribe & Save – Death’s A &lt; &bogus;', 'entities read once; an unknown one stays');
  const spa = `<html><head><title>App</title><script type="module" src="/assets/index-abc.js"></script></head><body><div id="root"></div></body></html>`;
  assert.equal(limitsOf(spa, URL0).length, 1);
  assert.match(limitsOf(spa, URL0)[0], /built in the browser/);
  assert.deepEqual(limitsOf(`<p>${'Real words on a real page. '.repeat(20)}</p>${src('/app.js')}`, URL0), []);
});

test('questions follow what was found and what was not', () => {
  const none = questions([]);
  assert.ok(none.some((q) => /No ad tag was found/.test(q)));
  assert.ok(none.some((q) => /No email signup was found/.test(q)));
  const found: Finding[] = detect(js("fbq('init', '1');") + '<form><input type="email"></form>' + a('https://calendly.com/x/y') + a('https://instagram.com/acme'), URL0);
  const q = questions(found);
  assert.ok(q.some((x) => /Meta pixel.*running now/.test(x)), 'the ads are named, and asked about');
  assert.ok(q.some((x) => /after someone signs up/.test(x)));
  assert.ok(q.some((x) => /booked call/.test(x)));
  assert.ok(q.some((x) => /Instagram profile/.test(x)));
  assert.ok(!q.some((x) => /No ad tag/.test(x)));
});

// ---------- scanSite, with a fake web: no network ----------
const PUBLIC = async () => [{ address: '93.184.216.34' }];
function fakeWeb(pages: Record<string, string | { status: number; location?: string; body?: string }>) {
  const asked: string[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    asked.push(url);
    assert.equal(init.redirect, 'manual');
    assert.match(String((init.headers as Record<string, string>)['user-agent']), /Funnelplan-scan/);
    const p = pages[url];
    if (p === undefined) return new Response('not here', { status: 404 });
    if (typeof p === 'string') return new Response(p, { status: 200 });
    return new Response(p.body ?? '', { status: p.status, headers: p.location ? { location: p.location } : {} });
  };
  return { asked, fetchImpl };
}

test('scanSite reads the home, the sitemap, the pages that matter and the Tag Manager container', async () => {
  const web = fakeWeb({
    'https://acme.example/': { status: 301, location: 'https://www.acme.example/' },
    'https://www.acme.example/': `<title>Acme</title>${a('/contact', 'Contact')}${a('/blog/post-1', 'A post')}${a('https://instagram.com/acme')}${js("(function(){})(window,document,'script','dataLayer','GTM-TEST1');")}`,
    'https://www.acme.example/sitemap.xml': '<urlset><url><loc>https://www.acme.example/</loc></url><url><loc>https://www.acme.example/services</loc></url></urlset>',
    'https://www.acme.example/contact': `<title>Contact Acme</title><form action="/send"><input type="email"></form>${a('https://www.instagram.com/acme')}`,
    'https://www.googletagmanager.com/gtm.js?id=GTM-TEST1': String.raw`{"function":"__awct"} "https:\/\/connect.facebook.net\/en_US\/fbevents.js"`,
  });
  const scan = await scanSite('acme.example', web.fetchImpl, PUBLIC);
  assert.equal(scan.site, 'https://www.acme.example/');
  assert.deepEqual(scan.findings.map((f) => f.id), ['instagram', 'gtm-GTM-TEST1', 'email-form', 'meta-pixel', 'google-ads']);
  assert.deepEqual(scan.findings[0].pages, ['https://www.acme.example/', 'https://www.acme.example/contact']);
  assert.equal(scan.findings.find((f) => f.id === 'meta-pixel')!.where, 'https://www.googletagmanager.com/gtm.js?id=GTM-TEST1');
  assert.deepEqual(scan.pages, [
    { url: 'https://www.acme.example/', title: 'Acme' }, { url: 'https://www.acme.example/contact', title: 'Contact Acme' },
    { url: 'https://www.acme.example/blog/post-1', title: 'A post' }, { url: 'https://www.acme.example/services', title: '/services' },
  ]);
  assert.ok(!web.asked.includes('https://www.acme.example/blog/post-1'), 'a blog post is listed, not read');
  assert.ok(scan.questions.some((q) => /running now/.test(q)));
  assert.ok(scan.limits.some((l) => /Tag Manager container/.test(l)));
});

test('scanSite leaves out a page that sends people to another site, and that site\'s tags', async () => {
  const web = fakeWeb({
    'https://acme.example/': `${a('/shop', 'Shop')}${a('/about', 'About')}`,
    'https://acme.example/shop': { status: 302, location: 'https://sister.example/merch' },
    'https://sister.example/merch': js("fbq('init', '375412301972738');"),
    'https://acme.example/about': '<title>About</title>',
  });
  const scan = await scanSite('https://acme.example/', web.fetchImpl, PUBLIC);
  assert.deepEqual(scan.findings, [], 'the sister site\'s pixel is not this site\'s');
  assert.deepEqual(scan.pages.map((p) => p.url), ['https://acme.example/', 'https://acme.example/about']);
  assert.ok(scan.limits.some((l) => l.startsWith('Read: the home page and 1 more (/about)')));
});

test('scanSite follows a sitemap index and caps the page list at 60', async () => {
  const locs = Array.from({ length: 80 }, (_, i) => `<url><loc>https://acme.example/p${i}</loc></url>`).join('');
  const web = fakeWeb({
    'https://acme.example/': '<title>Acme</title>',
    'https://acme.example/sitemap.xml': '<sitemapindex><sitemap><loc>https://acme.example/product-sitemap.xml</loc></sitemap><sitemap><loc>https://acme.example/page-sitemap.xml</loc></sitemap></sitemapindex>',
    'https://acme.example/page-sitemap.xml': `<urlset>${locs}</urlset>`,
  });
  const scan = await scanSite('https://acme.example', web.fetchImpl, PUBLIC);
  assert.equal(scan.pages.length, 60);
  assert.equal(web.asked[2], 'https://acme.example/page-sitemap.xml', 'the pages sitemap is read first');
});

test('scanSite refuses the person\'s own network, also after a redirect', async () => {
  const web = fakeWeb({ 'https://acme.example/': { status: 302, location: 'http://192.168.1.1/admin' } });
  for (const [url, resolve] of [
    ['http://localhost:5173', PUBLIC], ['localhost:5173', PUBLIC], ['127.0.0.1:8080/x', PUBLIC], ['http://127.0.0.1/', PUBLIC], ['http://[::1]/', PUBLIC], ['http://printer.local/', PUBLIC], ['http://router/', PUBLIC],
    ['http://169.254.169.254/latest/meta-data', PUBLIC], ['https://evil.example/', async () => [{ address: '10.0.0.5' }]],
    ['https://evil.example/', async () => [{ address: '93.184.216.34' }, { address: '::ffff:127.0.0.1' }]], ['https://acme.example/', PUBLIC],
  ] as const) {
    await assert.rejects(scanSite(url, web.fetchImpl, resolve), /own network/, url);
  }
  assert.deepEqual(web.asked, ['https://acme.example/'], 'nothing private was ever asked');
  await assert.rejects(scanSite('ftp://acme.example/', web.fetchImpl, PUBLIC), /http and https/);
  await assert.rejects(scanSite('https://nowhere.example/', web.fetchImpl, async () => { throw new Error('ENOTFOUND'); }), /could not be found/);
});

test('scanSite stops after 3 redirects and keeps only the first 2 MB', async () => {
  const loop = fakeWeb({
    'https://a.example/': { status: 302, location: '/1' }, 'https://a.example/1': { status: 302, location: '/2' },
    'https://a.example/2': { status: 302, location: '/3' }, 'https://a.example/3': { status: 302, location: '/4' },
  });
  await assert.rejects(scanSite('https://a.example/', loop.fetchImpl, PUBLIC), /redirects more than 3/);
  const big = fakeWeb({ 'https://b.example/': `<title>Big</title>${'x'.repeat(2_100_000)}${a('https://instagram.com/late')}` });
  const scan = await scanSite('https://b.example/', big.fetchImpl, PUBLIC);
  assert.deepEqual(scan.findings, [], 'what comes after 2 MB is not read');
  assert.ok(scan.limits.some((l) => /first 2 MB/.test(l)));
});

test('a page\'s summary: its description, headline, sections and main buttons, 400 characters at most', () => {
  const html = `<head><meta content="Coffee by post, roasted &amp; sent weekly." name="description"></head><body><h1>Fresh <em>coffee</em></h1>
    <h2>How it works</h2><h2>Plans</h2><h2>Questions</h2><a href="/x">Read more</a><a class="btn btn-primary" href="/sub">Subscribe</a>
    <button type="button"><svg><text>icon</text></svg>Book a call</button><a role="button" href="#">Subscribe</a></body>`;
  assert.equal(summaryOf(html), 'Description: Coffee by post, roasted & sent weekly. Headline: Fresh coffee. Sections: How it works; Plans; Questions. Buttons: Subscribe, Book a call');
  assert.equal(summaryOf('<title>Only a title</title><div id="root"></div>'), '', 'nothing to say: no summary');
  const long = summaryOf(`<meta name="description" content="${'word '.repeat(80)}"><h1>${'h '.repeat(80)}</h1>${Array.from({ length: 6 }, (_, i) => `<h2>${'section '.repeat(14)}${i}</h2>`).join('')}`);
  assert.ok(long.length <= 400, `${long.length}`);
  assert.ok(long.endsWith('…'));
});

const SPA = (title: string) => `<html><head><title>${title}</title><script type="module" src="/assets/index-abc.js"></script></head><body><div id="root"></div></body></html>`;
test('scanSite opens a page built in the browser in the local browser and reads it as shown', async () => {
  const web = fakeWeb({ 'https://app.example/': SPA('App'), 'https://app.example/contact': SPA('Contact'), 'https://app.example/sitemap.xml': '<urlset><url><loc>https://app.example/pricing</loc></url></urlset>' });
  const opened: string[] = [];
  const render = async (url: string) => {
    opened.push(url);
    return url.endsWith('/contact')
      ? `<title>Contact us</title><h1>Talk to us</h1>${a('https://calendly.com/app/intro', 'Book')}<p>${'Words. '.repeat(60)}</p>`
      : `<title>App</title><meta name="description" content="The app."><h1>Plan it</h1>${a('/contact', 'Contact')}${a('https://www.instagram.com/app.example/')}<p>${'Words. '.repeat(60)}</p>${src('/assets/index-abc.js')}`;
  };
  const scan = await scanSite('app.example', web.fetchImpl, PUBLIC, render);
  assert.deepEqual(opened, ['https://app.example/', 'https://app.example/contact'], 'the home, then the page that matters it links to');
  assert.deepEqual(scan.findings.map((f) => [f.id, f.proof, f.where]), [
    ['instagram', 'link: https://www.instagram.com/app.example/', 'https://app.example/'], ['calendly', 'link: https://calendly.com/app/intro', 'https://app.example/contact'],
  ]);
  assert.equal(scan.limits.filter((l) => /opened in a browser on this computer \(headless, an empty profile\) and read as it showed/.test(l)).length, 2, 'each rendered page is said to be');
  assert.ok(!scan.limits.some((l) => /so little was readable/.test(l)));
  assert.deepEqual(scan.pages, [
    { url: 'https://app.example/', title: 'App', summary: 'Description: The app. Headline: Plan it' },
    { url: 'https://app.example/contact', title: 'Contact us', summary: 'Headline: Talk to us' },
    { url: 'https://app.example/pricing', title: '/pricing' },
  ]);
});

test('scanSite with no browser, or a browser that fails, keeps the page as served and says why', async () => {
  const web = fakeWeb({ 'https://app.example/': SPA('App') });
  const none = await scanSite('app.example', web.fetchImpl, PUBLIC, null);
  assert.ok(none.limits.some((l) => /built in the browser, so little was readable.*set FUNNELPLAN_BROWSER/.test(l)));
  const broke = await scanSite('app.example', web.fetchImpl, PUBLIC, async () => { throw new Error('it took longer than 20 seconds'); });
  assert.ok(broke.limits.some((l) => /so little was readable.*failed \(it took longer than 20 seconds\)/.test(l)));
  let asked = 0;
  await scanSite('https://plain.example/', fakeWeb({ 'https://plain.example/': `<p>${'Real words. '.repeat(40)}</p>` }).fetchImpl, PUBLIC, async () => { asked++; return ''; });
  assert.equal(asked, 0, 'a page that is readable as served is not opened');
  assert.equal(browserBin({ FUNNELPLAN_BROWSER: join(tmpdir(), 'no-such-browser.exe') }, 'win32'), null, 'a browser named but missing: none');
  assert.equal(browserBin({ FUNNELPLAN_BROWSER: process.execPath }, 'linux'), process.execPath);
});

// ---------- The bridge route ----------
const home = mkdtempSync(join(tmpdir(), 'funnelplan-scan-'));
process.env.SITEMAP_STUDIO_HOME = home;
const { handler } = await import('../server/bridge.ts');
const server = createServer((req, res) => handler(req, res, () => { res.statusCode = 404; res.end(); }));
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const port = (server.address() as AddressInfo).port;
after(() => { server.close(); rmSync(home, { recursive: true, force: true }); });
const post = (body: string, headers: Record<string, string>) => new Promise<{ status: number; body: string }>((done, fail) => {
  const req = request({ host: '127.0.0.1', port, path: '/api/scan', method: 'POST', headers }, (res) => {
    let text = '';
    res.on('data', (d) => (text += d));
    res.on('end', () => done({ status: res.statusCode!, body: text }));
  });
  req.on('error', fail);
  req.end(body);
});

test('POST /api/scan: the app only, and a plain error for a private address', async () => {
  assert.equal((await post('{"url":"https://acme.example"}', {})).status, 403, 'no app header: refused like the other /api routes');
  const r = await post('{"url":"http://127.0.0.1:5173"}', { 'x-sitemap-studio': '1' });
  assert.equal(r.status, 400);
  assert.match(JSON.parse(r.body).error, /own network/);
  assert.deepEqual(JSON.parse((await post('{}', { 'x-sitemap-studio': '1' })).body), { error: 'Give a website address.' });
});
