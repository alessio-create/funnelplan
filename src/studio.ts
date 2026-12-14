import { FIELDS, KIND_COLOR, KIND_KEYS, SECTION_NAMES, SECTION_TYPES, asChannel, compact, guessType, hasSections, makeEdge, sitePages, stepText, toSections, type AppEdge, type AppNode, type Kind, type MapDoc, type Section, type SectionType, type StepData, type StepNode } from './model.ts';
import { POST_FORMATS, addDays, channelName, cleanPosts, ownLabel, planWindow, postsInWindow, trafficOf, type Post } from './model.ts';
import { NICHE_NAMES } from './benchmarks.ts';
import { PLATFORMS, platformById } from './platforms.ts';
import { emailChain, estimateHeight, feedOrder, layout, type PagePlan } from './flow.ts';
import { libraryBrief } from './library.ts';
import { planLines } from './planText.ts';

export class StudioError extends Error {}


// Claude runs on this machine through Claude Code and the person's own Claude subscription,
// via the local endpoint in server/bridge.ts. No API key anywhere.
type Ask = { system: string; prompt: string; schema?: object };

async function ask(req: Ask, signal: AbortSignal, onText: (chunk: string) => void): Promise<{ text: string; structured?: unknown }> {
  let res: Response;
  try {
    res = await fetch('/api/claude', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-sitemap-studio': '1' }, body: JSON.stringify(req), signal,
    });
  } catch (e) {
    if (signal.aborted) throw new StudioError('Stopped.');
    // The real reason: the bar may well show Claude as connected, so "not connected" would be a guess.
    throw new StudioError(`The request to Claude did not go through (${e instanceof Error ? e.message : String(e)}). Is Sitemap Studio still running?`);
  }
  if (!res.ok || !res.body) {
    const why = (await res.text().catch(() => '')).trim().slice(0, 200);
    throw new StudioError(`Claude could not answer (${res.status}${why ? `: ${why}` : ''}). Try again.`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        const ev = JSON.parse(line) as { t?: string; done?: boolean; text?: string; structured?: unknown; error?: string };
        if (ev.t) onText(ev.t);
        if (ev.error) throw new StudioError(ev.error);
        if (ev.done) return { text: ev.text ?? '', structured: ev.structured };
      }
    }
  } catch (e) {
    if (signal.aborted) throw new StudioError('Stopped.');
    throw e instanceof StudioError ? e : new StudioError('The connection to Claude dropped. Try again.');
  }
  if (signal.aborted) throw new StudioError('Stopped.');
  throw new StudioError('Claude ended without an answer. Try again.');
}

/** Whether Claude Code is reachable on this machine. */
/** local: false = no bridge answered (a static, hosted copy); Claude only works when the app runs on your computer. */
export async function claudeStatus(): Promise<{ connected: boolean; version?: string; local: boolean }> {
  try {
    const r = await fetch('/api/claude/status', { headers: { 'x-sitemap-studio': '1' } });
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !type.includes('json')) return { connected: false, local: false };
    return { ...(await r.json()), local: true };
  } catch {
    return { connected: false, local: false };
  }
}


const SECTION_ITEM = {
  type: 'object', additionalProperties: false, required: ['type', 'title'],
  properties: { type: { type: 'string', enum: [...SECTION_TYPES] }, title: { type: 'string' } },
} as const;

const MAP_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'description', 'nodes', 'edges'],
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'label', 'kind', 'description', 'platform', 'sections'],
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          kind: { type: 'string', enum: [...KIND_KEYS, 'decision'] },
          description: { type: 'string' },
          platform: { type: 'string', enum: ['', ...PLATFORMS.map((p) => p.id)] },
          sections: { type: 'array', items: SECTION_ITEM },
        },
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['source', 'target', 'label', 'dashed'],
        properties: {
          source: { type: 'string' },
          target: { type: 'string' },
          label: { type: 'string' },
          dashed: { type: 'boolean' },
        },
      },
    },
  },
} as const;

