import { FIELDS, SECTION_NAMES, UTILITY_NAMES, answerOf, capturesLead, foldNote, isPage, postsOf, sitePages, type AppNode, type MapDoc, type Section, type StepData, type StepNode } from './model.ts';
import { platformOf } from './platforms.ts';
import { shownStandard, standardPages } from './library.ts';

const one = (s: string) => s.replace(/\s+/g, ' ').trim();
/** A step's named fields on one line: Subject "…", Headline "…". */
export const fieldsLine = (d: StepData) => (FIELDS[d.kind] ?? []).filter((f) => d.fields?.[f.key]?.trim()).map((f) => `${f.name} "${one(d.fields![f.key])}"`).join(', ');

/** Sections as lines: type, title, headline, subhead, copy, visual notes, button and where it goes. */
const sectionLines = (list: Section[], ind: string, titleOf: (id: string) => string | undefined) => list.flatMap((s) => {
  const name = SECTION_NAMES[s.type];
  const head = one(s.title).toLowerCase() === name.toLowerCase() ? name : `${name}: ${one(s.title)}`;
  const out = [`${ind}- ${head}`];
  if (s.headline) out.push(`${ind}  Headline: ${one(s.headline)}`);
  if (s.subhead) out.push(`${ind}  Subhead: ${one(s.subhead)}`);
  if (s.copy) out.push(`${ind}  Copy: ${s.copy.trim().replace(/\n+/g, `\n${ind}    `)}`);
  if (s.visual) out.push(`${ind}  Visual: ${one(s.visual)}`);
  if (s.cta) out.push(`${ind}  Button: "${one(s.cta.text)}"${s.cta.to ? ` → ${titleOf(s.cta.to) ? `the ${one(titleOf(s.cta.to)!)} page` : s.cta.to}` : ''}`);
  return out;
});

/**
 * A page's place in its site, read from the cards. Two parts: where it hangs (a page of a site), and, for a site's
 * home, the tree of its pages (each indented under the page it hangs from; every one has its own entry) with the
 * standard pages and their sections. `titleOf` names a button's target: a page of the site or one of its standard pages.
 */
function siteLines(doc: MapDoc, page: StepNode) {
  const site = sitePages(doc.nodes, page.id);
  const home = site[0].node;
  const std = shownStandard(doc.nodes, home.id);
  const titleOf = (id: string) => site.find((p) => p.node.id === id)?.node.data.label ?? standardPages(home).find((p) => p.id === id)?.title;
  const where: string[] = [];
  const tree: string[] = [];
  if (page !== home) {
    const up = site.find((p) => p.node.id === page.data.page?.parent)?.node ?? home;
    where.push(`A page of the website "${one(home.data.label)}"${up !== home ? `, under "${one(up.data.label)}"` : ''}.`);
  } else {
    if (site.length > 1) {
      tree.push('Pages of this website, each indented under the page it hangs from (each has its own entry):');
      for (const { node, depth } of site.slice(1)) tree.push(`${'  '.repeat(depth - 1)}- ${one(node.data.label) || 'Untitled page'}${node.data.page?.kind ? ` (${one(node.data.page.kind)})` : ''}`);
    }
    if (std.length) {
      tree.push('Standard pages of this website:');
      for (const p of std) tree.push(`- ${UTILITY_NAMES[p.utility]}: ${one(p.title)}`, ...sectionLines(p.sections, '  ', titleOf));
    }
  }
  return { where, tree, titleOf };
}

/**
 * The map as a prompt for a vibe-coding tool (Lovable, v0, Bolt, Cursor…): the pages to build in the order
 * visitors reach them, each with its sections and copy, then the rest of the journey as context.
 * null when the map has no page or form to build.
 */
