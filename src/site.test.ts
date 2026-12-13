import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { untangle } from './flow.ts';
import { planToSite, rootSections, sanitizeSite, treeOrder, withRootSections, type Site } from './model.ts';

test('sanitize keeps a site in shape: unknown types become custom, bad button targets and unsafe addresses go', () => {
  const site = sanitizeSite({ pages: [
    { id: 'home', title: 'Home', parentId: null, url: 'javascript:alert(1)', sections: [
      { id: 'a', type: 'evil', title: 'Odd block', copy: 'kept' },
      { id: 'b', type: 'cta', title: 'Go', cta: { text: 'Pricing', to: 'pricing' } },
      { id: 'c', type: 'cta', title: 'Out', cta: { text: 'Docs', to: 'javascript:alert(1)' } },
      { id: 'd', type: 'cta', title: 'Lost', cta: { text: 'Ghost', to: 'nope' } },
      { id: 'e', type: 'cta', title: 'Plain web', cta: { text: 'Web', to: 'http://example.com' } },
      { id: 'f', type: 'cta', title: 'Safe web', cta: { text: 'Web', to: 'https://example.com' } },
      { id: 'g', type: 'hero', title: 'No button text', cta: { text: '', to: 'pricing' } },
    ] },
    { id: 'pricing', title: 'Pricing', parentId: 'home', sections: [], style: 'x' },
    { id: 'priv', title: 'Privacy', parentId: 'pricing', utility: 'privacy', sections: [] },
    { id: 'priv2', title: 'Privacy again', parentId: null, utility: 'privacy', sections: [] },
    { id: 'weird', title: 'Weird', parentId: null, utility: 'sitemap', sections: [] },
  ] })!;
  const [home, pricing, priv, weird] = site.pages;
  assert.equal(home.url, undefined);
  assert.deepEqual(home.sections.map((s) => s.type), ['custom', 'cta', 'cta', 'cta', 'cta', 'cta', 'hero']);
  assert.equal(home.sections[0].copy, 'kept');
  assert.deepEqual(home.sections.map((s) => s.cta?.to), [undefined, 'pricing', undefined, undefined, undefined, 'https://example.com', undefined]);
  assert.equal(home.sections[6].cta, undefined, 'a button without text is no button');
  assert.equal('style' in pricing, false);
  assert.equal(priv.parentId, null, 'standard pages hang from nothing');
  assert.equal(site.pages.filter((p) => p.utility === 'privacy').length, 1, 'one privacy page');
  assert.equal(weird.utility, undefined);
  assert.equal(weird.parentId, 'home', 'an extra top page hangs under the root');
});

test('sanitize always leaves one tree under one root, and caps the size', () => {
  const loop = sanitizeSite({ pages: [
    { id: 'a', title: 'A', parentId: null, sections: [] },
    { id: 'b', title: 'B', parentId: 'c', sections: [] },
    { id: 'c', title: 'C', parentId: 'b', sections: [] },
    { id: 'd', title: 'D', parentId: 'd', sections: [] },
  ] })!;
  assert.deepEqual(treeOrder(loop).map((t) => t.page.id).sort(), ['a', 'b', 'c', 'd'], 'every page is reachable from the root');
  const big = sanitizeSite({ pages: Array.from({ length: 70 }, (_, i) => ({ id: `p${i}`, title: `P${i}`, parentId: i ? 'p0' : null,
    sections: Array.from({ length: 50 }, (_, j) => ({ id: `s${j}`, type: 'custom', title: `S${j}` })) })) })!;
  assert.equal(big.pages.length, 60);
  assert.equal(big.pages[0].sections.length, 40);
  assert.equal(sanitizeSite({ pages: [{ id: 'x', title: 'Only privacy', parentId: null, utility: 'privacy', sections: [] }] }), undefined, 'no page to stand for the card, no site');
  assert.equal(sanitizeSite('nonsense'), undefined);
});

test('tree order reads a page, then the pages under it, with their depth', () => {
  const site: Site = { pages: [
    { id: 'home', title: 'Home', parentId: null, sections: [] },
    { id: 'blog', title: 'Blog', parentId: 'home', sections: [] },
    { id: 'about', title: 'About', parentId: 'home', sections: [] },
    { id: 'post', title: 'Post', parentId: 'blog', sections: [] },
    { id: 'tos', title: 'Terms', parentId: null, utility: 'terms', sections: [] },
  ] };
  assert.deepEqual(treeOrder(site).map((t) => `${t.depth}${t.page.id}`), ['0home', '1blog', '2post', '1about']);
});

test('every template page opens with typed sections, and saved templates still need no untangling', () => {
  for (const t of TEMPLATES) {
    const doc = t.build();
    assert.deepEqual(untangle(doc.nodes), doc.nodes, `${t.id}: a clean template moved`);
    for (const n of doc.nodes) {
      if (n.type !== 'step' || !n.data.site) continue;
      assert.equal(sanitizeSite(n.data.site)!.pages.length, 1, `${t.id}/${n.id}: one page`);
      assert.ok(rootSections(n.data).every((s) => s.title && s.type), `${t.id}/${n.id}: untyped section`);
    }
  }
  const touch = TEMPLATES.find((t) => t.id === 'touch')!.build();
  const site = touch.nodes.find((n) => n.id === 'ws');
  assert.ok(site?.type === 'step');
  assert.deepEqual(rootSections(site.data).map((s) => s.type), ['hero', 'custom', 'steps', 'stats', 'team', 'cta']);
});

test('a planned site finds parents by title or id, keeps standard pages, and the root keeps its address', () => {
  const prev = sanitizeSite({ pages: [
    { id: 'home', title: 'Home', parentId: null, url: 'https://example.com', sections: [] },
    { id: 'tos', title: 'Terms', parentId: null, utility: 'terms', sections: [] },
  ] });
  const site = planToSite([
    { id: 'home', title: 'Home', parent: '', sections: [{ type: 'hero', title: 'Promise', copy: 'Words' }] },
    { title: 'Services', parent: 'home', sections: [{ type: 'nonsense', title: 'What we do' }] },
    { title: 'Web design', parent: 'Services', sections: [] },
  ], prev)!;
  assert.deepEqual(treeOrder(site).map((t) => `${t.depth}${t.page.title}`), ['0Home', '1Services', '2Web design']);
  assert.equal(site.pages[0].url, 'https://example.com');
  assert.equal(site.pages[0].sections[0].copy, 'Words');
  assert.equal(site.pages[1].sections[0].type, 'custom');
  assert.ok(site.pages.some((p) => p.utility === 'terms'));
  // Replacing only the root's sections leaves the other pages alone.
  const again = withRootSections(site, 'Home', [{ type: 'faq', title: 'Questions' }])!;
  assert.deepEqual(again.pages.map((p) => p.title), site.pages.map((p) => p.title));
  assert.deepEqual(rootSections({ label: 'Home', kind: 'page', color: 'yellow', site: again }).map((s) => s.type), ['faq']);
});
