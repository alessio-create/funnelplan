import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteMap, proofLine, tickedFirst, SITE_PAGES, pageName } from './fromSite.ts';
import { notesOn, sizeOf } from './flow.ts';
import { sanitize, type AppNode, type StepNode } from './model.ts';
import type { Finding, Scan } from './scan.ts';

const SITE = 'https://www.acme.example/';
const f = (id: string, kind: Finding['kind'], label: string, proof: string, where = SITE, more: Partial<Finding> = {}): Finding =>
  ({ id, kind, label, proof, where, pages: [where], ...more });
const GTM = 'https://www.googletagmanager.com/gtm.js?id=GTM-AB12';
const SCAN: Scan = {
  site: SITE,
  findings: [
    f('instagram', 'social', 'Instagram profile', 'link: https://www.instagram.com/acme/', SITE, { platform: 'instagram', pages: [SITE, `${SITE}about`] }),
    f('meta-pixel', 'ad', 'Meta pixel (Facebook and Instagram ads)', 'inline script: fbq(\'init\', \'123\')', SITE, { platform: 'meta' }),
    f('linkedin', 'social', 'LinkedIn page', 'link: https://www.linkedin.com/company/acme', SITE, { platform: 'linkedin' }),
    f('gtm-GTM-AB12', 'data', 'Google Tag Manager container GTM-AB12', 'inline script: "GTM-AB12"'),
    f('ga4', 'data', 'Google Analytics 4', 'script file: "vtp_measurementId":"G-XYZ"', GTM, { platform: 'googleanalytics' }),
    f('email-form', 'form', 'Form that asks for an email', 'form: <form action="/subscribe"> … <input type="email">', `${SITE}contact`),
    f('calendly', 'booking', 'Calendly booking', 'link: https://calendly.com/acme/intro', `${SITE}contact`, { platform: 'calendly' }),
    f('mailchimp', 'email', 'Mailchimp (email list)', 'script src: https://chimpstatic.com/mcjs-connected/x.js', SITE, { platform: 'mailchimp' }),
    f('whatsapp', 'message', 'WhatsApp chat', 'link: https://wa.me/391234567', SITE, { platform: 'whatsapp' }),
    f('shopify', 'payment', 'Shopify shop', 'script src: https://cdn.shopify.com/s/x.js', SITE, { platform: 'shopify' }),
  ],
  pages: [{ url: SITE, title: 'Acme' }, ...Array.from({ length: 15 }, (_, i) => ({ url: `${SITE}p${i + 1}`, title: i === 0 ? 'Contact us' : '' }))],
  questions: ['The site carries Meta pixel. Are these ads running now, what do they cost, and where do they send people?', 'Where do most customers come from today: referrals, search, social, ads, partners?'],
  limits: [],
};
const steps = (nodes: AppNode[]) => nodes.filter((n): n is StepNode => n.type === 'step');
const ids = (nodes: AppNode[]) => steps(nodes).map((n) => n.id);
const texts = (d: ReturnType<typeof siteMap>) => [d.name, d.description ?? '', ...d.nodes.map((n) => (n.type === 'note' ? n.data.text : n.type === 'step' ? `${n.data.label} ${n.data.note ?? ''} ${(n.data.fires ?? []).join(' ')}` : ''))].join('\n');

test('only ticked findings become cards: start, channels, the home and its pages, capture steps, the goal', () => {
  const d = siteMap(SCAN, ['instagram', 'meta-pixel', 'calendly', 'whatsapp'], 'mine');
  assert.deepEqual(ids(d.nodes).filter((id) => !id.startsWith('pg')).sort(), ['cap-calendly', 'cap-whatsapp', 'ch-instagram', 'ch-meta-pixel', 'goal', 'home', 'start'].sort());
  assert.deepEqual(d.edges.map((e) => `${e.source}>${e.target}`).sort(), [
    'start>ch-instagram', 'ch-instagram>home', 'start>ch-meta-pixel', 'ch-meta-pixel>home', 'home>cap-calendly', 'cap-calendly>goal', 'home>cap-whatsapp', 'cap-whatsapp>goal',
  ].sort());
  const by = new Map(steps(d.nodes).map((n) => [n.id, n.data]));
  assert.deepEqual([by.get('ch-instagram')!.label, by.get('ch-instagram')!.kind, by.get('ch-instagram')!.platform], ['Instagram', 'social', 'instagram']);
  assert.deepEqual([by.get('ch-meta-pixel')!.label, by.get('ch-meta-pixel')!.kind], ['Meta', 'ad']);
  assert.equal(by.get('cap-whatsapp')!.lead, true, 'someone who writes in is a lead');
  assert.equal(d.name, 'acme.example');
  // Nothing ticked: still a map, from the home straight to the goal.
  const bare = siteMap(SCAN, [], 'mine');
  assert.deepEqual(bare.edges.map((e) => `${e.source}>${e.target}`), ['start>home', 'home>goal']);
  assert.deepEqual(tickedFirst(SCAN.findings), SCAN.findings.filter((x) => x.kind !== 'data').map((x) => x.id), 'measured is ticked by hand');
});