const MAP_SYSTEM = `You design customer-journey and funnel maps for Sitemap Studio, a visual canvas used by marketers and builders.
A map is a set of pieces a person meets on the way to buying, joined by arrows in the order they meet them.
Each node is one touchpoint (an ad, a post, a page, a form, an email, a message, a call, a booking, a payment, a community space, a list, an internal system, a task, a goal) or a yes/no decision (kind "decision", label phrased as a short question).
Rules:
- 8 to 30 nodes. Begin with one "start" node. End at the outcome the strategy is for, as a "goal" node.
- Labels are 2 to 5 words. Each description is one plain sentence saying what happens there.
- A "social", "content" or "ad" piece is a channel, never a single post: one node per channel, labelled with the channel's name alone ("Instagram", "LinkedIn", "YouTube", "Meta", "Google Ads"; not "Instagram reels" or "LinkedIn posts"), with its "platform" set. An ad is paid traffic, social and content are organic: the same platform used both ways is two nodes. Say what the channel is for in its description. The single posts go on the channel's calendar, not on the map: never draw one node per post.
- A decision has exactly two outgoing arrows, labelled "Yes" and "No". Other arrows usually have an empty label.
- Mark arrows that loop back to an earlier step (retargeting, follow-ups, re-engagement) as dashed.
- An email, a message or a call only reaches people who left their contact: on every path to it put a form, a booking, a payment or a thank-you page first. The exception is one that opens the journey, joined to the start alone: a list the person already owns.
- When a piece happens on a named channel or tool, set "platform" to its id (instagram, meta, googleads, google, youtube, tiktok, typeform, calendly, stripe, gmail, whatsapp, and so on from the list). Leave it empty for anything that is not on a specific platform.
- For "page" and "form" pieces, list the page's sections top to bottom in "sections" (3 to 7), each with its type and a short title (such as hero "Hero with the promise", features "What you get", steps "How it works", faq "Questions people ask", cta "Book a call"). Leave it empty for every other piece.
- Write in the language the person used.`;

type AiNode = { id: string; label: string; kind: Kind | 'decision'; description: string; platform?: string; sections?: { type: string; title: string }[] };
/** Claude's sections, whatever came back: only objects with a title count. */
const aiSections = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && typeof x.title === 'string' && x.title.trim()) : []) as { type?: string; title: string }[];
export type AiMap = { name: string; description: string; nodes: AiNode[]; edges: { source: string; target: string; label: string; dashed: boolean }[] };

/** Untrusted model output -> nodes and edges, keeping positions of pieces that already exist. */
export function toDoc(ai: AiMap, keep: AppNode[]): MapDoc {
  const nodesIn = Array.isArray(ai.nodes) ? ai.nodes.slice(0, 60) : [];
  const ids = new Set<string>();
  const clean = nodesIn.filter((n) => typeof n?.id === 'string' && n.id && !ids.has(n.id) && ids.add(n.id));
  const edgesIn = (Array.isArray(ai.edges) ? ai.edges : []).filter((e) => ids.has(e?.source) && ids.has(e?.target));
  const old = new Map(keep.map((n) => [n.id, n]));
  const fresh = layout(
    // Sized like the cards will be, so a map drawn by Claude opens with no card on top of another.
    clean.map((n) => (n.kind === 'decision' ? { id: n.id, w: 132, h: 132 } : {
      id: n.id, w: 264,
      h: estimateHeight({ id: n.id, type: 'step', position: { x: 0, y: 0 }, data: { label: String(n.label ?? ''), kind: n.kind as Kind, color: 'gray', note: String(n.description ?? '') || undefined, sections: toSections(aiSections(n.sections)) } }),
    })),
    edgesIn.map((e) => ({ source: e.source, target: e.target, dashed: !!e.dashed })),
  );
  const anchor = keep.length ? { x: Math.max(...keep.map((n) => n.position.x)) + 320, y: 0 } : { x: 0, y: 0 };

  const nodes: AppNode[] = clean.map((n) => {
    const prev = old.get(n.id);
    const position = prev?.position ?? { x: fresh[n.id].x + anchor.x, y: fresh[n.id].y + anchor.y };
    const label = String(n.label ?? '').slice(0, 200);
    if (n.kind === 'decision') return { id: n.id, type: 'decision', position, data: { label } };
    const kind = (KIND_KEYS as readonly string[]).includes(n.kind) ? n.kind : 'page';
    const prevData = prev?.type === 'step' ? prev.data : undefined;
    return {
      id: n.id, type: 'step', position,
      // A channel Claude still named by its posts is named by its channel here, as a map opened from a file is.
      data: asChannel({
        ...prevData, label, kind, color: prevData?.color ?? KIND_COLOR[kind], note: String(n.description ?? '').slice(0, 400) || undefined,
        platform: platformById(n.platform) ? n.platform : prevData?.platform,
        sections: hasSections(kind) && aiSections(n.sections).length ? toSections(aiSections(n.sections)) : prevData?.sections,
      }),
    };
  });
  // Lanes and sticky notes are the person's own: Claude never sees or removes them.
  const extras = keep.filter((n) => n.type === 'lane' || n.type === 'note');
  const edges: AppEdge[] = edgesIn.map((e, i) => makeEdge({
    id: `ai${i}-${e.source}-${e.target}`, source: e.source, target: e.target,
    sourceHandle: 'r', targetHandle: 'l', label: String(e.label ?? '').slice(0, 40), dashed: !!e.dashed,
  }));
  return { version: 1, name: String(ai.name ?? '').slice(0, 120) || 'Untitled map', description: String(ai.description ?? '').slice(0, 600) || undefined, nodes: [...extras, ...nodes], edges };
}

