import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INDUSTRY_IDS, PAGE_KINDS, PROJECT_IDS, SECTION_ADVICE, blueprint, buildSite, libraryBrief, nextKinds, type PageKindId } from './library.ts';
import { SECTION_TYPES, planToSite, sanitizeSite, siteRoot, treeOrder } from './model.ts';

const kinds = Object.keys(PAGE_KINDS) as PageKindId[];

test('every page kind, and every project in every industry, makes a site that comes back unchanged from sanitize', () => {
  for (const k of kinds) {
    const site = planToSite([{ title: PAGE_KINDS[k].label, kind: k, sections: PAGE_KINDS[k].sections }])!;
    assert.deepEqual(sanitizeSite(site), site, k);
    assert.ok(PAGE_KINDS[k].sections.length >= 2, `${k}: a page arrives with its sections`);
  }
  for (const p of PROJECT_IDS) for (const i of INDUSTRY_IDS) {
    const site = buildSite(p, i, 'Card title')!;
    assert.deepEqual(sanitizeSite(site), site, `${p}/${i}`);
    assert.equal(site.project, p);
    assert.equal(site.industry, i);
    assert.equal(treeOrder(site).length, blueprint(p, i).length, `${p}/${i}: every page hangs in the tree`);
    assert.ok(site.pages.every((x) => x.sections.length), `${p}/${i}: no empty page`);
  }
});

test('the site roots at the journey card, keeps standard pages and the root address', () => {
  const prev = sanitizeSite({ pages: [
    { id: 'home', title: 'Old', parentId: null, url: 'https://example.com', sections: [] },
    { id: 'tos', title: 'Terms', parentId: null, utility: 'terms', sections: [] },
  ] });
  const site = buildSite('webinar', 'general', 'Spring webinar', prev)!;
  const root = siteRoot(site)!;
  assert.equal(root.title, 'Spring webinar');
  assert.equal(root.kind, 'webinar-registration');
  assert.equal(root.url, 'https://example.com');
  assert.ok(site.pages.some((x) => x.utility === 'terms'));
});

test('the law-firm set has no testimonials, before-after or stats, renames services and books a consultation', () => {
  for (const p of PROJECT_IDS) {
    const site = buildSite(p, 'law-firm', 'Studio')!;
    const types = site.pages.flatMap((x) => x.sections.map((s) => s.type));
    for (const banned of ['testimonials', 'before-after', 'stats', 'comparison'] as const) assert.ok(!types.includes(banned), `${p}: ${banned}`);
  }
  const titles = buildSite('website', 'law-firm', 'Studio')!.pages.map((x) => x.title);
  assert.ok(titles.includes('Practice areas') && !titles.includes('Services'));
  assert.ok(titles.includes('Lawyer profiles') && titles.includes('Book a consultation'));
  assert.match(libraryBrief(buildSite('website', 'law-firm', 'Studio')), /art\. 35/);
  assert.equal(libraryBrief(buildSite('website', 'general', 'Home')), 'Project type: Website.');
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
    const site = buildSite(p, 'law-firm', 'Studio');
    if (!site) continue;
    const words = JSON.stringify(site);
    for (const bad of ['promise', 'Guarantee', 'One-time offer', 'Your result']) assert.ok(!words.includes(bad), `${p}: "${bad}" in a law-firm site`);
    assert.ok(!site.pages.some((x) => x.kind === 'upsell' || x.kind === 'downsell'), `${p}: upsell or downsell page`);
  }
});
