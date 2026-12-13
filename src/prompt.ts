import { FIELDS, SECTION_NAMES, UTILITY_NAMES, answerOf, hasSections, treeOrder, type AppNode, type MapDoc, type Section, type Site, type StepData } from './model.ts';
import { platformOf } from './platforms.ts';

const one = (s: string) => s.replace(/\s+/g, ' ').trim();
/** A step's named fields on one line: Subject "…", Headline "…". */
export const fieldsLine = (d: StepData) => (FIELDS[d.kind] ?? []).filter((f) => d.fields?.[f.key]?.trim()).map((f) => `${f.name} "${one(d.fields![f.key])}"`).join(', ');

/**
 * The website behind a page card: the root page's sections, then every other page in tree order (indented under its
 * parent) with its sections, then the standard pages. Each section: type, title, copy, visual notes, button and target.
 * Two parts: the root page's own lines, and the rest of the site, so the page's copy can sit between them.
 */
function siteLines(site?: Site): [string[], string[]] {
  if (!site) return [[], []];
  const titleOf = (id: string) => site.pages.find((p) => p.id === id)?.title;
  const sections = (list: Section[], ind: string) => list.flatMap((s) => {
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
  const [root, ...rest] = treeOrder(site);
  const own: string[] = [];
  const out: string[] = [];
  if (root?.page.goal) own.push(`What this page must get done: ${one(root.page.goal)}`);
  if (root?.page.sections.length) own.push('Sections, top to bottom:', ...sections(root.page.sections, ''));
  if (rest.length) {
    out.push('Other pages of this website, each indented under the page it hangs from:');
    for (const { page, depth } of rest) {
      const ind = '  '.repeat(depth - 1);
      out.push(`${ind}- ${one(page.title) || 'Untitled page'}${page.kind ? ` (${one(page.kind)})` : ''}${page.goal ? `. Goal: ${one(page.goal)}` : ''}${page.url ? `. Live at ${page.url}` : ''}`);
      out.push(...sections(page.sections, `${ind}  `));
    }
  }
  const std = site.pages.filter((p) => p.utility);
  if (std.length) {
    out.push('Standard pages of this website:');
    for (const p of std) out.push(`- ${UTILITY_NAMES[p.utility!]}: ${one(p.title)}`, ...sections(p.sections, '  '));
  }
  return [own, out];
}

const rootSectionsCopy = (site?: Site) => !!site?.pages.some((p) => p.sections.some((s) => s.copy || s.headline));

/**
 * The map as a prompt for a vibe-coding tool (Lovable, v0, Bolt, Cursor…): the pages to build in the order
 * visitors reach them, each with its sections and copy, then the rest of the journey as context.
 * null when the map has no page or form to build.
 */
export function toPrompt(doc: MapDoc, order: string[]): string | null {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const pieces = order.map((id) => byId.get(id)).filter((n): n is Extract<AppNode, { type: 'step' | 'decision' }> => n?.type === 'step' || n?.type === 'decision');
  const pages = pieces.filter((n) => n.type === 'step' && hasSections(n.data.kind));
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
  pages.forEach((p, i) => {
    if (p.type !== 'step') return;
    out.push('', `### ${i + 1}. ${one(p.data.label)}${p.data.kind === 'form' ? ' (a page with a form)' : ''}`);
    if (p.data.note) out.push(`Purpose: ${one(p.data.note)}`);
    if (p.data.url) out.push(`It is live at ${p.data.url}: keep what works there.`);
    const arrive = from(p.id);
    if (arrive.length) out.push(`Visitors arrive from: ${arrive.join(', ')}`);
    const [own, site] = siteLines(p.data.site);
    out.push(...own);
    const hasCopy = rootSectionsCopy(p.data.site);
    if (p.data.body) out.push(`Copy, use it as written:\n${p.data.body.trim()}`);
    else if (!hasCopy) out.push('Copy: write it to fit the purpose and the sections.');
    out.push(...site);
    const next = leadsTo(p.id);
    if (next.length) out.push(`Next in the journey: ${next.join(', ')}`);
    if (p.data.todo?.length) out.push('Notes for this page:', ...p.data.todo.map((t) => `- ${one(t)}`));
  });

  const rest = pieces.filter((n) => !pages.includes(n));
  if (rest.length) {
    out.push('', '## The rest of the journey (context only, not pages to build)');
    for (const n of rest) {
      if (n.type === 'decision') { out.push(`- Decision "${one(n.data.label)}": ${leadsTo(n.id).join('; ') || 'no answer drawn yet'}`); continue; }
      const where = platformOf(n.data)?.name;
      const f = fieldsLine(n.data);
      out.push(`- ${one(n.data.label)} (${n.data.kind}${where ? ` on ${where}` : ''})${n.data.note ? `: ${one(n.data.note)}` : ''}${f ? `. ${f}` : ''}`);
    }
  }
  if (doc.plan?.strategy?.trim()) out.push('', '## The strategy behind it (context only)', doc.plan.strategy.trim());
  out.push('', '## How to build it',
    '- One page per entry above, sections in the order given.',
    '- Link each page to the next pages in its journey; where the next step is a booking, payment or form tool, add a clear button for it.',
    '- Ask me before inventing prices, numbers or testimonials.');
  return out.join('\n');
}
