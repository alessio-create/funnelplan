import { phaseOf } from './chatText.ts';
import { AUTO_KINDS, BRIEF, PRIORITIES, isPriority, FIELDS, briefOf, KIND_COLOR, KIND_KEYS, SECTION_NAMES, SECTION_TYPES, asChannel, compact, foldNote, guessType, hasSections, makeEdge, sitePages, stepText, toSections, type AppEdge, type Brief, type AppNode, type Kind, type MapDoc, type Section, type SectionType, type StepData, type StepNode } from './model.ts';
import { POST_FORMATS, addDays, channelName, cleanPosts, hasCalendar, ownLabel, planWindow, postsInWindow, postsOf, trafficOf, type Post } from './model.ts';
import { NICHE_NAMES } from './benchmarks.ts';
import { PLATFORMS, platformById } from './platforms.ts';
import { emailChain, estimateHeight, feedOrder, layout, trafficGroups, type PagePlan } from './flow.ts';
import { libraryBrief } from './library.ts';
import { planLines } from './planText.ts';
import type { Draft } from './StepEditor.tsx';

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
    throw new StudioError(`The request to Claude did not go through (${e instanceof Error ? e.message : String(e)}). Is Funnelplan still running?`);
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
        required: ['id', 'label', 'kind', 'description', 'platform', 'sections', 'automatic', 'fires', 'priority'],
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          kind: { type: 'string', enum: [...KIND_KEYS, 'decision'] },
          description: { type: 'string' },
          platform: { type: 'string', enum: ['', ...PLATFORMS.map((p) => p.id)] },
          sections: { type: 'array', items: SECTION_ITEM },
          automatic: { type: 'boolean' },
          fires: { type: 'array', items: { type: 'string' } },
          priority: { type: 'string', enum: ['', ...PRIORITIES] },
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

// What a map is and the rules for drawing one: shared by the request that draws a map and by the chat.
const MAP_SHAPE = `A map is a set of pieces a person meets on the way to buying, joined by arrows in the order they meet them.
Each node is one touchpoint (an ad, a post, a page, a form, an email, a message, a call, a booking, a payment, a community space, a list, an internal system, a task, a goal) or a yes/no decision (kind "decision", label phrased as a short question).`;
const MAP_RULES = `- 8 to 30 nodes. Begin with one "start" node. End at the outcome the strategy is for, as a "goal" node.
- Labels are 2 to 5 words. Each description is one plain sentence saying what happens there.
- A "social", "content" or "ad" piece is a channel, never a single post: one node per channel, labelled with the channel's name alone ("Instagram", "LinkedIn", "YouTube", "Meta", "Google Ads"; not "Instagram reels" or "LinkedIn posts"), with its "platform" set. An ad is paid traffic, social and content are organic: the same platform used both ways is two nodes. Say what the channel is for in its description. The single posts go on the calendar of an organic channel (social, content), not on the map: never draw one node per post. A paid channel (ad) has no posts and no calendar: it has a budget in the plan.
- A decision has exactly two outgoing arrows, labelled "Yes" and "No". Other arrows usually have an empty label.
- Tracking, scoring, tagging or saving a contact is not a step people meet: never a node. List it in "fires" of the step where it happens (such as "Lead scored", "Saved in the CRM", "Email sequence starts" on a form), at most 8 short lines; otherwise "fires" is [].
- "automatic": true for an email, a message, a page or a system step that goes out or shows by itself after the step before (a confirmation, results, a reminder, a proposal sent after a call), so nobody has to act on it to go on. A nurture email people must click to go on, and every action a person takes (a form, a booking, a call, a payment), stay false.
- Mark arrows that loop back to an earlier step (retargeting, follow-ups, re-engagement) as dashed.
- An email, a message or a call only reaches people who left their contact: on every path to it put a form, a booking, a payment or a thank-you page first. The exception is one that opens the journey, joined to the start alone: a list the person already owns.
- When a piece happens on a named channel or tool, set "platform" to its id (instagram, meta, googleads, google, youtube, tiktok, typeform, calendly, stripe, gmail, whatsapp, and so on from the list). Leave it empty for anything that is not on a specific platform.
- For "page" and "form" pieces, list the page's sections top to bottom in "sections" (3 to 7), each with its type and a short title (such as hero "Hero with the promise", features "What you get", steps "How it works", faq "Questions people ask", cta "Book a call"). Leave it empty for every other piece.
- "priority" is "" unless the request asks for it.`;
const MAP_SYSTEM = `You design customer-journey and funnel maps for Funnelplan, a visual canvas used by marketers and builders.
${MAP_SHAPE}
Rules:
${MAP_RULES}
- Write in the language the person used.`;

