// Sitemap Studio for Claude: an MCP server that reads and edits the map open in the app.
// Add it to Claude Code:  claude mcp add sitemap-studio -- node <path to this repo>/server/mcp.ts
// Changes land in ~/.sitemap-studio/map.json and appear in the open app within a second or two.
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { KIND_COLOR, KIND_KEYS, COLORS, hasSections, makeEdge, type AppNode, type Color, type Kind, type MapDoc, type StepData } from '../src/model.ts';
import { arrange, feedOrder, untangle } from '../src/flow.ts';
import { checkMap } from '../src/health.ts';
import { PLATFORMS, platformById, platformOf } from '../src/platforms.ts';
import { readStore, writeStore } from './store.ts';

const server = new McpServer({ name: 'sitemap-studio', version: '0.1.0' });
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const fail = (t: string) => ({ content: [{ type: 'text' as const, text: t }], isError: true });
const newId = () => Math.random().toString(36).slice(2, 10);
const kinds = z.enum(KIND_KEYS as unknown as [Kind, ...Kind[]]);
const platformIds = PLATFORMS.map((p) => p.id);

function describe(doc: MapDoc) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const order = feedOrder(doc.nodes, doc.edges);
  const lines = order.map((id, i) => {
    const n = byId.get(id)!;
    if (n.type === 'decision') return `${String(i + 1).padStart(2, '0')}. [${id}] decision: ${n.data.label}`;
    const d = (n as Extract<AppNode, { type: 'step' }>).data;
    const p = platformOf(d);
    const words = d.body ? d.body.trim().split(/\s+/).length : 0;
    return `${String(i + 1).padStart(2, '0')}. [${id}] ${d.kind}${p ? ` on ${p.name}` : ''}: ${d.label}${d.note ? ` (${d.note})` : ''}${words ? `, ${words} words written` : ', no content yet'}${d.comments?.length ? `, ${d.comments.length} comments` : ''}${d.url ? `, live at ${d.url}` : ''}${d.todo?.length ? `, ${d.todo.length} instructions` : ''}`;
  });
  const name = (id: string) => (byId.get(id)?.data as { label?: string })?.label ?? id;
  const arrows = doc.edges.map((e) => `${name(e.source)} [${e.source}] -> ${name(e.target)} [${e.target}]${e.label ? ` (${e.label})` : ''}${e.data?.dashed ? ' (loop back)' : ''}`);
  return `Map: ${doc.name}${doc.description ? `\n${doc.description}` : ''}${doc.goal ? `\nGoal: ${doc.goal}` : ''}${doc.topic ? `\nTopic: ${doc.topic}` : ''}\n\nPieces in the order people meet them:\n${lines.join('\n') || '(empty)'}\n\nArrows:\n${arrows.join('\n') || '(none)'}`;
}

/** Read, change and save the shared map in one go. */
function edit(change: (doc: MapDoc) => string | MapDoc | { doc: MapDoc; note: string }) {
  const { doc } = readStore();
  const out = change(structuredClone(doc));
  if (typeof out === 'string') return fail(out);
  const next = 'doc' in out && 'note' in out ? out.doc : (out as MapDoc);
  const note = 'note' in out ? out.note : 'Done.';
  next.nodes = untangle(next.nodes);
  writeStore(next, 'claude');
  return text(`${note}\n\n${describe(next)}`);
}

const place = (doc: MapDoc, after?: string) => {
  const a = after ? doc.nodes.find((n) => n.id === after) : undefined;
  if (a) return { x: a.position.x + 330, y: a.position.y };
  const xs = doc.nodes.map((n) => n.position.x);
  return { x: xs.length ? Math.max(...xs) + 330 : 0, y: 0 };
};

server.registerTool('get_map', {
  description: 'Read the Sitemap Studio map that is open: every piece in reading order with its id, type, platform, description and whether its content is written, plus every arrow.',
  inputSchema: z.object({}),
}, async () => text(describe(readStore().doc)));

server.registerTool('new_map', {
  description: 'Start a new, empty map with a name and a one-line description. Replaces the map that is open (the person can undo in the app).',
  inputSchema: z.object({ name: z.string().min(1), description: z.string().optional() }),
}, async ({ name, description }) => {
  writeStore({ version: 1, name, description, nodes: [], edges: [] }, 'claude');
  return text(`New map "${name}" started.`);
});

