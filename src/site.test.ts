import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { TAB_UP, addPage, arrange, estimateHeight, planSite, siteBoxes, untangle } from './flow.ts';
import { checkMap } from './health.ts';
import { PROJECT_IDS, buildSite, shownStandard, standardPages } from './library.ts';
import { makeEdge, sanitize, sitePages, treeLinks, unhook, type AppNode, type StepData, type StepNode } from './model.ts';

const page = (id: string, extra: Partial<StepData> = {}, at = { x: 0, y: 0 }): AppNode => ({ id, type: 'step', position: at, data: { label: id, kind: 'page', color: 'yellow', ...extra } });
const doc = (nodes: unknown[], edges: unknown[] = []) => sanitize({ version: 1, name: 'm', nodes, edges });
const data = (d: { nodes: AppNode[] }, id: string) => (d.nodes.find((n) => n.id === id) as StepNode).data;

test('sanitize keeps sections in shape: unknown types become custom, bad button targets and unsafe addresses go', () => {
  const d = doc([
    page('home', { url: 'javascript:alert(1)', site: { standard: [{ id: 'priv', utility: 'privacy', title: 'Privacy', sections: [] }] }, sections: [
      { id: 'a', type: 'evil', title: 'Odd block', copy: 'kept' },
      { id: 'b', type: 'cta', title: 'Go', cta: { text: 'Pricing', to: 'pricing' } },
      { id: 'c', type: 'cta', title: 'Out', cta: { text: 'Docs', to: 'javascript:alert(1)' } },
      { id: 'd', type: 'cta', title: 'Lost', cta: { text: 'Ghost', to: 'nope' } },
      { id: 'e', type: 'cta', title: 'Plain web', cta: { text: 'Web', to: 'http://example.com' } },
      { id: 'f', type: 'cta', title: 'Safe web', cta: { text: 'Web', to: 'https://example.com' } },
      { id: 'g', type: 'hero', title: 'No button text', cta: { text: '', to: 'pricing' } },
      { id: 'h', type: 'cta', title: 'Legal', cta: { text: 'Privacy', to: 'priv' } },
      { id: 'i', type: 'cta', title: 'Elsewhere', cta: { text: 'Other site', to: 'other' } },
    ] } as never),
    { ...page('pricing', { page: { site: 'home', kind: 'pricing' }, sections: [{ id: 'x', type: 'cta', title: 'Back', cta: { text: 'Home', to: 'home' } }] }), style: 'x' },
    page('other'),
  ]);
  const home = data(d, 'home');
  assert.equal(home.url, undefined);
  assert.deepEqual(home.sections!.map((s) => s.type), ['custom', 'cta', 'cta', 'cta', 'cta', 'cta', 'hero', 'cta', 'cta']);
  assert.equal(home.sections![0].copy, 'kept');
  assert.deepEqual(home.sections!.map((s) => s.cta?.to), [undefined, 'pricing', undefined, undefined, undefined, 'https://example.com', undefined, 'priv', undefined],
    'a button goes to a page of its site, a standard page or an https address');
  assert.equal(home.sections![6].cta, undefined, 'a button without text is no button');
  assert.equal(data(d, 'pricing').sections![0].cta!.to, 'home');
  assert.equal('style' in d.nodes[1], false);
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(d))), d, 'and it saves the same way again');
});