type AiNode = { id: string; label: string; kind: Kind | 'decision'; description: string; platform?: string; sections?: { type: string; title: string }[]; automatic?: boolean; fires?: string[]; priority?: string };
/** Claude's "fires": short lines, 8 at most; none is none. */
const aiFires = (v: unknown[]) => { const l = v.filter((f): f is string => typeof f === 'string' && !!f.trim()).map((f) => f.trim().slice(0, 80)).slice(0, 8); return l.length ? l : undefined; };
/** Claude's sections, whatever came back: only objects with a title count. */
const aiSections = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && typeof x.title === 'string' && x.title.trim()) : []) as { type?: string; title: string }[];
export type AiMap = { name: string; description: string; nodes: AiNode[]; edges: { source: string; target: string; label: string; dashed: boolean }[] };
/** Claude's sections for a page that is already on the map: one it kept (the same name) keeps its id and its words; a new one gets an id of its own. */
function keepSections(next: Section[], prev: Section[] = []): Section[] {
  const left = [...prev];
  const taken = new Set(prev.map((s) => s.id));
  return next.map((s) => {
    const at = left.findIndex((o) => o.title.trim().toLowerCase() === s.title.trim().toLowerCase());
    if (at >= 0) return left.splice(at, 1)[0];
    let id = s.id;
    for (let k = 2; taken.has(id); k++) id = `${s.id}-${k}`;
    taken.add(id);
    return { ...s, id };
  });
}

