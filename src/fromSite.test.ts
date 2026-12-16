import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteMap, proofLine, tickedFirst, SITE_PAGES, pageName, strategyPrompt, markProposed, originOf, swapOrigin, keepBrief, readBrief, compareSites, NO_BRIEF, type Brief } from './fromSite.ts';
import { notesOn, sizeOf } from './flow.ts';
import { sanitize, type AppNode, type MapDoc, type StepNode } from './model.ts';
import { toDoc } from './studio.ts';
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

test('measurement held back for cookie consent says so wherever it is named, and a Google tag or a script is named as such', () => {
  const held = f('ga4', 'data', 'Google Analytics 4', 'inline script, loads after cookie consent (iubenda): gtag(\'config\', \'G-ABC', SITE, { platform: 'googleanalytics' });
  const own = f('ga4', 'data', 'Google Analytics 4', 'script file, the site\'s own code, loads after cookie consent: "G-Y83VHP2GQ5" … googletagmanager.com/gtag/js', `${SITE}assets/index-abc.js`, { platform: 'googleanalytics' });
  const gt = f('gtag-GT-TNFZ2NG5', 'data', 'Google tag container GT-TNFZ2NG5', 'script src: googletagmanager.com/gtag/js?id=GT-TNFZ2NG5');
  const inGt = f('ga4', 'data', 'Google Analytics 4', 'script file: "vtp_instanceDestinationId":"G-EEX80MK213', 'https://www.googletagmanager.com/gtag/js?id=GT-TNFZ2NG5', { platform: 'googleanalytics' });
  const fires = (x: Finding) => steps(siteMap({ ...SCAN, findings: [x] }, [x.id], 'mine').nodes).find((n) => n.id === 'home')!.data.fires;
  assert.deepEqual(fires(held), ['Google Analytics 4, after cookie consent'], 'never said to fire on every visit');
  assert.deepEqual(fires(gt), ['Google tag container GT-TNFZ2NG5']);
  assert.match(siteMap({ ...SCAN, findings: [own] }, ['ga4'], 'mine').description!, /Measured: Google Analytics 4, after cookie consent \(in the script \/assets\/index-abc\.js\)\./);
  assert.equal(proofLine(own, SITE), 'Found: Google Analytics 4 in the script /assets/index-abc.js');
  assert.equal(proofLine(inGt, SITE), 'Found: Google Analytics 4 in the Google tag GT-TNFZ2NG5');
  assert.match(strategyPrompt({ ...SCAN, findings: [held] }, ['ga4'], 'mine'), /\n- Google Analytics 4, after cookie consent, the home page\n/);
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

// ---------- Draw a strategy with Claude ----------
test('the strategy prompt holds the site, whose it is, every ticked finding with its proof, the pages, questions and limits', () => {
  const scan: Scan = { ...SCAN, pages: [{ url: SITE, title: 'Acme', summary: 'Headline: Coffee by post' }, { url: `${SITE}contact`, title: 'Contact' }], limits: ['https://www.acme.example/: the page is built in the browser, so it was opened in a browser on this computer.'] };
  const p = strategyPrompt(scan, ['instagram', 'calendly', 'ga4'], 'mine');
  assert.match(p, /full funnel strategy for https:\/\/www\.acme\.example\/, the person's own business/);
  assert.match(p, /Name the map "acme\.example strategy"/);
  assert.match(p, /- Instagram profile \[channels\]\. Proof: link: https:\/\/www\.instagram\.com\/acme\/\. Card: "Linked from the home page \(seen on 2 pages\)"/);
  assert.match(p, /- Calendly booking \[capture\]\. Proof: link: https:\/\/calendly\.com\/acme\/intro\. Card: "Linked from \/contact"/);
  assert.doesNotMatch(p.split('Measured on the site')[0], /Meta pixel|WhatsApp/, 'what was not ticked is not sent');
  assert.match(p, /never a card[^\n]*\n- Google Analytics 4, the Tag Manager container GTM-AB12/);
  assert.match(p, /- \/ "Acme": Headline: Coffee by post\n- \/contact "Contact"/);
  for (const q of scan.questions) assert.ok(p.includes(`- ${q}`), q);
  assert.ok(p.includes(`- ${scan.limits[0]}`));
  assert.match(p, /start its description with "Proposed: " and say why/);
  assert.match(p, /Never invent numbers, prices, results, testimonials/);
  const rival = strategyPrompt(scan, [], 'competitor');
  assert.match(rival, /strategy of a competitor, https:\/\/www\.acme\.example\/.*what they appear to run, and the gaps/);
  assert.match(rival, /Name the map "Competitor: acme\.example strategy"/);
  assert.match(rival, /Card:[^\n]*\n|- nothing was ticked/);
});

test('the strategy map: a step with no proof the scan holds says Proposed, a measurement card is removed and its arrows joined', () => {
  const st = (id: string, label: string, note?: string, platform?: string): StepNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label, kind: 'page', color: 'gray', note, platform } });
  const edge = (s: string, t: string) => ({ id: `${s}-${t}`, source: s, target: t });
  const drawn = {
    version: 1 as const, name: 'Whatever Claude said', description: 'A funnel.',
    nodes: [
      st('ig', 'Instagram', 'Linked from the home page, where people find the brand.', 'instagram'),
      st('cal', 'Book a call', 'Linked from /contact'),
      st('home', 'Home page', 'Found: the home page, https://www.acme.example/'),
      st('p1', 'Contact us', 'Found: /p1 on the site'),
      st('ga', 'Google Analytics', 'Tracks visits.', 'googleanalytics'),
      st('gtm', 'Google Tag Manager', 'Loads the tags.'),
      st('mail', 'Welcome email', 'Proposed: nothing on the site follows up a booking.'),
      st('ads', 'Meta ads', 'Retarget visitors who did not book.', 'meta'),
      st('fake', 'Pinterest', 'Found: Pinterest profile on the home page', 'pinterest'),
      st('blank', 'Goal'),
      { id: 'n1', type: 'note' as const, position: { x: 0, y: 0 }, width: 200, height: 80, data: { text: 'mine', color: 'sky' as const } },
    ],
    edges: [edge('ig', 'home'), edge('home', 'ga'), edge('ga', 'gtm'), edge('gtm', 'cal'), edge('cal', 'mail'), edge('mail', 'blank')],
  } as unknown as MapDoc;
  const d = markProposed(drawn, SCAN, ['instagram', 'calendly', 'ga4', 'gtm-GTM-AB12'], 'mine');
  const by = new Map(steps(d.nodes).map((n) => [n.id, n.data.note]));
  assert.equal(by.get('ig'), 'Linked from the home page, where people find the brand.', 'a proof kept, even with more words after it');
  assert.equal(by.get('cal'), 'Linked from /contact');
  assert.equal(by.get('home'), 'Found: the home page, https://www.acme.example/');
  assert.equal(by.get('p1'), 'Found: /p1 on the site');
  assert.equal(by.get('mail'), 'Proposed: nothing on the site follows up a booking.');
  assert.equal(by.get('ads'), 'Proposed: Retarget visitors who did not book.');
  assert.equal(by.get('fake'), 'Proposed: Found: Pinterest profile on the home page', '"Found" with no proof in the scan is a proposal');
  assert.equal(by.get('blank'), 'Proposed: not on the site.');
  assert.ok(!by.has('ga') && !by.has('gtm'), 'measured on the site: no card');
  assert.deepEqual(d.edges.map((e) => `${e.source}>${e.target}`).sort(), ['cal>mail', 'home>cal', 'ig>home', 'mail>blank'], 'the journey stays in one piece');
  assert.ok(d.nodes.some((n) => n.id === 'n1'), 'a note stays');
  assert.deepEqual(d.nodes.filter((n) => n.type === 'note' && n.id !== 'n1').map((n) => (n.data as { text: string }).text), SCAN.questions, 'the questions are notes on a strategy map too');
  assert.equal(d.name, 'acme.example strategy');
  assert.match(d.description!, /^Drawn by Claude from a scan of acme\.example\. .*"Proposed:" is Claude's proposal, not seen on the site\. A funnel\.$/);
  for (const n of steps(d.nodes)) assert.match(n.data.note ?? '', /^(Found: |Linked from |Proposed: )/, n.id);
  assert.equal(markProposed(drawn, SCAN, [], 'competitor').name, 'Competitor: acme.example strategy');
  assert.equal(new Map(steps(markProposed(drawn, SCAN, [], 'mine').nodes).map((n) => [n.id, n.data.note])).get('ig'), 'Proposed: Linked from the home page, where people find the brand.', 'an unticked finding is no proof');
});

test('originOf reads where a card comes from: the proof lines are found, "Proposed:" is proposed, anything else is neither', () => {
  assert.equal(originOf('Found: /blog on the site, the articles'), 'found');
  assert.equal(originOf('Linked from the home page: the booking'), 'found');
  assert.equal(originOf('Proposed: an email after the form'), 'proposed');
  assert.equal(originOf('Said: a welcome email goes out'), 'said');
  assert.equal(originOf('Founder story on the about page'), undefined);
  assert.equal(originOf(undefined), undefined);
});

// ---------- The brief ----------
const BRIEF: Brief = {
  goal: 'Booked discovery calls', offer: 'Coffee subscription, 25 euros a month', audience: 'Office managers in Milan', budget: '', time: '3 hours',
  answers: { [SCAN.questions[1]]: 'Referrals, mostly.', 'A question no longer asked?': 'Old answer' }, rivals: [],
};

test('the strategy prompt builds on the brief: the fields said, the answers, and only unanswered questions left open', () => {
  const p = strategyPrompt(SCAN, ['instagram'], 'mine', BRIEF);
  assert.match(p, /What the person says about the business \(build on it; never contradict it; a field left empty is unknown, never guess it\):\n- Goal: Booked discovery calls\n- Offer and price: Coffee subscription, 25 euros a month\n- Audience: Office managers in Milan\n- Time each week: 3 hours\n\n/);
  assert.doesNotMatch(p, /Ad budget per month:/, 'a field left empty is not said');
  assert.ok(p.includes(`Answers to what the site cannot show (from the person):\n- ${SCAN.questions[1]} Answer: Referrals, mostly.\n`));
  assert.doesNotMatch(p, /Old answer/, 'an answer to a question not asked is not sent');
  const open = p.split('What the website cannot show')[1].split('What the read could not see')[0];
  assert.ok(open.includes(SCAN.questions[0]) && !open.includes(SCAN.questions[1]), 'an answered question is no longer open');
  assert.match(p, /No ad budget given: propose no paid channel, unless the person says they run or want one/);
  assert.match(p, /Use only the numbers the person gave; invent no other/);
  assert.match(p, /A step the person's brief or answers say already exists is not proved by the site either: start its description with "Said: " and a few words of what they said/);
  assert.match(strategyPrompt(SCAN, [], 'competitor', BRIEF), /What the person says about their own business, the one competing with this site/);
});

test('an empty brief leaves the strategy prompt as it was', () => {
  const before = strategyPrompt(SCAN, ['instagram', 'calendly'], 'mine');
  assert.equal(strategyPrompt(SCAN, ['instagram', 'calendly'], 'mine', { ...NO_BRIEF, goal: '  ', answers: { [SCAN.questions[0]]: ' ' } }), before);
  assert.doesNotMatch(before, /What the person says|Answers to what|No ad budget/);
  for (const q of SCAN.questions) assert.ok(before.includes(`- ${q}`), q);
});

test('the strategy map takes the brief: goal, audience, one note "The brief", and notes only for unanswered questions', () => {
  const drawn: MapDoc = { version: 1, name: 'x', plan: { days: 30 }, nodes: [{ id: 'a', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Home', kind: 'page', color: 'gray', note: 'Found: the home page' } }], edges: [] };
  const d = markProposed(drawn, SCAN, [], 'mine', BRIEF);
  assert.equal(d.goal, 'Booked discovery calls');
  assert.deepEqual(d.plan, { days: 30, audience: 'Office managers in Milan' }, 'the rest of the plan is kept');
  const notes = d.nodes.filter((n) => n.type === 'note');
  assert.deepEqual(notes.map((n) => n.id), ['brief', 'q2']);
  assert.equal(notes[0].data.text, ['The brief', 'Goal: Booked discovery calls', 'Offer and price: Coffee subscription, 25 euros a month', 'Audience: Office managers in Milan', 'Time each week: 3 hours', `${SCAN.questions[1]} Referrals, mostly.`].join('\n'));
  assert.equal(notes[1].data.text, SCAN.questions[0]);
  assert.ok(notes[1].position.y >= notes[0].position.y + (notes[0].height ?? 0), 'the brief sits above the questions, in their column');
  assert.equal(notesOn(d.nodes).size, 0, 'no note belongs to a card');
  // Nothing said: no goal, no audience, no brief note, every question a note.
  const bare = markProposed(drawn, SCAN, [], 'mine', NO_BRIEF);
  assert.deepEqual([bare.goal, bare.plan], [undefined, { days: 30 }]);
  assert.deepEqual(bare.nodes.filter((n) => n.type === 'note').map((n) => n.data.text), SCAN.questions);
});

test('a brief is kept per site and read back with answers only for the questions asked again', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  keepBrief(storage, 'https://www.acme.example/pricing', BRIEF);
  assert.deepEqual([...store.keys()], ['sitemap-studio:brief:acme.example']);
  assert.deepEqual(readBrief(storage, SITE, SCAN.questions), { ...BRIEF, answers: { [SCAN.questions[1]]: 'Referrals, mostly.' } });
  assert.deepEqual(readBrief(storage, 'https://other.example/', SCAN.questions), NO_BRIEF, 'another site starts empty');
  store.set('sitemap-studio:brief:acme.example', '{broken');
  assert.deepEqual(readBrief(storage, SITE, SCAN.questions), NO_BRIEF, 'a broken record starts empty');
});

test('Said: the prompt asks for it only with a brief, and an empty brief turns a "Said:" step into a proposal', () => {
  assert.doesNotMatch(strategyPrompt(SCAN, ['instagram'], 'mine'), /Said: /, 'nothing told: no Said rule');
  assert.match(strategyPrompt(SCAN, [], 'mine', { ...NO_BRIEF, answers: { [SCAN.questions[0]]: 'Yes, every week.' } }), /start its description with "Said: "/, 'an answer alone is enough');
  const st = (id: string, note: string): StepNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind: 'email', color: 'gray', note } });
  const drawn: MapDoc = { version: 1, name: 'x', nodes: [st('mail', 'Said: a welcome email goes out'), st('ads', 'Proposed: retarget visitors')], edges: [] };
  const notesOf = (d: MapDoc) => new Map(steps(d.nodes).map((n) => [n.id, n.data.note]));
  assert.equal(notesOf(markProposed(drawn, SCAN, [], 'mine', BRIEF)).get('mail'), 'Said: a welcome email goes out', 'a brief: Said is kept');
  assert.equal(notesOf(markProposed(drawn, SCAN, [], 'mine', NO_BRIEF)).get('mail'), 'Proposed: a welcome email goes out', 'nothing told: a proposal');
  assert.equal(notesOf(markProposed(drawn, SCAN, [], 'mine', { ...NO_BRIEF, goal: ' ' })).get('mail'), 'Proposed: a welcome email goes out', 'blank fields tell nothing');
  assert.match(markProposed(drawn, SCAN, [], 'mine').description!, /"Said:" is a step the person says exists, not seen on the site/);
});

test('swapOrigin: "It exists" makes a proposal Said, "Back to proposed" undoes it, any other description is left alone', () => {
  assert.equal(swapOrigin('Proposed: a welcome email', 'said'), 'Said: a welcome email');
  assert.equal(swapOrigin('Said: a welcome email', 'proposed'), 'Proposed: a welcome email');
  for (const n of ['Found: the home page', 'Linked from /contact', 'A plain note', '', undefined]) {
    assert.equal(swapOrigin(n, 'said'), n);
    assert.equal(swapOrigin(n, 'proposed'), n);
  }
  assert.equal(swapOrigin('Said: x', 'said'), 'Said: x', 'already Said');
  assert.equal(swapOrigin('Proposed: x', 'proposed'), 'Proposed: x', 'already Proposed');
});

// ---------- Client mode: compare with competitors ----------
const RIVAL_A: Scan = {
  site: 'https://rival-a.example/', pages: [{ url: 'https://rival-a.example/', title: 'A' }, { url: 'https://rival-a.example/pricing', title: 'Pricing' }], questions: [], limits: [],
  findings: [
    f('instagram', 'social', 'Instagram profile', 'link: https://www.instagram.com/a/', 'https://rival-a.example/', { platform: 'instagram' }),
    f('tiktok-pixel', 'ad', 'TikTok pixel (TikTok ads)', 'inline script: ttq.load(\'X\')', 'https://rival-a.example/', { platform: 'tiktok' }),
    f('gtm-GTM-ZZ99', 'data', 'Google Tag Manager container GTM-ZZ99', 'inline script: "GTM-ZZ99"', 'https://rival-a.example/'),
  ],
};
const RIVAL_B: Scan = { ...RIVAL_A, site: 'https://www.rival-b.example/', pages: [], findings: [RIVAL_A.findings[1], f('intercom', 'message', 'Intercom chat', 'script src: https://widget.intercom.io/x', 'https://www.rival-b.example/')] };

test('compareSites: what only the competitors have (and who), what only this site has, what both have', () => {
  const c = compareSites(SCAN, ['instagram', 'calendly'], [RIVAL_A, RIVAL_B]);
  assert.deepEqual(c.onlyThem, ['TikTok pixel (rival-a.example, rival-b.example)', 'Intercom chat (rival-b.example)']);
  assert.deepEqual(c.onlyYou, ['Google Analytics 4', 'Calendly booking'], 'what is measured counts though unticked; what is unticked does not');
  assert.deepEqual(c.both, ['Instagram profile', 'Google Tag Manager container'], 'two containers with different ids are the same thing');
});

test('client mode: the prompt is for the client, lists the competitors, and asks proposals to name them', () => {
  const p = strategyPrompt(SCAN, ['instagram'], 'client', BRIEF, [RIVAL_A]);
  assert.match(p, /the business of the person's client, from what its website proves.*The client will read the map/);
  assert.match(p, /What the person says about the client's business/);
  assert.ok(p.includes('- rival-a.example: Instagram profile, TikTok pixel, Google Tag Manager container. Pages: /, /pricing\n'));
  assert.ok(p.includes('Compared with this site:\n- Only they have: TikTok pixel (rival-a.example)\n- Only you have: Google Analytics 4\n- You both have: Instagram profile; Google Tag Manager container\n'));
  assert.match(p, /name the competitor in its reason \(such as "Proposed: rival-a\.example takes bookings on WhatsApp"\)/);
  assert.doesNotMatch(strategyPrompt(SCAN, ['instagram'], 'client', BRIEF), /Competitors|competitor in its reason/, 'no competitors: no comparison');
});

test('client mode: the map gets an orange note of the comparison under the brief, and a competitor proof is no found card here', () => {
  const st = (id: string, note: string): StepNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind: 'social', color: 'gray', note } });
  const drawn: MapDoc = { version: 1, name: 'x', nodes: [st('ig', 'Linked from the home page'), st('tt', 'Found: TikTok pixel (TikTok ads) on the home page')], edges: [] };
  const d = markProposed(drawn, SCAN, ['instagram'], 'client', BRIEF, [RIVAL_A, RIVAL_B]);
  const notes = d.nodes.filter((n) => n.type === 'note');
  assert.deepEqual(notes.map((n) => [n.id, n.data.color]), [['brief', 'amber'], ['compare', 'orange'], ['q3', 'sky']]);
  assert.equal(notes[1].data.text, ['Compared with rival-a.example, rival-b.example', 'Only they have: TikTok pixel (rival-a.example, rival-b.example); Intercom chat (rival-b.example)', 'Only you have: Google Analytics 4', 'You both have: Instagram profile; Google Tag Manager container'].join('\n'));
  assert.equal(steps(d.nodes).find((n) => n.id === 'tt')!.data.note, 'Proposed: Found: TikTok pixel (TikTok ads) on the home page', 'only the competitors carry that tag');
  assert.match(d.description!, /^Drawn by Claude from a scan of acme\.example, compared with rival-a\.example, rival-b\.example\./);
  assert.equal(d.name, 'acme.example strategy', 'a client map is named after the site, as it will be shared');
  assert.equal(markProposed(drawn, SCAN, ['instagram'], 'client', NO_BRIEF, [RIVAL_A]).nodes.find((n) => n.type === 'note')!.id, 'compare', 'no brief: the comparison is on top');
});