test('page links hold or go: a site names a home, parents stay in the site and never loop, only a home has standard pages', () => {
  const d = doc([
    page('home', { site: { project: 'website', industry: 'Bad Slug', standard: [
      { id: 'p1', utility: 'privacy', title: 'Privacy', sections: [] }, { id: 'p2', utility: 'privacy', title: 'Again', sections: [] },
      { id: 'p3', utility: 'sitemap', title: 'Weird', sections: [] },
    ] } } as never),
    page('a', { page: { site: 'home', parent: 'home' } }),
    page('b', { page: { site: 'home', parent: 'c' } }),
    page('c', { page: { site: 'home', parent: 'b' } }),
    page('d', { page: { site: 'home', parent: 'd' } }),
    page('e', { page: { site: 'home', parent: 'a', kind: 'pricing' }, site: { project: 'landing' } }),
    page('nested', { page: { site: 'a' } }),
    page('lost', { page: { site: 'nope', parent: 'a', kind: 'about' } }),
    page('self', { page: { site: 'self' } }),
    page('elsewhere', { page: { site: 'lost2', parent: 'a' } }),
    page('lost2'),
    page('cross', { page: { site: 'lost2', parent: 'a' } }),
  ]);
  const ref = (id: string) => data(d, id).page;
  assert.deepEqual(data(d, 'home').site, { project: 'website', standard: [{ id: 'p1', utility: 'privacy', title: 'Privacy', sections: [] }] }, 'one standard page of each known kind');
  assert.deepEqual(ref('a'), { site: 'home' }, 'a parent that is the home is no parent');
  assert.deepEqual([ref('b'), ref('c'), ref('d')], [{ site: 'home' }, { site: 'home' }, { site: 'home' }], 'looping parents hang from the home');
  assert.deepEqual(ref('e'), { kind: 'pricing', site: 'home', parent: 'a' });
  assert.equal(data(d, 'e').site, undefined, 'a page inside a site carries no site of its own');
  assert.equal(ref('nested'), undefined, 'a page of a site is no home');
  assert.deepEqual(ref('lost'), { kind: 'about' }, 'a lost site leaves the page on its own, with its kind');
  assert.equal(ref('self'), undefined);
  assert.deepEqual(ref('cross'), { site: 'lost2' }, 'a parent from another site is no parent');
  assert.deepEqual(sitePages(d.nodes, 'c').map((p) => `${p.depth}${p.node.id}`), ['0home', '1a', '2e', '1b', '1c', '1d'], 'every page is reachable from the home');
  const many = doc([page('p', { sections: Array.from({ length: 50 }, (_, j) => ({ id: `s${j}`, type: 'custom', title: `S${j}` })) } as never)]);
  assert.equal(data(many, 'p').sections!.length, 40);
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(d))), d);
});

test('the site tree reads a page, then the pages under it; an arrow between two pages hides their tree line', () => {
  const nodes = [
    page('home'), page('blog', { page: { site: 'home' } }), page('about', { page: { site: 'home' } }),
    page('post', { page: { site: 'home', parent: 'blog' } }), page('alone'), { ...page('mail', { page: { site: 'home' } }), data: { label: 'Mail', kind: 'email', color: 'blue', page: { site: 'home' } } } as AppNode,
  ];
  assert.deepEqual(sitePages(nodes, 'post').map((p) => `${p.depth}${p.node.id}`), ['0home', '1blog', '2post', '1about']);
  assert.deepEqual(sitePages(nodes, 'alone').map((p) => p.node.id), ['alone'], 'a page on its own is a site of one');
  assert.deepEqual(sitePages(nodes, 'mail'), [], 'an email is no page, whatever it carries');
  assert.deepEqual(treeLinks(nodes).map((l) => `${l.source}>${l.target}`), ['home>blog', 'home>about', 'blog>post']);
  assert.deepEqual(treeLinks(nodes, [makeEdge({ source: 'post', target: 'blog' })]).map((l) => `${l.source}>${l.target}`), ['home>blog', 'home>about']);
});

test('deleting a page hangs its pages from the page above; deleting a home leaves its pages on their own', () => {
  const nodes = [
    page('home', { site: { project: 'website' } }), page('blog', { page: { site: 'home', kind: 'blog' } }),
    page('post', { page: { site: 'home', parent: 'blog' } }), page('note', { page: { site: 'home', parent: 'post' } }),
  ];
  const [, blog, post] = nodes;
  const noPost = unhook(nodes.filter((n) => n !== post), [post]);
  assert.deepEqual(data({ nodes: noPost }, 'note').page, { site: 'home', parent: 'blog' });
  const noBoth = unhook(nodes.filter((n) => n !== post && n !== blog), [post, blog]);
  assert.deepEqual(data({ nodes: noBoth }, 'note').page, { site: 'home' }, 'two levels gone: it hangs from the home');
  const noHome = unhook(nodes.slice(1), [nodes[0]]);
  assert.deepEqual(noHome.map((n) => (n as StepNode).data.page), [{ kind: 'blog' }, undefined, undefined]);
  assert.deepEqual(noHome.map((n) => sitePages(noHome, n.id).length), [1, 1, 1]);
});