function mapForPrompt(doc: MapDoc) {
  const order = feedOrder(doc.nodes, doc.edges);
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  return JSON.stringify({
    name: doc.name,
    description: doc.description ?? '',
    goal: doc.goal ?? '',
    topic: doc.topic ?? '',
    nodes: order.map((id) => {
      const n = byId.get(id)!;
      return n.type === 'decision'
        ? { id, label: n.data.label, kind: 'decision', description: '', platform: '', sections: [] }
        : { id, label: (n as StepNode).data.label, kind: (n as StepNode).data.kind, description: (n as StepNode).data.note ?? '', platform: (n as StepNode).data.platform ?? '', sections: ((n as StepNode).data.sections ?? []).map((x) => ({ type: x.type, title: x.title })) };
    }),
    edges: doc.edges.map((e) => ({ source: e.source, target: e.target, label: typeof e.label === 'string' ? e.label : '', dashed: !!e.data?.dashed })),
  });
}


/** The exact request sent to draw or change a map (also used by `npm run try-map`). */
export function mapRequest(prompt: string, current: MapDoc | null): Ask {
  const content = current
    ? `Here is the current map as JSON:\n${mapForPrompt(current)}\n\nChange it as follows, and return the whole updated map. Keep the id of every node you keep.\n\n${prompt}`
    : prompt;
  return { system: MAP_SYSTEM, prompt: content, schema: MAP_SCHEMA };
}