test('every card from a finding carries its proof in plain words', () => {
  const d = siteMap(SCAN, SCAN.findings.map((x) => x.id), 'mine');
  const by = new Map(steps(d.nodes).map((n) => [n.id, n.data]));
  assert.equal(by.get('ch-instagram')!.note, 'Linked from the home page (seen on 2 pages)');
  assert.equal(by.get('ch-meta-pixel')!.note, 'Found: Meta pixel (Facebook and Instagram ads) on the home page');
  assert.equal(by.get('cap-calendly')!.note, 'Linked from /contact');
  assert.equal(by.get('cap-email-form')!.note, 'Found: a form that asks for an email on /contact');
  assert.deepEqual([by.get('cap-mailchimp')!.kind, by.get('cap-mailchimp')!.label], ['form', 'Email signup (Mailchimp)'], 'a list tool on the site is where people sign up');
  for (const n of steps(d.nodes).filter((x) => !['start', 'goal'].includes(x.id))) assert.match(n.data.note ?? '', /^(Found: |Linked from )/, n.id);
  assert.equal(proofLine(SCAN.findings[4], SITE), 'Found: Google Analytics 4 in the Tag Manager container GTM-AB12');
});

test('a list tool proved by the address the email form sends to is that form: one card', () => {
  const form = f('email-form', 'form', 'Form that asks for an email', 'form: <form action="https://acme.us2.list-manage.com/subscribe/post?u=1&amp;id=2"> … <input type="email">');
  const chimp = f('mailchimp', 'email', 'Mailchimp (email list)', 'link: https://acme.us2.list-manage.com/subscribe/post?u=1&id=2', SITE, { platform: 'mailchimp' });
  const scan = { ...SCAN, findings: [form, chimp] };
  const d = siteMap(scan, ['email-form', 'mailchimp'], 'mine');
  const caps = steps(d.nodes).filter((n) => n.id.startsWith('cap-'));
  assert.deepEqual(caps.map((n) => [n.id, n.data.label, n.data.platform, n.data.note]), [
    ['cap-email-form', 'Email signup (Mailchimp)', 'mailchimp', 'Found: a form that asks for an email on the home page, sending to Mailchimp'],
  ]);
  // The tool alone, or on another address, stays a card of its own.
  assert.deepEqual(ids(siteMap(scan, ['mailchimp'], 'mine').nodes).filter((id) => id.startsWith('cap-')), ['cap-mailchimp']);
});

test('measurement is no card: it fires on the page it was found on, else the description says it', () => {
  const d = siteMap(SCAN, SCAN.findings.map((x) => x.id), 'mine');
  assert.ok(!ids(d.nodes).some((id) => /ga4|gtm/.test(id)));
  assert.deepEqual(steps(d.nodes).find((n) => n.id === 'home')!.data.fires, ['Google Tag Manager container GTM-AB12']);
  assert.match(d.description!, /Measured: Google Analytics 4 \(in the Tag Manager container GTM-AB12\)\./);
  assert.doesNotMatch(siteMap(SCAN, ['instagram'], 'mine').description!, /Measured/, 'not ticked, not said');
});

test(`the home's site pages: the first ${SITE_PAGES}, the rest named in the description`, () => {
  const d = siteMap(SCAN, [], 'mine');
  const pages = steps(d.nodes).filter((n) => n.data.page?.site === 'home');
  assert.equal(pages.length, SITE_PAGES);
  assert.deepEqual([pages[0].data.label, pages[0].data.note, pages[1].data.label], ['Contact us', 'Found: /p1 on the site', 'P2'], 'no title: named from its address');
  assert.match(d.description!, /3 more pages of the site are left off the map \(it shows the first 12\)/);
});

test('questions are sticky notes beside the map, on no card; nothing overlaps; the map survives a reload as it is', () => {
  for (const picked of [[], SCAN.findings.map((x) => x.id)]) {
    const d = siteMap(SCAN, picked, 'mine');
    const notes = d.nodes.filter((n) => n.type === 'note');
    assert.deepEqual(notes.map((n) => n.data.text), SCAN.questions);
    assert.equal(notesOn(d.nodes).size, 0, 'no note belongs to a card');
    const r = d.nodes.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, ...sizeOf(n) }));
    for (const a of r) for (const b of r) {
      if (a.id < b.id) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} overlaps ${b.id}`);
    }
    assert.deepEqual(sanitize(JSON.parse(JSON.stringify(d))), JSON.parse(JSON.stringify(d)));
  }
});

test('a competitor map says so and claims nothing as the person\'s own', () => {
  const d = siteMap(SCAN, SCAN.findings.map((x) => x.id), 'competitor');
  assert.equal(d.name, 'Competitor: acme.example');
  assert.match(d.description!, /^A competitor's site, acme\.example/);
  assert.doesNotMatch(texts(d), /\b(you|your|yours|our|my)\b/i);
  assert.equal(d.id, undefined, 'always a new map');
});

test('a site page is named from its title without the brand and without shouting, else from its address', () => {
  const u = 'https://shop.example/pages/store-locator';
  assert.equal(pageName('Coffee Subscription | Death Wish Coffee Co.', u), 'Coffee Subscription');
  assert.equal(pageName('SAVE 20% OFF DIGITAL GIFT CARDS FOR ALL', u), 'Save 20% off digital gift cards for all');
  assert.equal(pageName('About us – Brand', u), 'About us');
  assert.equal(pageName('', u), 'Store locator');
  assert.equal(pageName('/pages/store-locator', u), 'Store locator', 'a title that is only the path');
  assert.equal(pageName('UX', u), 'UX', 'a short acronym stays');
});