test('every template page opens with typed sections, and saved templates still need no untangling', () => {
  for (const t of TEMPLATES) {
    const d = t.build();
    assert.deepEqual(untangle(d.nodes), d.nodes, `${t.id}: a clean template moved`);
    for (const n of d.nodes) {
      if (n.type !== 'step' || !n.data.sections) continue;
      assert.ok(n.data.sections.every((s) => s.title && s.type), `${t.id}/${n.id}: untyped section`);
    }
  }
  const touch = TEMPLATES.find((t) => t.id === 'touch')!.build();
  assert.deepEqual(data(touch, 'ws').sections!.map((s) => s.type), ['hero', 'custom', 'steps', 'stats', 'team', 'cta']);
});

test('a map saved with a site inside its page card opens with every page as a card', () => {
  const legacy = {
    version: 1, name: 'old', edges: [{ id: 'e1', source: 'ad', target: 'lp' }],
    nodes: [
      { id: 'ad', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Ad', kind: 'ad', color: 'blue' } },
      { id: 'pricing', type: 'step', position: { x: 900, y: 0 }, data: { label: 'Taken id', kind: 'email', color: 'blue' } },
      { id: 'lp', type: 'step', position: { x: 300, y: 100 }, data: { label: 'Landing page', kind: 'page', color: 'yellow', note: 'Where the ad sends people', url: 'https://example.com', site: {
        project: 'landing', industry: 'saas',
        pages: [
          { id: 'home', title: 'Old title', kind: 'landing', parentId: null, goal: 'Get the email', url: 'https://old.example.com', sections: [
            { id: 'a', type: 'hero', title: 'Hero', headline: 'Big', cta: { text: 'See pricing', to: 'pricing' } },
            { id: 'b', type: 'cta', title: 'Done', cta: { text: 'Thanks', to: 'ty' } },
          ] },
          { id: 'pricing', title: 'Pricing', kind: 'pricing', parentId: 'home', goal: 'Show the plans', url: 'https://example.com/pricing', sections: [{ id: 'c', type: 'pricing', title: 'Plans', cta: { text: 'Home', to: 'home' } }] },
          { id: 'ty', title: 'Thank-you page', kind: 'thank-you', parentId: 'pricing', sections: [{ id: 'd', type: 'hero', title: 'Thank you' }] },
          { id: 'priv', title: 'Privacy policy', parentId: null, utility: 'privacy', sections: [{ id: 'e', type: 'cta', title: 'Back', cta: { text: 'Home', to: 'home' } }] },
        ],
      } } },
    ],
  };
  const d = sanitize(legacy);
  assert.deepEqual(d.nodes.map((n) => n.id), ['ad', 'pricing', 'lp', 'pricing-2', 'ty'], 'a page keeps its id when it is free');
  const lp = data(d, 'lp');
  assert.equal(lp.label, 'Landing page');
  assert.equal(lp.note, 'Where the ad sends people. Goal: Get the email');
  assert.equal(lp.url, 'https://example.com', 'the card keeps its own address');
  assert.deepEqual(lp.page, { kind: 'landing' });
  assert.deepEqual(lp.sections!.map((s) => s.cta?.to), ['pricing-2', 'ty'], 'buttons follow the pages to their cards');
  assert.deepEqual(lp.site, { project: 'landing', industry: 'saas', standard: [{ id: 'priv', utility: 'privacy', title: 'Privacy policy', sections: [{ id: 'e', type: 'cta', title: 'Back', cta: { text: 'Home', to: 'lp' } }] }] });
  const pricing = data(d, 'pricing-2');
  assert.deepEqual([pricing.label, pricing.kind, pricing.note, pricing.url], ['Pricing', 'page', 'Show the plans', 'https://example.com/pricing']);
  assert.deepEqual(pricing.page, { kind: 'pricing', site: 'lp' });
  assert.equal(pricing.sections![0].cta!.to, 'lp');
  assert.deepEqual(data(d, 'ty').page, { kind: 'thank-you', site: 'lp', parent: 'pricing-2' });
  assert.deepEqual(sitePages(d.nodes, 'ty').map((p) => `${p.depth}${p.node.data.label}`), ['0Landing page', '1Pricing', '2Thank-you page']);
  const at = (id: string) => d.nodes.find((n) => n.id === id)!.position;
  assert.ok(at('pricing-2').y > at('lp').y && at('ty').y > at('lp').y && at('ty').x > at('pricing-2').x, 'the pages sit in a grid under the home');
  assert.equal(data(d, 'pricing').kind, 'email', 'the card that had the id is untouched');
  assert.deepEqual(d.edges.map((e) => [e.source, e.target]), [['ad', 'lp']]);
  assert.equal(JSON.stringify(d).includes('"pages"'), false, 'the nested shape is gone');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(d))), d, 'and it saves the same way again');
});