/** Claude's answer to a map request: the structured output, else the JSON inside the text. */
export function parseMap(out: { text: string; structured?: unknown }): AiMap {
  if (out.structured && typeof out.structured === 'object') return out.structured as AiMap;
  const t = out.text.replace(/```(?:json)?/g, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  try { return JSON.parse(t.slice(a, b + 1)); } catch { throw new StudioError('Claude returned something that is not a map. Try again.'); }
}

/** Draw a new map from a description, or change the current one when `current` is given. */
export async function drawMap(prompt: string, current: MapDoc | null, signal: AbortSignal, onProgress: (chars: number) => void): Promise<MapDoc> {
  let chars = 0;
  const out = await ask(mapRequest(prompt, current), signal, (t) => { chars += t.length; onProgress(chars); });
  const doc = toDoc(parseMap(out), current?.nodes ?? []);
  if (!doc.nodes.some((n) => n.type === 'step' || n.type === 'decision')) throw new StudioError('Claude returned an empty map. Try describing it differently.');
  return keepRest(current, doc);
}
/** Claude draws the name, the description, the pieces and the arrows. A change keeps the rest of the open map: its id, goal, topic and plan. */
export const keepRest = (current: MapDoc | null, drawn: MapDoc): MapDoc => (current ? { ...current, ...drawn } : drawn);

const WRITE_SYSTEM = `You write the real content for one piece of a customer-journey map: the email itself, the ad copy, the page outline with its headline, the call script, the post, the form questions, whatever the piece is.
Write the piece ready to use, not advice about it. No preamble, no closing remarks, no markdown headings.
Use short paragraphs. Use "- " for lists. Fit what comes before and after it in the journey.
Write in the language of the map.`;

const TODO_SYSTEM = `You turn one piece of a customer-journey map into exactly three instructions for the person or team who will carry it out.
Each instruction is one short imperative sentence (at most 20 words), concrete and in order: what to set up, what to make, how to check it worked.
Serve the map's goal and topic. No numbering, no preamble. Never invent prices, results or testimonials.
Write in the language of the map.`;
const TODO_SCHEMA = { type: 'object', additionalProperties: false, required: ['todo'], properties: { todo: { type: 'array', items: { type: 'string' } } } };

/** Three instructions to carry one step out, from the map's goal and topic. */
export async function writeTodo(doc: MapDoc, stepId: string, signal: AbortSignal): Promise<string[]> {
  const step = doc.nodes.find((n) => n.id === stepId);
  if (!step || step.type !== 'step') throw new StudioError('Pick a step on the map first.');
  const prompt = [
    `The map:\n${mapForPrompt(doc)}`,
    `The piece: "${step.data.label}" (${step.data.kind}).${step.data.note ? ` What happens here: ${step.data.note}` : ''}`,
    doc.goal ? `Goal of the whole journey: ${doc.goal}` : '',
    doc.topic ? `Topic: ${doc.topic}` : '',
  ].filter(Boolean).join('\n\n');
  const out = await ask({ system: TODO_SYSTEM, prompt, schema: TODO_SCHEMA }, signal, () => {});
  let list: unknown = (out.structured as { todo?: unknown } | undefined)?.todo;
  if (!Array.isArray(list)) { try { list = JSON.parse(out.text.slice(out.text.indexOf('{'), out.text.lastIndexOf('}') + 1)).todo; } catch { list = null; } }
  const clean = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 300)).slice(0, 3) : [];
  if (!clean.length) throw new StudioError('Claude returned no instructions. Try again.');
  return clean;
}

// What Claude writes, per kind: the named lines first, so Keep can put each one in its field.
const FORMAT: Partial<Record<Kind, string>> = {
  email: 'Format: a line "Subject: …" (under 50 characters), a line "Preview: …" (under 90), a blank line, then the email itself.',
  ad: 'Format: a line "Headline: …" (under 40 characters), a line "Button: …" (two or three words, such as Learn more, Sign up, Book now), a blank line, then the primary text.',
};
const SECTION_FORMAT = 'Format: a line "Headline: …", a line "Subhead: …", a line "Button: …" (leave it empty if the block has no button), a blank line, then the body copy of the block.';
const PAGE_FORMAT = 'Format: one block per section, top to bottom. Each block starts with a line "## <id> | <type> | <name>" (keep the id of a section that exists; "new" for one you add, with its type from the list), then the lines "Headline: …", "Subhead: …", "Button: …", a blank line, and the body copy.';
const VARIANTS = 'Write exactly 3 different variants of the whole piece, each in the format above, separated by a line with only ---.';
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/**
 * The request to write one step, or one section of its page (`section`), as Claude sees it: the map, the piece, what the
 * people saw just before and see just after (their fields and words, trimmed), the other emails of a sequence, the page an
 * ad sends people to, the current draft, and the format Keep reads back.
 */
export function writeRequest(doc: MapDoc, stepId: string, instruction: string, opts: { section?: string; variants?: boolean } = {}): Ask {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const step = byId.get(stepId);
  if (!step || step.type !== 'step') throw new StudioError('Pick a step on the map first.');
  const d = step.data;
  const label = (id: string) => { const n = byId.get(id); return n && (n.type === 'step' || n.type === 'decision') ? n.data.label : id; };
  const near = (id: string) => {
    const n = byId.get(id);
    if (n?.type !== 'step') return `- ${label(id)}`;
    const words = stepText(n.data);
    return `- "${n.data.label}" (${n.data.kind})${n.data.note ? `: ${n.data.note}` : ''}${words ? `\n  ${clip(words, 500).replace(/\n/g, '\n  ')}` : ''}`;
  };
  const before = doc.edges.filter((e) => e.target === stepId && byId.has(e.source)).map((e) => near(e.source));
  const after = doc.edges.filter((e) => e.source === stepId && byId.has(e.target)).map((e) => `${e.label ? `(${e.label}) ` : ''}${near(e.target).slice(2)}`).map((x) => `- ${x}`);
  const chain = emailChain(doc.nodes, doc.edges, stepId);
  const sequence = chain.length > 1 ? `This is email ${chain.indexOf(stepId) + 1} of ${chain.length} in a sequence. The others:\n${chain.filter((x) => x !== stepId).map((x) => {
    const e = byId.get(x) as StepNode;
    return `${chain.indexOf(x) + 1}. "${e.data.label}"${e.data.fields?.subject ? `, subject "${e.data.fields.subject}"` : ''}${e.data.body ? `: ${clip(e.data.body.replace(/\s+/g, ' '), 200)}` : ''}`;
  }).join('\n')}` : '';
  const landing = d.kind === 'ad' ? pageAfter(doc, stepId) : null;
  const sec = opts.section ? (d.sections ?? []).find((s) => s.id === opts.section) : undefined;
  if (opts.section && !sec) throw new StudioError('That section is gone. Pick another one.');
  const page = hasSections(d.kind) && !sec;
  const secWords = sec && [sec.headline && `Headline: ${sec.headline}`, sec.subhead && `Subhead: ${sec.subhead}`, sec.cta?.text && `Button: ${sec.cta.text}`, sec.copy].filter(Boolean).join('\n');
  const draft = sec ? secWords : stepText(d);
  const parts = [
    `The map:\n${mapForPrompt(doc)}`,
    sec ? `Write the "${sec.title || SECTION_NAMES[sec.type]}" block (${sec.type}) of the page "${d.label}".${d.note ? ` What the page does: ${d.note}` : ''}`
      : `Write the piece "${d.label}" (${d.kind}).${d.note ? ` What happens here: ${d.note}` : ''}`,
    page ? `Its sections, top to bottom (id | type | name):\n${(d.sections ?? []).map((s) => `${s.id} | ${s.type} | ${s.title}`).join('\n') || '(none yet: plan 3 to 7, types from: ' + SECTION_TYPES.join(', ') + ')'}` : '',
    sec ? `The page's other blocks: ${(d.sections ?? []).filter((s) => s !== sec).map((s) => `${s.title}${s.headline ? ` ("${s.headline}")` : ''}`).join(', ') || 'none'}.` : '',
    before.length ? `Just before it, people see:\n${before.join('\n')}` : '',
    after.length ? `Next they go to:\n${after.join('\n')}` : '',
    sequence,
    landing ? `The ad sends people to the page "${landing.label}"${landing.headline ? `, whose headline is "${landing.headline}"` : ''}: match it.` : '',
    doc.goal ? `Goal of the whole journey: ${doc.goal}` : '',
    doc.topic ? `Topic: ${doc.topic}` : '',
    draft ? `Current draft, to improve:\n${draft}` : '',
    sec ? SECTION_FORMAT : page ? PAGE_FORMAT : FORMAT[d.kind] ?? '',
    opts.variants ? VARIANTS : '',
    instruction ? `Instruction: ${instruction}` : '',
  ].filter(Boolean);
  return { system: WRITE_SYSTEM, prompt: parts.join('\n\n') };
}