export function toPrompt(doc: MapDoc, order: string[]): string | null {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const pieces = order.map((id) => byId.get(id)).filter((n): n is Extract<AppNode, { type: 'step' | 'decision' }> => n?.type === 'step' || n?.type === 'decision');
  const pages = pieces.filter(isPage);
  if (!pages.length) return null;

  const name = (id: string) => { const n = byId.get(id); return n && (n.type === 'step' || n.type === 'decision') ? one(n.data.label) : id; };
  const leadsTo = (id: string) => doc.edges.filter((e) => e.source === id && byId.has(e.target) && !e.data?.dashed)
    .map((e) => `${name(e.target)}${answerOf(e.label) ? ` (if ${answerOf(e.label)})` : typeof e.label === 'string' && e.label ? ` (${one(e.label)})` : ''}`);
  const from = (id: string) => doc.edges.filter((e) => e.target === id && byId.has(e.source)).map((e) => name(e.source));

  const out: string[] = [`Build the pages of "${one(doc.name)}" as one website.`];
  if (doc.description) out.push(one(doc.description));
  if (doc.goal) out.push(`Goal: ${one(doc.goal)}`);
  // The plan names the audience on its own; without it the topic line stands for both, as it always did.
  if (doc.topic) out.push(`${doc.plan?.audience ? 'Topic' : 'Topic and audience'}: ${one(doc.topic)}`);
  if (doc.plan?.audience) out.push(`Audience: ${one(doc.plan.audience)}`);
  out.push('', '## Pages, in the order visitors reach them');
  const fold = foldNote(doc.nodes, doc.edges); // the map may draw a site folded: every page is still to be built
  if (fold) out.push(fold);
  pages.forEach((p, i) => {
    out.push('', `### ${i + 1}. ${one(p.data.label)}${p.data.kind === 'form' ? ' (a page with a form)' : ''}`);
    if (p.data.note) out.push(`Purpose: ${one(p.data.note)}`);
    if (p.data.url) out.push(`It is live at ${p.data.url}: keep what works there.`);
    const { where, tree, titleOf } = siteLines(doc, p);
    out.push(...where);
    const arrive = from(p.id);
    if (arrive.length) out.push(`Visitors arrive from: ${arrive.join(', ')}`);
    const own = p.data.sections ?? [];
    if (own.length) out.push('Sections, top to bottom:', ...sectionLines(own, '', titleOf));
    if (p.data.body) out.push(`Copy, use it as written:\n${p.data.body.trim()}`);
    else if (!own.some((s) => s.copy || s.headline)) out.push('Copy: write it to fit the purpose and the sections.');
    out.push(...tree);
    if (p.data.fires?.length) out.push('When someone gets here, this is tracked or triggered:', ...p.data.fires.map((f) => `- ${one(f)}`));
    const next = leadsTo(p.id);
    if (next.length) out.push(`Next in the journey: ${next.join(', ')}`);
    if (p.data.todo?.length) out.push('Notes for this page:', ...p.data.todo.map((t) => `- ${one(t)}`));
  });

  const rest = pieces.filter((n) => !pages.some((p) => p.id === n.id));
  if (rest.length) {
    out.push('', '## The rest of the journey (context only, not pages to build)');
    for (const n of rest) {
      if (n.type === 'decision') { out.push(`- Decision "${one(n.data.label)}": ${leadsTo(n.id).join('; ') || 'no answer drawn yet'}`); continue; }
      const where = platformOf(n.data)?.name;
      const f = fieldsLine(n.data);
      out.push(`- ${one(n.data.label)} (${n.data.kind}${where ? ` on ${where}` : ''})${n.data.note ? `: ${one(n.data.note)}` : ''}${f ? `. ${f}` : ''}`);
      // An organic channel's editorial calendar: what goes out when, so the pages can echo it.
      const posts = [...postsOf(n.data)].sort((a, b) => a.date.localeCompare(b.date));
      if (posts.length) out.push('  Its posts, by the day they go out (organic traffic):', ...posts.map((p) => `  - ${p.date}${p.format ? ` ${p.format}` : ''}: ${one(p.title) || '(no title yet)'}${p.status ? ` (${p.status})` : ''}`));
    }
  }
  if (doc.plan?.strategy?.trim()) out.push('', '## The strategy behind it (context only)', doc.plan.strategy.trim());
  const leads = pieces.filter((n) => capturesLead(n)).map((n) => one(n.data.label));
  out.push('', '## How to build it',
    '- One page per entry above, sections in the order given.',
    '- Link each page to the next pages in its journey; where the next step is a booking, payment or form tool, add a clear button for it.',
    ...(leads.length ? [`- People leave their contact at: ${leads.join(', ')}. Save it there: the emails, messages and calls of this journey only go to the people who did.`] : []),
    '- Ask me before inventing prices, numbers or testimonials.');
  return out.join('\n');
}