test('a planned site lands on the map: kept pages stay put, new ones get free cards, left-out ones go with their arrows', () => {
  const nodes: AppNode[] = [
    page('ad', {}, { x: -330, y: 0 }), page('home', { note: 'The front door', url: 'https://example.com', site: { standard: [{ id: 't', utility: 'terms', title: 'Terms', sections: [] }] } }),
    page('old', { page: { site: 'home' }, comments: [{ id: 'c', text: 'Keep me', at: 1 }] }, { x: 500, y: 500 }), page('gone', { page: { site: 'home' } }, { x: 0, y: 900 }),
    page('about', { label: 'Not in this site' }, { x: 2000, y: 0 }),
  ];
  const edges = [makeEdge({ source: 'ad', target: 'home' }), makeEdge({ source: 'home', target: 'gone' })];
  const out = planSite(nodes, edges, 'old', [
    { title: 'Home', kind: 'home', goal: 'Ignored: the card says it already', sections: [{ type: 'hero', title: 'Promise', copy: 'Words' }] },
    { id: 'old', title: 'Services', parent: 'Home', goal: 'Say what we do', sections: [{ type: 'nonsense', title: 'What we do' }] },
    { title: 'Web design', kind: 'service-detail', parent: 'Services', sections: [] },
    { id: 'about', title: 'About', kind: 'about', parent: 0, sections: [] },
  ])!;
  assert.deepEqual(out.nodes.map((n) => n.id), ['ad', 'home', 'old', 'about', 'service-detail', 'about-2']);
  assert.deepEqual(sitePages(out.nodes, 'home').map((p) => `${p.depth}${p.node.data.label}`), ['0home', '1Services', '2Web design', '1About']);
  const home = data(out, 'home');
  assert.deepEqual([home.note, home.url, home.page, home.sections![0].copy], ['The front door', 'https://example.com', { kind: 'home' }, 'Words']);
  assert.equal(home.site!.standard!.length, 1, 'standard pages stay');
  const kept = data(out, 'old');
  assert.deepEqual([kept.note, kept.comments!.length, kept.sections![0].type], ['Say what we do', 1, 'custom']);
  assert.deepEqual(out.nodes.find((n) => n.id === 'old')!.position, { x: 500, y: 500 });
  assert.deepEqual(out.edges.map((e) => [e.source, e.target]), [['ad', 'home']], 'the arrow to the page that went is gone');
  assert.equal(data(out, 'about').label, 'Not in this site', 'a card of another site is never taken over');
  assert.deepEqual(untangle(out.nodes), out.nodes, 'new cards touch nothing');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify({ version: 1, name: 'm', ...out }))).nodes.map((n) => n.data), out.nodes.map((n) => n.data), 'and it is a valid map');
  assert.equal(planSite(nodes, edges, 'nope', [{ title: 'x', sections: [] }]), null);

  const funnel = planSite([page('lp')], [], 'lp', [{ title: 'Landing', sections: [] }, { title: 'Thank you', kind: 'thank-you', parent: 0, sections: [] }, { title: 'Offer', kind: 'sales', parent: 1, sections: [] }], { chain: true, site: { project: 'lead-magnet' } })!;
  assert.deepEqual(funnel.edges.map((e) => [e.source, e.target]), [['lp', 'thank-you'], ['thank-you', 'sales']], 'a funnel is joined in order');
  assert.equal(data(funnel, 'lp').site!.project, 'lead-magnet');
  const again = planSite(funnel.nodes, funnel.edges, 'lp', [{ title: 'Landing', sections: [] }, { id: 'thank-you', title: 'Thank you', sections: [] }, { id: 'sales', title: 'Offer', sections: [] }], { chain: true })!;
  assert.equal(again.edges.length, 2, 'no second arrow between the same two pages');
  // The home was measured before it had sections: its new page lands under where the card will grow to.
  const [grown, under] = planSite([{ ...page('lp', { note: 'Front door' }), measured: { width: 264, height: 100 } }], [], 'lp', [{ title: 'Landing', sections: [{ title: 'Hero' }] }, { title: 'About', sections: [] }])!.nodes;
  assert.ok(under.position.y >= grown.position.y + estimateHeight(grown) + 30 && estimateHeight(grown) > 100);
});