/** The first page or form an ad leads to (up to three arrows on), with its first headline. */
function pageAfter(doc: MapDoc, id: string): { label: string; headline?: string } | null {
  let level = [id];
  const seen = new Set(level);
  for (let hop = 0; hop < 3 && level.length; hop++) {
    level = doc.edges.filter((e) => level.includes(e.source) && !seen.has(e.target)).map((e) => e.target);
    level.forEach((x) => seen.add(x));
    for (const x of level) {
      const n = doc.nodes.find((m) => m.id === x);
      if (n?.type === 'step' && hasSections(n.data.kind)) return { label: n.data.label, headline: n.data.sections?.find((s) => s.headline)?.headline };
    }
  }
  return null;
}

/** Three variants come back separated by a line with only ---. */
export const splitVariants = (text: string) => text.split(/^\s*-{3,}\s*$/m).map((x) => x.trim()).filter(Boolean);

/** The named lines at the top of an answer ("Subject: …"), then the rest. */
function head(text: string): { lines: Record<string, string>; rest: string } {
  const lines: Record<string, string> = {};
  const all = text.replace(/^```\w*\n?|```\s*$/g, '').trim().split('\n');
  let i = 0;
  for (; i < all.length; i++) {
    const m = /^\**(subject|preview(?: line)?|headline|subhead|button|cta)\**\s*:\s*(.*)$/i.exec(all[i].trim());
    if (!m) break;
    lines[m[1].toLowerCase().replace(' line', '').replace('cta', 'button')] = m[2].replace(/^["“]|["”]$/g, '').trim();
  }
  let rest = all.slice(i).join('\n').trim();
  rest = rest.replace(/^\**(?:primary text|body)\**\s*:\s*/i, '');
  return { lines, rest };
}
const sectionPatch = (s: Section, text: string): Section => {
  const { lines, rest } = head(text);
  return compact({
    ...s, headline: lines.headline ?? s.headline, subhead: lines.subhead ?? s.subhead, copy: rest || s.copy,
    cta: lines.button !== undefined ? (lines.button ? { ...s.cta, text: lines.button } : s.cta) : s.cta,
  });
};

/**
 * What Keep puts on the step from one of Claude's answers, read against the step as it is now: the named lines go
 * into their fields (or the section's), the rest into the body. A page answer fills each section it names, adding new ones.
 */
export function parseDraft(d: StepData, text: string, section?: string): Partial<StepData> {
  if (section || hasSections(d.kind)) {
    let sections = d.sections ?? [];
    if (section) sections = sections.map((s) => (s.id === section ? sectionPatch(s, text) : s));
    else {
      const blocks = text.split(/^##\s+/m).slice(1);
      if (!blocks.length) return { body: text.trim() };
      for (const b of blocks) {
        const [title, ...rest] = b.split('\n');
        const [id, type, name] = title.split('|').map((x) => x.trim());
        const at = sections.findIndex((s) => s.id === id);
        if (at >= 0) sections = sections.map((s, i) => (i === at ? sectionPatch(s, rest.join('\n')) : s));
        else if (sections.length < 40) {
          const t = (SECTION_TYPES as readonly string[]).includes(type) ? (type as SectionType) : guessType(name ?? type ?? '');
          sections = [...sections, sectionPatch({ id: crypto.randomUUID().slice(0, 8), type: t, title: (name || SECTION_NAMES[t]).slice(0, 120) }, rest.join('\n'))];
        }
      }
    }
    return { sections };
  }
  const keys = (FIELDS[d.kind] ?? []).map((f) => f.key);
  const { lines, rest } = keys.length ? head(text) : { lines: {}, rest: text.trim() };
  const got = Object.fromEntries(keys.filter((k) => lines[k] !== undefined).map((k) => [k, lines[k]]));
  return compact({ body: rest || d.body, fields: Object.keys(got).length ? { ...d.fields, ...got } : d.fields });
}

/** A step's answer shown in the preview: page blocks by their names, not their ids. */
export const previewText = (text: string) => text.replace(/^##\s+[^|\n]*\|[^|\n]*\|\s*(.*)$/gm, '[$1]');

/** Stream Claude's text for one step (or a section of its page) into `onText`. Returns the full text. */
export async function writeStep(doc: MapDoc, stepId: string, instruction: string, signal: AbortSignal, onText: (full: string) => void, opts: { section?: string; variants?: boolean } = {}): Promise<string> {
  let full = '';
  const out = await ask(writeRequest(doc, stepId, instruction, opts), signal, (t) => { full += t; onText(full); });
  if (out.text && out.text !== full) onText(out.text);
  return out.text || full;
}

const SITE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['pages'],
  properties: {
    pages: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['id', 'title', 'kind', 'parent', 'goal', 'sections'],
        properties: {
          id: { type: 'string' }, title: { type: 'string' }, kind: { type: 'string' }, parent: { type: 'string' }, goal: { type: 'string' },
          sections: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false, required: ['type', 'title', 'copy'],
              properties: { type: { type: 'string', enum: [...SECTION_TYPES] }, title: { type: 'string' }, copy: { type: 'string' } },
            },
          },
        },
      },
    },
  },
} as const;

