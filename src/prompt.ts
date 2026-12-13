import { answerOf, hasSections, type AppNode, type MapDoc } from './model.ts';
import { platformOf } from './platforms.ts';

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

  const one = (s: string) => s.replace(/\s+/g, ' ').trim();
  const name = (id: string) => { const n = byId.get(id); return n && (n.type === 'step' || n.type === 'decision') ? one(n.data.label) : id; };
  const leadsTo = (id: string) => doc.edges.filter((e) => e.source === id && byId.has(e.target) && !e.data?.dashed)
    .map((e) => `${name(e.target)}${answerOf(e.label) ? ` (if ${answerOf(e.label)})` : typeof e.label === 'string' && e.label ? ` (${one(e.label)})` : ''}`);
  const from = (id: string) => doc.edges.filter((e) => e.target === id && byId.has(e.source)).map((e) => name(e.source));

  const out: string[] = [`Build the pages of "${one(doc.name)}" as one website.`];
  if (doc.description) out.push(one(doc.description));
  if (doc.goal) out.push(`Goal: ${one(doc.goal)}`);
  if (doc.topic) out.push(`Topic and audience: ${one(doc.topic)}`);
  out.push('', '## Pages, in the order visitors reach them');
  pages.forEach((p, i) => {
    if (p.type !== 'step') return;
    out.push('', `### ${i + 1}. ${one(p.data.label)}${p.data.kind === 'form' ? ' (a page with a form)' : ''}`);
    if (p.data.note) out.push(`Purpose: ${one(p.data.note)}`);
    if (p.data.url) out.push(`It is live at ${p.data.url}: keep what works there.`);
    const arrive = from(p.id);
    if (arrive.length) out.push(`Visitors arrive from: ${arrive.join(', ')}`);
    if (p.data.sections?.length) out.push('Sections, top to bottom:', ...p.data.sections.map((s) => `- ${one(s)}`));
    out.push(p.data.body ? `Copy, use it as written:\n${p.data.body.trim()}` : 'Copy: write it to fit the purpose and the sections.');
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
      out.push(`- ${one(n.data.label)} (${n.data.kind}${where ? ` on ${where}` : ''})${n.data.note ? `: ${one(n.data.note)}` : ''}`);
    }
  }
  out.push('', '## How to build it',
    '- One page per entry above, sections in the order given.',
    '- Link each page to the next pages in its journey; where the next step is a booking, payment or form tool, add a clear button for it.',
    '- Ask me before inventing prices, numbers or testimonials.');
  return out.join('\n');
}