test('a page added to a site is a card under its parent; a site keeps together when arranged; its pages are not "unconnected"', () => {
  const start: AppNode[] = [page('home'), { id: 'mail', type: 'step', position: { x: 330, y: 0 }, data: { label: 'Email', kind: 'email', color: 'blue' } }];
  let nodes = addPage(start, 'home', 'about', { title: 'About', kind: 'about', sections: [{ title: 'Our team' }] })!;
  nodes = addPage(nodes, 'about', 'team', { title: 'Team' })!;
  nodes = addPage(nodes, 'home', 'contact', { title: 'Contact' })!;
  assert.deepEqual(sitePages(nodes, 'home').map((p) => `${p.depth}${p.node.id}`), ['0home', '1about', '2team', '1contact']);
  assert.deepEqual(data({ nodes }, 'about').sections!.map((s) => s.type), ['team']);
  assert.deepEqual(untangle(nodes), nodes, 'no card lands on another');
  assert.equal(addPage(start, 'mail', 'x', { title: 'x' }), null, 'only a page has pages under it');
  const edges = [makeEdge({ source: 'home', target: 'mail' })];
  for (const dir of ['LR', 'TB'] as const) {
    const at = (id: string) => arrange(nodes, edges, dir).nodes.find((n) => n.id === id)!.position;
    const axis = dir === 'LR' ? 'x' : 'y';
    assert.ok(at('about')[axis] > at('home')[axis] && at('team')[axis] > at('about')[axis] && at('contact')[axis] > at('home')[axis], `${dir}: a page sits after the page it hangs from`);
  }
  const h = checkMap(nodes, edges);
  assert.equal(h.issues.find((i) => i.title.includes('not connected')), undefined);
  assert.ok(checkMap([...nodes, page('alone')], edges).issues.find((i) => i.title.includes('not connected'))!.ids.includes('alone'));
});