const SITE_SYSTEM = `You plan the website behind one page of a customer-journey map in Sitemap Studio: its pages as a tree and the sections of each page, top to bottom.
Rules:
- The first page is the page the journey card stands for: its "parent" is empty. Every other page names its parent page's id in "parent".
- A single landing page stays one page: only add pages the person asks for or the site clearly needs (about, services, pricing, contact...). At most 12 pages.
- Each page: a short title, a "kind" in one or two words (landing, about, services, pricing, blog, contact...), its goal in one sentence, and 3 to 8 sections.
- Each section: its type, a short title, and its copy: the real words for that block, short and ready to use.
- Never invent prices, numbers, results, client names or testimonials. For a testimonials, stats or pricing section, write copy that says which real ones to add there.
- Do not plan the 404, privacy, cookie or terms pages: the app adds those.
- When the site was started from the library, keep to its project type and industry, and follow any note on the industry's rules.
- Write in the language of the map.`;

/**
 * Claude plans the site a page belongs to: its pages as a tree, sections with their copy. The answer is a plan;
 * `planSite` (flow.ts) lays it on the map, every page a card. Standard pages are kept.
 */
export async function drawSite(doc: MapDoc, stepId: string, prompt: string, signal: AbortSignal): Promise<PagePlan[]> {
  const site = sitePages(doc.nodes, stepId).map((p) => p.node);
  const step = site[0];
  if (!step) throw new StudioError('Pick a page on the map first.');
  const current = site.map((n, i) => ({
    id: n.id, title: n.data.label, kind: n.data.page?.kind ?? '', parent: i ? n.data.page?.parent ?? step.id : '', goal: n.data.note ?? '',
    sections: (n.data.sections ?? []).map((s) => ({ type: s.type, title: s.title, copy: s.copy ?? '' })),
  }));
  const parts = [
    `The map:\n${mapForPrompt(doc)}`,
    `The page this website starts from: "${step.data.label}" (${step.data.kind}).${step.data.note ? ` What happens here: ${step.data.note}` : ''}`,
    doc.goal ? `Goal of the whole journey: ${doc.goal}` : '',
    doc.topic ? `Topic: ${doc.topic}` : '',
    libraryBrief(step.data.site) ? `Started from the library. ${libraryBrief(step.data.site)}` : '',
    current.length > 1 || current[0].sections.length ? `The website as planned so far (keep the ids of the pages you keep):\n${JSON.stringify(current)}` : '',
    `What the person wants: ${prompt}`,
  ].filter(Boolean);
  const out = await ask({ system: SITE_SYSTEM, prompt: parts.join('\n\n'), schema: SITE_SCHEMA }, signal, () => {});
  let plan = (out.structured as { pages?: unknown } | undefined)?.pages;
  if (!Array.isArray(plan)) { try { plan = JSON.parse(out.text.slice(out.text.indexOf('{'), out.text.lastIndexOf('}') + 1)).pages; } catch { plan = null; } }
  const pages = Array.isArray(plan) ? plan.filter((p) => p && typeof p === 'object' && typeof p.title === 'string' && p.title.trim()).slice(0, 60) : [];
  if (!pages.length) throw new StudioError('Claude returned no pages. Try describing the site differently.');
  return pages.map((p) => ({ ...p, sections: aiSections(p.sections) }));
}

// ---------- The editorial calendar: one post written, a window planned ----------
/** What Claude is told for a post or a schedule: the project and what it must reach, who it is for, the channel and where it sends people. */
function channelBrief(doc: MapDoc, step: StepNode): string[] {
  const d = step.data;
  const plan = doc.plan ?? {};
  const next = doc.edges.filter((e) => e.source === step.id && !e.data?.dashed).map((e) => doc.nodes.find((n) => n.id === e.target))
    .flatMap((n) => (n?.type === 'step' || n?.type === 'decision' ? [n.data.label] : []));
  const what = d.note || ownLabel(d);
  return [
    `Project: ${doc.name}${doc.description ? `. ${doc.description}` : ''}`,
    doc.goal ? `Goal of the whole journey: ${doc.goal}` : '',
    plan.target !== undefined ? `Target: ${plan.target} people reach the goal in ${plan.days ?? 30} days` : '',
    doc.topic ? `Topic: ${doc.topic}` : '',
    plan.audience ? `Audience: ${plan.audience}` : '',
    plan.niche && plan.niche !== 'all' ? `Niche: ${NICHE_NAMES[plan.niche]}` : '',
    `The channel: ${channelName(d)}, ${trafficOf(d.kind) === 'Paid' ? 'paid traffic (ads)' : d.kind === 'content' ? 'organic content' : 'organic social'}.${what ? ` What it is for: ${what}` : ''}`,
    next.length ? `From this channel people go to: ${next.join(', ')}.` : '',
    plan.strategy ? `The plan's strategy:\n${clip(plan.strategy, 1500)}` : '',
  ].filter(Boolean);
}