test('the brief keeps up to two competitors per site', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  keepBrief(storage, SITE, { ...NO_BRIEF, rivals: ['a.example', 'b.example', 'c.example'] });
  assert.deepEqual(readBrief(storage, SITE, []).rivals, ['a.example', 'b.example']);
  store.set('sitemap-studio:brief:acme.example', '{"rivals":"a.example"}');
  assert.deepEqual(readBrief(storage, SITE, []).rivals, [], 'not a list: none');
});

// ---------- Proposals become a plan ----------
test('the strategy prompt asks a priority for every proposal, within the time and budget when a brief says them', () => {
  assert.match(strategyPrompt(SCAN, [], 'mine'), /Give every "Proposed:" step a "priority": "now" for the few to do first \(what the funnel cannot work without\), "next" for what follows, "later" for what can wait\. Every other step's priority is ""\./);
  assert.match(strategyPrompt(SCAN, [], 'mine', BRIEF), /what the funnel cannot work without, within the time and budget given/);
});

test('a priority stays on a proposal only: a card that is found, or Said with a brief, keeps none', () => {
  const st = (id: string, note: string): StepNode => ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind: 'email', color: 'gray', note, priority: 'now' } });
  const drawn: MapDoc = { version: 1, name: 'x', nodes: [st('home', 'Found: the home page'), st('mail', 'Said: a welcome email goes out'), st('ads', 'Proposed: retarget visitors'), st('bare', 'An email after the form')], edges: [] };
  const turn = (d: MapDoc) => Object.fromEntries(steps(d.nodes).map((n) => [n.id, n.data.priority]));
  assert.deepEqual(turn(markProposed(drawn, SCAN, [], 'mine', BRIEF)), { home: undefined, mail: undefined, ads: 'now', bare: 'now' }, 'a card made a proposal keeps its turn');
  assert.deepEqual(turn(markProposed(drawn, SCAN, [], 'mine')), { home: undefined, mail: 'now', ads: 'now', bare: 'now' }, 'no brief: Said is a proposal again, with its turn');
});

test('a priority comes from Claude and survives a save; anything else is dropped', () => {
  const ai = (priority: string) => ({ name: 'm', description: '', edges: [], nodes: [{ id: 'a', label: 'Retarget', kind: 'ad' as const, description: 'Proposed: x', platform: '', sections: [], automatic: false, fires: [], priority }] });
  const pr = (d: MapDoc) => (d.nodes[0] as StepNode).data.priority;
  assert.equal(pr(toDoc(ai('next'), [])), 'next');
  assert.equal(pr(toDoc(ai(''), [])), undefined);
  assert.equal(pr(toDoc(ai('soon'), [])), undefined);
  const saved = (priority: unknown) => pr(sanitize({ version: 1, name: 'm', nodes: [{ id: 'a', type: 'step', position: { x: 0, y: 0 }, data: { label: 'a', kind: 'ad', color: 'gray', priority } }], edges: [] })!);
  assert.equal(saved('later'), 'later');
  assert.equal(saved('urgent'), undefined);
});