test('arranged, a site gets a box of its own: its outline holds its pages and no other card, for every library site in a journey', () => {
  const journey = (): AppNode[] => [
    { id: 'start', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Start', kind: 'start', color: 'green' } },
    { id: 'ad', type: 'step', position: { x: 300, y: 0 }, data: { label: 'Ad', kind: 'ad', color: 'blue', note: 'Where people come from' } },
    page('home', { note: 'The front door' }, { x: 600, y: 0 }),
    { id: 'mail', type: 'step', position: { x: 900, y: 0 }, data: { label: 'Email 1', kind: 'email', color: 'blue' } },
    { id: 'goal', type: 'step', position: { x: 1200, y: 0 }, data: { label: 'Goal', kind: 'goal', color: 'red' } },
  ];
  const arrows = [['start', 'ad'], ['ad', 'home'], ['home', 'mail'], ['mail', 'goal']].map(([source, target]) => makeEdge({ source, target }));
  for (const p of PROJECT_IDS) for (const i of ['general', 'law-firm', 'saas'] as const) for (const dir of ['LR', 'TB'] as const) {
    const built = buildSite(journey(), arrows, 'home', p, i)!;
    const out = arrange(built.nodes, built.edges, dir).nodes;
    const box = (n: AppNode) => ({ l: n.position.x, t: n.position.y, r: n.position.x + 264, b: n.position.y + estimateHeight(n) });
    // The outline, with the name tab that stands 12px over its top edge.
    const [frame] = siteBoxes(out);
    const site = { l: frame.x, r: frame.x + frame.w, t: frame.y - TAB_UP, b: frame.y + frame.h };
    const inside = out.filter((n) => !sitePages(out, 'home').some((x) => x.node.id === n.id)).filter((n) => { const b = box(n); return b.l < site.r && site.l < b.r && b.t < site.b && site.t < b.b; });
    assert.deepEqual(inside.map((n) => n.id), [], `${p}/${i}/${dir}: a card of the journey sits in the site's outline`);
    assert.deepEqual(untangle(out), out, `${p}/${i}/${dir}: cards touch`);
  }
});

test('a card is laid out as tall as it will be: the standard pages are a link at the end of the sections line, not a row of their own', () => {
  const plain = estimateHeight(page('p'));
  const std = { site: { standard: [{ id: 'a', utility: 'privacy' as const, title: 'Privacy', sections: [] }] } };
  const hero = { sections: [{ id: 's', type: 'hero' as const, title: 'Hero' }] };
  assert.ok(estimateHeight(page('p', std)) > plain, 'a home with no sections still has the line, for the link');
  assert.equal(estimateHeight(page('p', { ...std, ...hero })), estimateHeight(page('p', hero)));
});

test('every site has its four standard pages: the one stored where it was edited, else its outline', () => {
  const home = page('home') as StepNode;
  const four = standardPages(home);
  assert.deepEqual(four.map((p) => [p.id, p.utility, p.title]), [
    ['std-not-found', 'not-found', 'Page not found'], ['std-privacy', 'privacy', 'Privacy policy'], ['std-cookies', 'cookies', 'Cookie policy'], ['std-terms', 'terms', 'Terms of use'],
  ]);
  assert.deepEqual(standardPages(home), four, 'an outline is the same every time, so the board can open it and a button can point at it');
  assert.equal(four[0].sections[0].cta?.to, 'home', 'the 404 button goes back to the home');
  assert.ok(four.every((p) => p.sections.length && new Set(p.sections.map((x) => x.id)).size === p.sections.length), 'each has sections, with ids of their own');
  // An edited page is the stored one; the other three are still there.
  const mine = { id: 'priv', utility: 'privacy' as const, title: 'Privacy at Acme', sections: [] };
  const edited = standardPages(page('home', { site: { standard: [mine] } }) as StepNode);
  assert.deepEqual(edited.map((p) => p.id), ['std-not-found', 'priv', 'std-cookies', 'std-terms']);
  assert.equal(edited[1], mine);
  assert.equal(data(doc([page('home')]), 'home').site, undefined, 'nothing is stored until a standard page is edited');
});

test('outside the board the four are listed for a site of two pages or more, or once one was edited: a page on its own lists none', () => {
  assert.deepEqual(shownStandard([page('home')], 'home'), []);
  const two = [page('home'), page('about', { page: { site: 'home' } })];
  assert.deepEqual(shownStandard(two, 'home').map((p) => p.id), ['std-not-found', 'std-privacy', 'std-cookies', 'std-terms']);
  assert.equal(shownStandard(two, 'about').length, 4, 'asked from any page of the site');
  const lone = [page('home', { site: { standard: [{ id: 'priv', utility: 'privacy', title: 'Privacy', sections: [] }] } })];
  assert.deepEqual(shownStandard(lone, 'home').map((p) => p.id), ['std-not-found', 'priv', 'std-cookies', 'std-terms']);
  assert.deepEqual(shownStandard(two, 'nope'), []);
});

test('a button can go to a standard page nobody edited yet; an id that names no page of the site is dropped', () => {
  const to = (id: string) => ({ id, type: 'cta' as const, title: id, cta: { text: 'Go', to: id } });
  const d = doc([
    page('home', { sections: [to('std-privacy'), to('std-terms'), to('std-sitemap')], site: { standard: [{ id: 'tos', utility: 'terms', title: 'Terms', sections: [to('std-cookies')] }] } }),
    page('about', { page: { site: 'home' }, sections: [to('std-not-found'), to('tos')] }),
  ]);
  assert.deepEqual(data(d, 'home').sections!.map((x) => x.cta?.to), ['std-privacy', undefined, undefined], 'terms was edited: it answers to its own id; "sitemap" is no standard page');
  assert.deepEqual(data(d, 'about').sections!.map((x) => x.cta?.to), ['std-not-found', 'tos']);
  assert.equal(data(d, 'home').site!.standard![0].sections[0].cta?.to, 'std-cookies');
});