const POST_SYSTEM = `You write one post of an editorial calendar in Sitemap Studio: the caption, the script or the text itself, ready to publish on its channel.
Write the post, not advice about it. No preamble, no closing remarks, no markdown headings. Short paragraphs; "- " for lists.
Fit the channel and the format: a reel, a video or a story is a spoken script, hook first; a carousel is one short line per slide; a thread is numbered posts; an article is the article; an ad is its primary text.
Serve the goal, the topic and the audience, and end by leading people to where the channel sends them.
Never invent prices, numbers, results, client names or testimonials: where one belongs, say which real one to add there.
Write in the language of the map.`;
const HOOK_FORMAT = 'Format: a line "Hook: …" (the first line people read or hear, under 140 characters), a blank line, then the caption or script.';

/**
 * The request to write one post of a channel's calendar: the map's goal, topic and audience, the channel, the post
 * (its day, format and hook), the posts around it, the current draft. A post with no hook gets one ("Hook: …").
 */
export function postRequest(doc: MapDoc, stepId: string, postId: string, instruction = ''): Ask {
  const step = doc.nodes.find((n) => n.id === stepId);
  const post = step?.type === 'step' ? step.data.posts?.find((p) => p.id === postId) : undefined;
  if (step?.type !== 'step' || !post) throw new StudioError('That post is gone. Pick another one.');
  const hook = post.title.trim();
  const near = (step.data.posts ?? []).filter((p) => p !== post && p.title.trim() && p.date >= addDays(post.date, -14) && p.date <= addDays(post.date, 14));
  const parts = [
    ...channelBrief(doc, step),
    `The post: ${post.format ? `a ${post.format}` : 'its format is not chosen yet'}, going out on ${post.date}.${hook ? ` Its hook: "${hook}"` : ' It has no hook yet.'}`,
    near.length ? `Around it on the calendar (do not repeat them):\n${near.map((p) => `- ${p.date}${p.format ? ` ${p.format}` : ''}: ${p.title.trim()}`).join('\n')}` : '',
    post.body?.trim() ? `Current draft, to improve:\n${post.body.trim()}` : '',
    hook ? 'Write the caption or script only: the hook is given, start from it.' : HOOK_FORMAT,
    instruction ? `Instruction: ${instruction}` : '',
  ].filter(Boolean);
  return { system: POST_SYSTEM, prompt: parts.join('\n\n') };
}

/** What Keep puts on a post from Claude's answer: the text becomes the caption or script; a "Hook: …" line becomes the title of a post that had none. */
export function parsePost(post: Post, text: string): Partial<Post> {
  const all = text.replace(/^```\w*\n?|```\s*$/g, '').trim();
  const m = /^\**hook\**\s*:\s*(.*)(?:\n|$)/i.exec(all);
  const hook = m?.[1].trim().replace(/^["“]([^"“”]*)["”]$/, '$1').trim().slice(0, 140); // quotes around the whole hook go; a quote inside it stays whole
  const body = (m ? all.slice(m[0].length) : all).trim().slice(0, 5000);
  return compact({ title: !post.title.trim() && hook ? hook : undefined, body: body || undefined });
}

/** Stream Claude's text for one post into `onText`. Returns the full text. */
export async function writePost(doc: MapDoc, stepId: string, postId: string, instruction: string, signal: AbortSignal, onText: (full: string) => void): Promise<string> {
  let full = '';
  const out = await ask(postRequest(doc, stepId, postId, instruction), signal, (t) => { full += t; onText(full); });
  if (out.text && out.text !== full) onText(out.text);
  return out.text || full;
}

const POSTS_SYSTEM = `You plan the editorial calendar of one channel in Sitemap Studio: which posts go out on which days of the plan's window.
Rules:
- Each post has a date (yyyy-mm-dd, inside the window), a format from the list, and a title: its hook, the first line people read or hear, under 100 characters, specific to the topic and the audience.
- Propose a rhythm a small team can keep, spread over the whole window. When the plan already counts a number of posts for this channel, propose that many, less the ones already on the calendar.
- Vary the formats and the angles across the window: teach, answer an objection, show the method, invite to the next step of the journey. A paid channel gets ad creatives to test, a few at a time.
- Do not repeat a post already on the calendar: plan around those.
- Never invent a result, a number, a price, a client name or a testimonial, and promise no outcome.
- Write in the language of the map.`;
const POSTS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['posts'],
  properties: {
    posts: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['date', 'title', 'format'],
        properties: { date: { type: 'string' }, title: { type: 'string' }, format: { type: 'string', enum: [...POST_FORMATS] } },
      },
    },
  },
} as const;