server.registerTool('set_brief', {
  description: 'Set the goal (the outcome the journey is for) and the topic (what it is about, for whom) of the map. Claude writes every step and instruction from them.',
  inputSchema: z.object({ goal: z.string().optional(), topic: z.string().optional() }),
}, async ({ goal, topic }) => edit((doc) => {
  if (goal !== undefined) doc.goal = goal || undefined;
  if (topic !== undefined) doc.topic = topic || undefined;
  return { doc, note: 'Brief updated.' };
}));

server.registerTool('add_step', {
  description: 'Add a card (a touchpoint) to the map. Give `after` to place it right after an existing piece and connect them.',
  inputSchema: z.object({
    label: z.string().min(1).describe('Short title, 2 to 5 words'),
    kind: kinds.describe('Touchpoint type'),
    description: z.string().optional().describe('One sentence on what happens here'),
    platform: z.enum(platformIds as [string, ...string[]]).optional().describe('The channel or tool it happens on, if any'),
    after: z.string().optional().describe('Id of the piece it follows'),
    content: z.string().optional().describe('The content itself: the email, the ad copy, the page outline'),
    sections: z.array(z.string()).optional().describe('For a page or form: its sections top to bottom (Hero, Benefits, FAQ...)'),
  }),
}, async ({ label, kind, description, platform, after, content, sections }) => edit((doc) => {
  if (after && !doc.nodes.some((n) => n.id === after)) return `No piece with id "${after}". Call get_map for the ids.`;
  const id = newId();
  const data: StepData = { label, kind, color: KIND_COLOR[kind] };
  if (description) data.note = description;
  if (platform) data.platform = platform;
  if (content) data.body = content;
  if (sections?.length && hasSections(kind)) data.sections = sections;
  doc.nodes.push({ id, type: 'step', position: place(doc, after), data });
  if (after) doc.edges.push(makeEdge({ source: after, target: id, sourceHandle: 'r', targetHandle: 'l' }));
  return { doc, note: `Added "${label}" with id ${id}.` };
}));

server.registerTool('add_decision', {
  description: 'Add a yes/no decision. Optionally connect it after a piece, and send Yes and No to existing pieces.',
  inputSchema: z.object({ question: z.string().min(1), after: z.string().optional(), yes: z.string().optional(), no: z.string().optional() }),
}, async ({ question, after, yes, no }) => edit((doc) => {
  for (const ref of [after, yes, no]) if (ref && !doc.nodes.some((n) => n.id === ref)) return `No piece with id "${ref}".`;
  const id = newId();
  doc.nodes.push({ id, type: 'decision', position: place(doc, after), data: { label: question } });
  if (after) doc.edges.push(makeEdge({ source: after, target: id, sourceHandle: 'r', targetHandle: 'l' }));
  if (yes) doc.edges.push(makeEdge({ source: id, target: yes, label: 'Yes', sourceHandle: 'r', targetHandle: 'l' }));
  if (no) doc.edges.push(makeEdge({ source: id, target: no, label: 'No', sourceHandle: 'b', targetHandle: 'l' }));
  return { doc, note: `Added decision "${question}" with id ${id}.` };
}));

server.registerTool('update_step', {
  description: 'Change a card: its title, description, type, platform, color, or a page\'s sections.',
  inputSchema: z.object({
    id: z.string(), label: z.string().optional(), description: z.string().optional(), kind: kinds.optional(),
    platform: z.string().optional().describe('A platform id, or "none" to show no platform on the card'),
    color: z.enum(Object.keys(COLORS) as [Color, ...Color[]]).optional(),
    sections: z.array(z.string()).optional().describe('For a page or form: its sections top to bottom; [] removes them'),
    url: z.string().url().optional().describe('For a page or form: its live address, shown embedded in the app'),
    todo: z.array(z.string()).optional().describe('How to carry the step out: three short instructions; [] removes them'),
  }),
}, async ({ id, label, description, kind, platform, color, sections, url, todo }) => edit((doc) => {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n) return `No piece with id "${id}".`;
  if (n.type === 'decision') { if (label) n.data.label = label; return { doc, note: 'Decision updated.' }; }
  if (n.type !== 'step') return 'Only cards and decisions can be updated.';
  if (platform && platform !== 'none' && !platformById(platform)) return `Unknown platform "${platform}". Known: ${platformIds.join(', ')}.`;
  Object.assign(n.data, { ...(label && { label }), ...(description !== undefined && { note: description || undefined }), ...(kind && { kind }), ...(platform && { platform }), ...(color && { color }), ...(sections && { sections: sections.length ? sections : undefined }), ...(url && { url }), ...(todo && { todo: todo.length ? todo : undefined }) });
  return { doc, note: `Updated "${n.data.label}".` };
}));

