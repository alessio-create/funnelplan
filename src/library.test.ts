import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INDUSTRY_IDS, PAGE_KINDS, PROJECTS, PROJECT_IDS, SECTION_ADVICE, blueprint, buildSite, libraryBrief, nextKinds, type PageKindId } from './library.ts';
import { SECTION_TYPES, sanitize, sitePages, toSections, type AppNode, type StepData } from './model.ts';
import { untangle } from './flow.ts';
import { checkMap } from './health.ts';

const kinds = Object.keys(PAGE_KINDS) as PageKindId[];
const card = (extra: Partial<StepData> = {}): AppNode[] => [{ id: 'home', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Card title', kind: 'page', color: 'yellow', ...extra } }];
/** A site from the library on an empty map, with its pages in tree order. */
const build = (p: string, i: string, extra: Partial<StepData> = {}) => {
  const out = buildSite(card(extra), [], 'home', p, i)!;
  return { ...out, pages: sitePages(out.nodes, 'home').map((x) => x.node) };
};

test('every page kind, and every project in every industry, makes cards that come back unchanged from sanitize', () => {
  for (const k of kinds) {
    assert.ok(PAGE_KINDS[k].sections.length >= 2, `${k}: a page arrives with its sections`);
    assert.equal(toSections(PAGE_KINDS[k].sections).length, PAGE_KINDS[k].sections.length, k);
  }
  for (const p of PROJECT_IDS) for (const i of INDUSTRY_IDS) {
    const site = build(p, i);
    const doc = { version: 1 as const, name: 'm', nodes: site.nodes, edges: site.edges };
    assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), JSON.parse(JSON.stringify(doc)), `${p}/${i}`);
    assert.deepEqual(site.pages[0].data.site, { project: p, industry: i });
    assert.equal(site.pages.length, blueprint(p, i).length, `${p}/${i}: every page is a card in the tree`);
    assert.ok(site.pages.every((x) => x.data.sections?.length), `${p}/${i}: no empty page`);
    assert.deepEqual(untangle(site.nodes), site.nodes, `${p}/${i}: no card lands on another`);
  }
});

test('a funnel arrives joined by arrows in the order people meet its pages; a website hangs in its tree only', () => {
  for (const p of PROJECT_IDS) for (const i of INDUSTRY_IDS) {
    const site = build(p, i);
    if (!PROJECTS[p].funnel) { assert.equal(site.edges.length, 0, `${p}/${i}`); continue; }
    const order = blueprint(p, i).map((x) => x.title);
    const label = (id: string) => site.pages.find((n) => n.id === id)!.data.label;
    assert.deepEqual(site.edges.map((e) => `${label(e.source)} > ${label(e.target)}`), order.slice(1).map((t, k) => `${k ? order[k] : 'Card title'} > ${t}`), `${p}/${i}`);
    assert.equal(checkMap(site.nodes, site.edges).issues.find((x) => x.title.includes('not connected')), undefined, `${p}/${i}`);
  }
  const sales = build('sales', 'general');
  assert.deepEqual(sales.edges.map((e) => `${e.source}>${e.target}`), ['home>order', 'order>upsell', 'upsell>thank-you']);
  assert.deepEqual(build('sales', 'law-firm').edges.map((e) => `${e.source}>${e.target}`), ['home>order', 'order>thank-you'], 'a dropped page is bridged');
  // A website lands as a tree: the pages under the home in one row below it, wherever the home stands (off the 10px grid too).
  const web = buildSite([{ ...card()[0], position: { x: 742, y: 3 } }], [], 'home', 'website', 'saas')!;
  const row = sitePages(web.nodes, 'home').filter((x) => x.depth === 1).map((x) => x.node.position);
  assert.equal(row.length, 6);
  assert.equal(new Set(row.map((at) => at.y)).size, 1, 'the pages under the home sit in one row');
  assert.ok(row.every((at) => at.y > 3 && at.x % 10 === 0));
});

test('the site roots at the journey card, keeps standard pages and the home address', () => {
  const site = build('webinar', 'general', { label: 'Spring webinar', url: 'https://example.com', site: { standard: [{ id: 'tos', utility: 'terms', title: 'Terms', sections: [] }] } });
  const home = site.pages[0].data;
  assert.equal(home.label, 'Spring webinar');
  assert.equal(home.page?.kind, 'webinar-registration');
  assert.equal(home.url, 'https://example.com');
  assert.deepEqual(home.site, { project: 'webinar', industry: 'general', standard: [{ id: 'tos', utility: 'terms', title: 'Terms', sections: [] }] });
  // Started again as something else: the old pages go, the card and its standard pages stay.
  const again = buildSite(site.nodes, site.edges, 'confirmation', 'landing', 'general')!;
  assert.deepEqual(sitePages(again.nodes, 'home').map((x) => x.node.data.label), ['Spring webinar', 'Thank-you page']);
  assert.deepEqual(again.edges.map((e) => `${e.source}>${e.target}`), ['home>thank-you']);
  assert.equal((again.nodes[0].data as StepData).site!.standard!.length, 1);
});

test('the law-firm set has no testimonials, before-after or stats, renames services and books a consultation', () => {
  for (const p of PROJECT_IDS) {
    const types = build(p, 'law-firm').pages.flatMap((x) => x.data.sections!.map((s) => s.type));
    for (const banned of ['testimonials', 'before-after', 'stats', 'comparison'] as const) assert.ok(!types.includes(banned), `${p}: ${banned}`);
  }
  const site = build('website', 'law-firm', { label: 'Studio' });
  const titles = site.pages.map((x) => x.data.label);
  assert.ok(titles.includes('Practice areas') && !titles.includes('Services'));
  assert.ok(titles.includes('Lawyer profiles') && titles.includes('Book a consultation'));
  assert.match(libraryBrief(site.pages[0].data.site), /art\. 35/);
  assert.equal(libraryBrief(build('website', 'general').pages[0].data.site), 'Project type: Website.');
});

test('every section type says how to write it and how to show it', () => {
  for (const t of SECTION_TYPES) {
    const a = SECTION_ADVICE[t];
    assert.ok(a.copy.length >= 2 && a.copy.length <= 4 && a.visual.length >= 2 && a.visual.length <= 4, t);
    assert.ok([...a.copy, ...a.visual].every((l) => !/[–—]/.test(l)), `${t}: no long dashes`);
  }
});

test('what follows a page is always a known kind, for any page and project', () => {
  for (const k of [...kinds, undefined, 'something typed']) for (const p of [...PROJECT_IDS, undefined]) {
    const next = nextKinds(k, p);
    assert.ok(next.length && next.every((x) => kinds.includes(x)), `${k}/${p}`);
  }
  assert.equal(nextKinds('sales')[0], 'order');
  assert.equal(nextKinds('quiz')[0], 'results');
});

test('a law-firm site carries no promise, guarantee or upsell in any project type', () => {
  for (const p of PROJECT_IDS) {
    const site = build(p, 'law-firm', { label: 'Studio' });
    const words = JSON.stringify(site.pages);
    for (const bad of ['promise', 'Guarantee', 'One-time offer', 'Your result']) assert.ok(!words.includes(bad), `${p}: "${bad}" in a law-firm site`);
    assert.ok(!site.pages.some((x) => x.data.page?.kind === 'upsell' || x.data.page?.kind === 'downsell'), `${p}: upsell or downsell page`);
  }
});