/**
 * The request to plan a channel's posts over the plan's window: the goal, the target, the audience, the niche, what
 * the channel is for, the window's days, how many posts the plan counts (when typed) and the posts already there.
 */
export function postsRequest(doc: MapDoc, stepId: string, today?: string): Ask {
  const step = doc.nodes.find((n) => n.id === stepId);
  if (step?.type !== 'step' || !trafficOf(step.data.kind)) throw new StudioError('Pick a channel first: an ad, social or content step.');
  const win = planWindow(doc.plan, today);
  const have = postsInWindow(step.data, doc.plan, today);
  const typed = step.data.reach?.posts;
  const parts = [
    ...channelBrief(doc, step),
    `The window: ${win.start} to ${win.last} (${doc.plan?.days ?? 30} days). Every date must be inside it.${today && today > win.start && today <= win.last ? ` Today is ${today}: the days before it are gone, plan from today on.` : ''}`,
    typed !== undefined ? `The plan counts ${typed} posts for this channel in the window.` : 'The plan sets no number of posts for this channel: choose a rhythm a small team can keep.',
    have.length ? `Already on the calendar in the window:\n${have.map((p) => `- ${p.date}${p.format ? ` ${p.format}` : ''}: ${p.title.trim() || '(no title yet)'}`).join('\n')}` : 'Nothing is on the calendar in the window yet.',
    `Formats to choose from: ${POST_FORMATS.join(', ')}.`,
  ];
  return { system: POSTS_SYSTEM, prompt: parts.join('\n\n'), schema: POSTS_SCHEMA };
}

/**
 * Claude's schedule as posts to lay on the calendar, in day order: a real day inside the window and a title, or the
 * post is dropped; only the day, the title and the format are taken; 60 at most; each gets an id of its own.
 */
export function toPosts(out: { text: string; structured?: unknown }, win: { start: string; last: string }): Post[] {
  let list: unknown = (out.structured as { posts?: unknown } | undefined)?.posts;
  if (!Array.isArray(list)) { try { list = JSON.parse(out.text.slice(out.text.indexOf('{'), out.text.lastIndexOf('}') + 1)).posts; } catch { list = null; } }
  const clean = cleanPosts(Array.isArray(list) ? list.map((p) => ({ date: p?.date, title: p?.title, format: p?.format })) : []) ?? [];
  return clean.filter((p) => p.date >= win.start && p.date <= win.last && p.title.trim()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 60)
    .map((p) => ({ ...p, id: crypto.randomUUID().slice(0, 8) }));
}

/** Claude proposes a channel's posts for the plan's window. Nothing is added: the calendar shows them to keep or discard. */
export async function planPosts(doc: MapDoc, stepId: string, signal: AbortSignal, today?: string): Promise<Post[]> {
  const out = await ask(postsRequest(doc, stepId, today), signal, () => {});
  const posts = toPosts(out, planWindow(doc.plan, today));
  if (!posts.length) throw new StudioError('Claude returned no posts inside the window. Try again.');
  return posts;
}

const STRATEGY_SYSTEM = `You write the short strategy of a marketing plan in Sitemap Studio, from its own numbers.
Cover, in this order, each under a plain label on its own line: what each channel is for; why the budget is split this way; the content rhythm (how many pieces, where, how often over the window); what to measure each week; the weakest assumption (the one number that changes the plan most if it is wrong).
Short paragraphs or "- " lists, 220 words at most. No markdown headings, no preamble, no closing remarks.
Use only the numbers you are given, and say where a number is an example assumption or missing. Never invent a price, a result, a rate or a benchmark, and never promise an outcome: the forecast is an estimate from published averages.
Write in the language of the map.`;

/** The request to draft the plan's strategy: the project, the channels with their numbers and forecast rows, the map outline. */
export function strategyRequest(doc: MapDoc): Ask {
  const parts = [planLines(doc).lines.join('\n'), `The map:\n${mapForPrompt(doc)}`, doc.plan?.strategy ? `Current strategy, to improve:\n${doc.plan.strategy}` : ''];
  return { system: STRATEGY_SYSTEM, prompt: parts.filter(Boolean).join('\n\n') };
}

/** Stream Claude's strategy for the plan into `onText`. Returns the full text. */
export async function draftStrategy(doc: MapDoc, signal: AbortSignal, onText: (full: string) => void): Promise<string> {
  let full = '';
  const out = await ask(strategyRequest(doc), signal, (t) => { full += t; onText(full); });
  if (out.text && out.text !== full) onText(out.text);
  return out.text || full;
}