server.registerTool('write_content', {
  description: 'Write the content of a card: the actual email, ad copy, page outline, script or post. Replaces what was there.',
  inputSchema: z.object({ id: z.string(), text: z.string().min(1) }),
}, async ({ id, text: body }) => edit((doc) => {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n || n.type !== 'step') return `No card with id "${id}".`;
  n.data.body = body;
  return { doc, note: `Content written for "${n.data.label}".` };
}));

server.registerTool('add_comment', {
  description: 'Leave a comment on a card, shown on the card and in its panel as written by Claude.',
  inputSchema: z.object({ id: z.string(), text: z.string().min(1) }),
}, async ({ id, text: body }) => edit((doc) => {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n || n.type !== 'step') return `No card with id "${id}".`;
  n.data.comments = [...(n.data.comments ?? []), { id: newId(), text: body, at: Date.now(), by: 'claude' }];
  return { doc, note: `Comment added on "${n.data.label}".` };
}));

server.registerTool('connect', {
  description: 'Draw an arrow from one piece to another. Use label "Yes"/"No" from decisions, dashed for loops back (retargeting, follow-ups).',
  inputSchema: z.object({ from: z.string(), to: z.string(), label: z.string().optional(), dashed: z.boolean().optional() }),
}, async ({ from, to, label, dashed }) => edit((doc) => {
  if (!doc.nodes.some((n) => n.id === from) || !doc.nodes.some((n) => n.id === to)) return 'Both ids must exist. Call get_map for the ids.';
  doc.edges.push(makeEdge({ source: from, target: to, label, dashed, sourceHandle: dashed ? 'b' : 'r', targetHandle: dashed ? 'b' : 'l' }));
  return { doc, note: 'Connected.' };
}));

server.registerTool('disconnect', {
  description: 'Remove the arrow between two pieces.',
  inputSchema: z.object({ from: z.string(), to: z.string() }),
}, async ({ from, to }) => edit((doc) => {
  const before = doc.edges.length;
  doc.edges = doc.edges.filter((e) => !(e.source === from && e.target === to));
  return before === doc.edges.length ? 'There is no arrow between those two pieces.' : { doc, note: 'Arrow removed.' };
}));

server.registerTool('remove', {
  description: 'Delete a piece and its arrows.',
  inputSchema: z.object({ id: z.string() }),
}, async ({ id }) => edit((doc) => {
  if (!doc.nodes.some((n) => n.id === id)) return `No piece with id "${id}".`;
  doc.nodes = doc.nodes.filter((n) => n.id !== id);
  doc.edges = doc.edges.filter((e) => e.source !== id && e.target !== id);
  return { doc, note: 'Removed.' };
}));

server.registerTool('arrange', {
  description: 'Lay the whole map out again, left to right (horizontal) or top to bottom (vertical).',
  inputSchema: z.object({ direction: z.enum(['horizontal', 'vertical']) }),
}, async ({ direction }) => edit((doc) => {
  const out = arrange(doc.nodes, doc.edges, direction === 'horizontal' ? 'LR' : 'TB');
  return { doc: { ...doc, nodes: out.nodes, edges: out.edges }, note: `Arranged ${direction}ly.` };
}));

server.registerTool('check_map', {
  description: 'Run the map health check: a score out of 100 and what to fix (missing goal, dead ends, unconnected pieces, decisions without Yes/No...).',
  inputSchema: z.object({}),
}, async () => {
  const { doc } = readStore(); // one read: nodes and edges from the same version
  const h = checkMap(doc.nodes, doc.edges);
  return text(`Health: ${h.score ?? 'not scored (no arrows)'}\n${h.issues.map((i) => `- [${i.level}] ${i.title}: ${i.why}${i.ids.length ? ` Pieces: ${i.ids.join(', ')}` : ''}`).join('\n') || 'Nothing to fix.'}`);
});

await server.connect(new StdioServerTransport());