/** Untrusted model output -> nodes and edges, keeping positions of pieces that already exist. */
export function toDoc(ai: AiMap, keep: AppNode[]): MapDoc {
  const nodesIn = Array.isArray(ai.nodes) ? ai.nodes.slice(0, 60) : [];
  const ids = new Set<string>();
  const clean = nodesIn.filter((n) => typeof n?.id === 'string' && n.id && !ids.has(n.id) && ids.add(n.id));
  const edgesIn = (Array.isArray(ai.edges) ? ai.edges : []).filter((e) => ids.has(e?.source) && ids.has(e?.target));
  const old = new Map(keep.map((n) => [n.id, n]));
  const arrows = edgesIn.map((e) => ({ source: e.source, target: e.target, dashed: !!e.dashed }));
  const fresh = layout(
    // Sized like the cards will be, so a map drawn by Claude opens with no card on top of another.
    clean.map((n) => (n.kind === 'decision' ? { id: n.id, w: 132, h: 132 } : {
      id: n.id, w: 264,
      h: estimateHeight({ id: n.id, type: 'step', position: { x: 0, y: 0 }, data: { label: String(n.label ?? ''), kind: n.kind as Kind, color: 'gray', note: String(n.description ?? '') || undefined, sections: toSections(aiSections(n.sections)) } }),
    })),
    // Channels of the same traffic that feed the same step are laid side by side, so each set gets one frame.
    arrows, 'LR', trafficGroups(clean, arrows),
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
        auto: n.automatic === undefined ? prevData?.auto : n.automatic && AUTO_KINDS.includes(kind as Kind) ? true : undefined,
        fires: Array.isArray(n.fires) ? aiFires(n.fires) : prevData?.fires,
        priority: n.priority === undefined ? prevData?.priority : isPriority(n.priority) ? n.priority : undefined,
        sections: hasSections(kind) && aiSections(n.sections).length ? keepSections(toSections(aiSections(n.sections)), prevData?.sections) : prevData?.sections,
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
        ? { id, label: n.data.label, kind: 'decision', description: '', platform: '', sections: [], automatic: false, fires: [], priority: '' }
        : { id, label: (n as StepNode).data.label, kind: (n as StepNode).data.kind, description: (n as StepNode).data.note ?? '', platform: (n as StepNode).data.platform ?? '', sections: ((n as StepNode).data.sections ?? []).map((x) => ({ type: x.type, title: x.title })), automatic: !!(n as StepNode).data.auto, fires: (n as StepNode).data.fires ?? [], priority: (n as StepNode).data.priority ?? '' };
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
export async function drawMap(prompt: string, current: MapDoc | null, signal: AbortSignal, onProgress: (chars: number, text: string) => void): Promise<MapDoc> {
  let text = '';
  const out = await ask(mapRequest(prompt, current), signal, (t) => { text += t; onProgress(text.length, text); });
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

const BRIEF_SYSTEM = `You write the brief of one step of a customer-journey map in Funnelplan: the four things to know before its words are written.
- job: what this step must get done for the journey, as an outcome ("get the call booked"), never a description of the step.
- moment: where the person is when they meet it: what they just did or saw, what they know, how they feel.
- doubt: the one doubt or objection most likely to stop them here.
- action: the one thing the step asks them to do, starting with a verb.
Each is one line of 14 words at most, in plain words, about this map, its audience and what comes before and after the step.
A line the person already wrote comes back exactly as written. Never invent a number, a price, a name or a result.
Write in the language of the map.`;
const BRIEF_SCHEMA = { type: 'object', additionalProperties: false, required: ['job', 'moment', 'doubt', 'action'], properties: { job: { type: 'string' }, moment: { type: 'string' }, doubt: { type: 'string' }, action: { type: 'string' } } } as const;

/** The request for a step's brief: the map, the step with what comes before and after it, the plan's goal and audience, the lines already written. */
export function briefRequest(doc: MapDoc, stepId: string): Ask {
  const b = stepBrief(doc, stepId);
  const step = doc.nodes.find((n) => n.id === stepId) as StepNode;
  const have = briefLines(step.data.brief);
  const parts = [
    `The map:\n${mapForPrompt(doc)}`,
    `The step: the ${b.what}`,
    ...b.around.filter((x) => x && !x.startsWith('Its brief')),
    doc.goal ? `Goal of the whole journey: ${doc.goal}` : '',
    doc.topic ? `Topic: ${doc.topic}` : '',
    doc.plan?.audience ? `Audience: ${doc.plan.audience}` : '',
    have ? `Lines the person already wrote (return them as they are):\n${have}` : '',
  ].filter(Boolean);
  return { system: BRIEF_SYSTEM, prompt: parts.join('\n\n'), schema: BRIEF_SCHEMA };
}

/**
 * Claude's brief for a step. The lines the person wrote win over Claude's: only the empty ones are filled, unless
 * `all` (every line was written and the person asked for a new brief).
 */
export async function writeBrief(doc: MapDoc, stepId: string, signal: AbortSignal, all = false): Promise<Brief> {
  const out = await ask(briefRequest(doc, stepId), signal, () => {});
  let got: unknown = out.structured;
  if (!got || typeof got !== 'object') { try { got = JSON.parse(out.text.slice(out.text.indexOf('{'), out.text.lastIndexOf('}') + 1)); } catch { got = null; } }
  const fresh = briefOf(got);
  if (!fresh) throw new StudioError('Claude returned no brief. Try again.');
  const step = doc.nodes.find((n) => n.id === stepId);
  const mine = all || step?.type !== 'step' ? {} : step.data.brief ?? {};
  return briefOf({ ...fresh, ...Object.fromEntries(Object.entries(mine).filter(([, v]) => v)) }) ?? fresh;
}

// What Claude writes, per kind: the named lines first, so Keep can put each one in its field.
const FORMAT: Partial<Record<Kind, string>> = {
  email: 'Format: a line "Subject: …" (under 50 characters), a line "Preview: …" (under 90), a blank line, then the email itself.',
  ad: 'Format: a line "Headline: …" (under 40 characters), a line "Button: …" (two or three words, such as Learn more, Sign up, Book now), a blank line, then the primary text.',
};
/** A step's brief as Claude reads it: one "- name: words" line per field written, or nothing. */
export const briefLines = (b?: Brief) => BRIEF.filter((f) => b?.[f.key]).map((f) => `- ${f.name}: ${b![f.key]}`).join('\n');
/** Every brief written on the map, one line per step, for the chat: it weighs each step against its own job. */
function mapBriefs(doc: MapDoc): string {
  const lines = doc.nodes.flatMap((n) => (n.type === 'step' && n.data.brief
    ? [`- "${n.data.label.replace(/\s+/g, ' ')}": ${BRIEF.filter((f) => n.data.brief![f.key]).map((f) => `${f.name.toLowerCase()}: ${n.data.brief![f.key]}`).join('; ')}`] : []));
  return lines.length ? `The briefs written on its steps:\n${lines.join('\n')}` : '';
}
/** What works in each kind of piece, in a line: Claude writes to it, and the chat shows it under a draft. */
export const GUIDE: Partial<Record<Kind, string>> = {
  email: 'one reader, one idea, one ask; a subject that names what the reader gets',
  ad: 'the first line names the problem or the outcome; one promise; a button that says what happens next',
  page: 'a headline that is the outcome for the reader; a subhead that says how; buttons that start with a verb',
  form: 'as few questions as the next step needs; say why each one is asked; a button that says what comes next',
  social: 'the hook in the first line; one idea; one thing to do at the end',
  content: 'answer one question fully; examples over claims; one next step at the end',
  message: 'short and personal; one question the reader can answer in a line',
  call: 'why you call in one sentence; questions before the offer; agree the next step before hanging up',
  community: 'give before you ask; one topic per post; a question that invites replies',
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
  const b = stepBrief(doc, stepId, opts.section);
  const parts = [
    `The map:\n${mapForPrompt(doc)}`,
    `Write the ${b.what}`,
    ...b.around,
    doc.goal ? `Goal of the whole journey: ${doc.goal}` : '',
    doc.topic ? `Topic: ${doc.topic}` : '',
    b.draft ? `Current draft, to improve:\n${b.draft}` : '',
    b.format,
    opts.variants ? VARIANTS : '',
    instruction ? `Instruction: ${instruction}` : '',
  ].filter(Boolean);
  return { system: WRITE_SYSTEM, prompt: parts.join('\n\n') };
}

/**
 * What Claude is told about one step (or one section of its page), for a write and for the card the chat is about:
 * what it is, its sections, what people see just before and just after, its email sequence, the page an ad leads to,
 * its words so far, and the format Keep reads back.
 */
function stepBrief(doc: MapDoc, stepId: string, section?: string): { what: string; around: string[]; draft: string; format: string } {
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
  const sec = section ? (d.sections ?? []).find((s) => s.id === section) : undefined;
  if (section && !sec) throw new StudioError('That section is gone. Pick another one.');
  const page = hasSections(d.kind) && !sec;
  const secWords = sec && [sec.headline && `Headline: ${sec.headline}`, sec.subhead && `Subhead: ${sec.subhead}`, sec.cta?.text && `Button: ${sec.cta.text}`, sec.copy].filter(Boolean).join('\n');
  return {
    what: sec ? `"${sec.title || SECTION_NAMES[sec.type]}" block (${sec.type}) of the page "${d.label}".${d.note ? ` What the page does: ${d.note}` : ''}`
      : `piece "${d.label}" (${d.kind}).${d.note ? ` What happens here: ${d.note}` : ''}`,
    around: [
      briefLines(d.brief) ? `Its brief, which the words must serve:\n${briefLines(d.brief)}` : '',
      page ? `Its sections, top to bottom (id | type | name):\n${(d.sections ?? []).map((s) => `${s.id} | ${s.type} | ${s.title}`).join('\n') || '(none yet: plan 3 to 7, types from: ' + SECTION_TYPES.join(', ') + ')'}` : '',
      sec ? `The page's other blocks: ${(d.sections ?? []).filter((s) => s !== sec).map((s) => `${s.title}${s.headline ? ` ("${s.headline}")` : ''}`).join(', ') || 'none'}.` : '',
      before.length ? `Just before it, people see:\n${before.join('\n')}` : '',
      after.length ? `Next they go to:\n${after.join('\n')}` : '',
      sequence,
      landing ? `The ad sends people to the page "${landing.label}"${landing.headline ? `, whose headline is "${landing.headline}"` : ''}: match it.` : '',
    ],
    draft: (sec ? secWords : stepText(d)) || '',
    format: [sec ? SECTION_FORMAT : page ? PAGE_FORMAT : FORMAT[d.kind] ?? '', GUIDE[d.kind] ? `What works: ${GUIDE[d.kind]}.` : ''].filter(Boolean).join(' '),
  };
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

// The website behind one page of the map: its pages as a tree and the sections of each page, top to bottom.
const SITE_RULES = `- The first page is the page the journey card stands for: its "parent" is empty. Every other page names its parent page's id in "parent".
- A single landing page stays one page: only add pages the person asks for or the site clearly needs (about, services, pricing, contact...). At most 12 pages.
- Each page: a short title, a "kind" in one or two words (landing, about, services, pricing, blog, contact...), its goal in one sentence, and 3 to 8 sections.
- Each section: its type, a short title, and its copy: the real words for that block, short and ready to use.
- Never invent prices, numbers, results, client names or testimonials. For a testimonials, stats or pricing section, write copy that says which real ones to add there.
- Do not plan the 404, privacy, cookie or terms pages: the app adds those.
- When the site was started from the library, keep to its project type and industry, and follow any note on the industry's rules.`;

/** The website a page belongs to, as Claude is told about it: the page it starts from, its library, its pages so far. */
function siteBrief(doc: MapDoc, stepId: string): string[] {
  const site = sitePages(doc.nodes, stepId).map((p) => p.node);
  const step = site[0];
  if (!step) return [];
  const current = site.map((n, i) => ({
    id: n.id, title: n.data.label, kind: n.data.page?.kind ?? '', parent: i ? n.data.page?.parent ?? step.id : '', goal: n.data.note ?? '',
    sections: (n.data.sections ?? []).map((s) => ({ type: s.type, title: s.title, copy: s.copy ?? '' })),
  }));
  return [
    `The website that is open starts from the page "${step.data.label}" (${step.data.kind}, id "${step.id}").${step.data.note ? ` What happens here: ${step.data.note}` : ''}`,
    libraryBrief(step.data.site) ? `Started from the library. ${libraryBrief(step.data.site)}` : '',
    current.length > 1 || current[0].sections.length ? `The website as planned so far (keep the ids of the pages you keep):\n${JSON.stringify(current)}` : 'The website has no pages or sections planned yet.',
  ];
}

/** Claude's pages, whatever came back: only pages with a title count. `planSite` (flow.ts) lays them on the map, every page a card. */
function sitePlan(v: unknown): PagePlan[] | null {
  const list = (v as { pages?: unknown } | null)?.pages;
  const pages = Array.isArray(list) ? list.filter((p) => p && typeof p === 'object' && typeof p.title === 'string' && p.title.trim()).slice(0, 60) : [];
  return pages.length ? pages.map((p) => ({ ...p, sections: aiSections(p.sections) })) : null;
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
    `The channel: ${channelName(d)}, ${d.kind === 'content' ? 'organic content' : 'organic social'}.${what ? ` What it is for: ${what}` : ''}`,
    briefLines(d.brief) ? `The channel's brief, which every post serves:\n${briefLines(d.brief)}` : '',
    next.length ? `From this channel people go to: ${next.join(', ')}.` : '',
    plan.strategy ? `The plan's strategy:\n${clip(plan.strategy, 1500)}` : '',
  ].filter(Boolean);
}

const POST_SYSTEM = `You write one post of an editorial calendar in Funnelplan: the caption, the script or the text itself, ready to publish on its channel.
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
  const post = step?.type === 'step' ? postsOf(step.data).find((p) => p.id === postId) : undefined;
  if (step?.type !== 'step' || !post) throw new StudioError('That post is gone. Pick another one.');
  const hook = post.title.trim();
  const near = postsOf(step.data).filter((p) => p !== post && p.title.trim() && p.date >= addDays(post.date, -14) && p.date <= addDays(post.date, 14));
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

const POSTS_SYSTEM = `You plan the editorial calendar of one organic channel in Funnelplan: which posts go out on which days of the plan's window.
Rules:
- Each post has a date (yyyy-mm-dd, inside the window), a format from the list, and a title: its hook, the first line people read or hear, under 100 characters, specific to the topic and the audience.
- Propose a rhythm a small team can keep, spread over the whole window. When the plan already counts a number of posts for this channel, propose that many, less the ones already on the calendar.
- Vary the formats and the angles across the window: teach, answer an objection, show the method, invite to the next step of the journey.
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
 * The request to plan an organic channel's posts over the plan's window: the goal, the target, the audience, the niche, what
 * the channel is for, the window's days, how many posts the plan counts (when typed) and the posts already there.
 */
export function postsRequest(doc: MapDoc, stepId: string, today?: string): Ask {
  const step = doc.nodes.find((n) => n.id === stepId);
  if (step?.type !== 'step' || !trafficOf(step.data.kind)) throw new StudioError('Pick an organic channel first: a social or content step.');
  if (!hasCalendar(step.data.kind)) throw new StudioError(`${channelName(step.data)} is a paid channel: it has a budget in the Plan, not a calendar. Posts go on an organic channel.`);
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

const STRATEGY_SYSTEM = `You write the short strategy of a marketing plan in Funnelplan, from its own numbers.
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

// ---------- The chat with Claude, in the right panel ----------

/** One turn of the chat: what the person said (and the card it was about), or what Claude answered and did. */
export type ChatTurn =
  | { id: string; role: 'you'; text: string; at: number; about?: { id: string; label: string } }
  | { id: string; role: 'claude'; text: string; at: number; state: 'working' | 'done' | 'stopped' | 'error';
      /** It changed the map: what changed, and the history mark Undo goes back to (-1 once undone). */
      change?: { summary: string; undo: number };
      /** It wrote a step: the text waits for Keep / Discard / Try again (StepEditor's Draft and Preview). */
      draft?: Draft;
      /** How long Claude worked on it, in ms. */
      took?: number };

/** Where a map's chat is kept in this browser: one chat per map id; a map with no id shares the open one. */
export const chatKey = (doc: { name?: string; id?: string }) => `sitemap-studio:chat:${doc.id ?? 'open'}`;
const CHAT_TURNS = 50;
/** A chat holds its last 50 turns. */
export const capTurns = (turns: ChatTurn[]): ChatTurn[] => turns.slice(-CHAT_TURNS);
/** What is kept across a reload: no draft still waiting for Keep, and a turn caught mid-answer reads as stopped. */
export const storedTurns = (turns: ChatTurn[]): ChatTurn[] => capTurns(turns).map((t) => {
  if (t.role !== 'claude') return t;
  const { draft: _draft, ...rest } = t;
  return rest.state === 'working' ? { ...rest, state: 'stopped' } : rest;
});
/** The chat kept under a key, or an empty one. */
export function readTurns(key: string): ChatTurn[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? storedTurns(list.filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string' && (t.role === 'you' || t.role === 'claude'))) : [];
  } catch { return []; }
}

export type ChatAnswer = { say: string; map: AiMap | null; write: { step: string; text: string } | null; site: PagePlan[] | null };

const WRITE_SCHEMA = { type: 'object', additionalProperties: false, required: ['step', 'text'], properties: { step: { type: 'string' }, text: { type: 'string' } } } as const;
const orNull = (schema: object) => ({ anyOf: [{ type: 'null' }, schema] });

const CHAT_SYSTEM = `You are Claude, working beside a customer-journey map in Funnelplan, a visual canvas used by marketers and builders. The person talks to you in a chat next to the map.
${MAP_SHAPE}
You answer with three things:
- "say": always. Your answer to a question, or one or two plain sentences on what you changed or wrote.
- "map": the whole updated map, only when the person asks you to draw the map or to change it (add, remove, rename or reconnect pieces). Otherwise null.
- "write": the words of one step, only when the person asks you to write or rewrite what a step says. "step" is that step's id, "text" its content. Otherwise null.
How "say" reads (the chat shows it formatted):
- The answer comes first, in the first sentence; the reasons after. 120 words at most unless the person asks for more.
- Name a card of the map in **bold** with its exact name: the person can click it.
- Lists start with "- ", or "1. " for steps in order. A short label ending in ":" on its own line may head a list. No "#" headings, no tables, no bold beyond card names and one key word.
- Look at the map as a marketer: who the audience is, what each step promises, the objection that stops people, the one action each step asks, where people drop out. Advice is about this map: at most 3 changes, each naming the card, what to change and why.
- When the next move is plain (write a piece, add a missing step, fix a gap), end with it as one short offer.
Rules:
- Answer questions without changing anything: "map" and "write" stay null.
- Change the map only when asked, and keep everything the person did not ask to change: the same ids, labels, descriptions and arrows.
- Write for the card in context unless the person names another one.
- Never invent a number, a price or a result. Say what is missing instead.
- Write in the language the person uses.
When you return "map":
${MAP_RULES}
When you return "write":
- Write the piece ready to use, not advice about it. No preamble, no closing remarks, no markdown headings. Short paragraphs, "- " for lists. Fit what comes before and after it in the journey.
- An email. ${FORMAT.email}
- An ad. ${FORMAT.ad}
- A page or a form. ${PAGE_FORMAT}
- Any other piece: the words alone, with no named lines.`;

const CHAT_SITE = `
A website is open (described below). You also answer with "site": that website's pages as a tree with the sections of each page, only when the person asks you to plan this website or to change its pages or sections. Otherwise null. Change its pages with "site", never with "map".
When you return "site":
${SITE_RULES}`;

/** A turn as Claude reads it back: who spoke, about which card, and what it did. */
const turnLine = (t: ChatTurn) => (t.role === 'you'
  ? `You${t.about ? ` (about "${t.about.label}")` : ''}: ${t.text}`
  : `Claude: ${t.text}${t.change ? ` [It changed the map: ${t.change.summary}${t.change.undo === -1 ? ', and the person undid it' : ''}]` : ''}${t.draft ? ` [It wrote a draft that waits for Keep:\n${clip(t.draft.texts.join('\n---\n'), 1500)}]` : ''}`);

/**
 * The one request for everything typed in the chat: the map with its plan fields (what `mapRequest` sends), the card in
 * context with its content (what `writeRequest` sends), the website that is open (`site`: its home's id), the last 6
 * turns, and the message. The answer says something, and changes the map, writes a step or plans the site only when asked.
 */
export function chatRequest(doc: MapDoc, turns: ChatTurn[], message: string, aboutId: string | null, opts: { site?: string } = {}): Ask {
  const about = doc.nodes.find((n) => n.id === aboutId && n.type === 'step') ? stepBrief(doc, aboutId!) : null;
  const site = opts.site ? siteBrief(doc, opts.site) : [];
  const said = turns.filter((t) => t.text.trim() && (t.role === 'you' || t.state === 'done' || t.state === 'stopped')).slice(-6);
  const parts = [
    `The map:\n${mapForPrompt(doc)}`,
    mapBriefs(doc),
    foldNote(doc.nodes, doc.edges),
    doc.plan?.audience ? `Audience: ${doc.plan.audience}` : '',
    doc.plan?.target !== undefined ? `Target: ${doc.plan.target} people reach the goal in ${doc.plan.days ?? 30} days` : '',
    ...site,
    about ? `The card in context (id "${aboutId}") is the ${about.what}` : 'No card is in context.',
    ...(about ? [...about.around, about.draft ? `Its words now:\n${about.draft}` : 'It has no words yet.', about.format && `If you write it. ${about.format}`] : []),
    said.length ? `The conversation so far:\n${said.map(turnLine).join('\n')}` : '',
    `The person now says:\n${message}`,
  ].filter((x): x is string => !!x);
  return {
    system: CHAT_SYSTEM + (site.length ? CHAT_SITE : ''),
    prompt: parts.join('\n\n'),
    schema: {
      type: 'object', additionalProperties: false, required: ['say', 'map', 'write', ...(site.length ? ['site'] : [])],
      properties: { say: { type: 'string' }, map: orNull(MAP_SCHEMA), write: orNull(WRITE_SCHEMA), ...(site.length && { site: orNull(SITE_SCHEMA) }) },
    },
  };
}

/**
 * Claude's answer to the chat: the structured output, else the JSON inside the text, else the plain words (an answer
 * with no JSON around it is still an answer). An empty map, a write with no text and a site with no pages count as none.
 */
export function parseChat(out: { text: string; structured?: unknown }): ChatAnswer {
  let a = (out.structured && typeof out.structured === 'object' ? out.structured : null) as Record<string, any> | null;
  if (!a) {
    const t = out.text.replace(/```(?:json)?/g, '');
    try { a = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { a = null; }
    if (!a && /^\s*\{\s*"say"/.test(t)) throw new StudioError('Claude returned an answer that could not be read. Try again.');
  }
  if (!a || typeof a !== 'object' || (typeof a.say !== 'string' && !a.map && !a.write && !a.site)) {
    if (!out.text.trim()) throw new StudioError('Claude ended without an answer. Try again.');
    return { say: out.text.trim(), map: null, write: null, site: null };
  }
  return {
    say: typeof a.say === 'string' ? a.say.trim() : '',
    map: a.map && typeof a.map === 'object' && Array.isArray(a.map.nodes) && a.map.nodes.length ? (a.map as AiMap) : null,
    write: a.write && typeof a.write.step === 'string' && typeof a.write.text === 'string' && a.write.text.trim() ? { step: a.write.step, text: a.write.text.trim() } : null,
    site: sitePlan(a.site),
  };
}

/** Claude's words so far, read from an answer as it streams: plain text, or the "say" of a structured answer still being written. */
export function sayOf(raw: string): string {
  const t = raw.trimStart();
  if (!/^(\{|```)/.test(t)) return t;
  const m = /"say"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(t);
  if (!m) return '';
  try { return JSON.parse(`"${m[1]}"`); } catch { return ''; } // an escape cut in half: the next chunk completes it
}

/** Send what the person typed. onProgress: how much has streamed, and Claude's words so far when the bridge streams them. */
export async function chat(doc: MapDoc, turns: ChatTurn[], message: string, aboutId: string | null, signal: AbortSignal,
  onProgress: (p: { chars: number; say: string; phase: string }) => void, opts: { site?: string } = {}): Promise<ChatAnswer> {
  let raw = '';
  const out = await ask(chatRequest(doc, turns, message, aboutId, opts), signal, (t) => { raw += t; onProgress({ chars: raw.length, say: sayOf(raw), phase: phaseOf(raw) }); });
  return parseChat(out);
}

/**
 * What a change did to the map, in words and counts: "Added Email 2 and Email 3: +2 steps, +2 arrows". Steps are the
 * cards and the decisions; a step counts as changed when its name, kind, description, platform or sections differ.
 * null when nothing changed.
 */
export function describeChange(before: { nodes: AppNode[]; edges: AppEdge[] }, after: { nodes: AppNode[]; edges: AppEdge[] }): string | null {
  type Piece = Extract<AppNode, { type: 'step' | 'decision' }>;
  const pieces = (ns: AppNode[]) => new Map(ns.filter((n): n is Piece => n.type === 'step' || n.type === 'decision').map((n) => [n.id, n]));
  const face = (n: Piece) => JSON.stringify(n.type === 'step' ? [n.data.label, n.data.kind, n.data.note ?? '', n.data.platform ?? '', (n.data.sections ?? []).map((s) => [s.type, s.title, s.headline ?? '', s.subhead ?? '', s.copy ?? ''])] : [n.data.label]);
  const a = pieces(before.nodes), b = pieces(after.nodes);
  const added = [...b.values()].filter((n) => !a.has(n.id));
  const removed = [...a.values()].filter((n) => !b.has(n.id));
  const changed = [...b.values()].filter((n) => a.has(n.id) && face(n) !== face(a.get(n.id)!));
  const arrow = (e: AppEdge) => `${e.source}>${e.target}|${typeof e.label === 'string' ? e.label : ''}|${!!e.data?.dashed}`;
  const ea = new Set(before.edges.map(arrow)), eb = new Set(after.edges.map(arrow));
  const arrowsIn = [...eb].filter((k) => !ea.has(k)).length, arrowsOut = [...ea].filter((k) => !eb.has(k)).length;
  if (!added.length && !removed.length && !changed.length && !arrowsIn && !arrowsOut) return null;
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;
  if (!a.size) return `Drew the map: ${n(b.size, 'step')}, ${n(after.edges.length, 'arrow')}`;
  const names = (list: Piece[]) => {
    const l = list.slice(0, 3).map((x) => x.data.label.replace(/\s+/g, ' ').trim() || 'a step');
    if (list.length > 3) return `${l.join(', ')} and ${list.length - 3} more`;
    return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0];
  };
  const words = [added.length && `Added ${names(added)}`, removed.length && `Removed ${names(removed)}`, changed.length && `Changed ${names(changed)}`].filter(Boolean).join('. ') || 'Rewired the arrows';
  const counts = [
    added.length && `+${n(added.length, 'step')}`, removed.length && `-${n(removed.length, 'step')}`, changed.length && `${changed.length} changed`,
    arrowsIn && `+${n(arrowsIn, 'arrow')}`, arrowsOut && `-${n(arrowsOut, 'arrow')}`,
  ].filter(Boolean).join(', ');
  return `${words}: ${counts}`;
}
