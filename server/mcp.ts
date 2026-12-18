// Funnelplan for Claude: an MCP server that reads and edits the map open in the app.
// Add it to Claude Code:  claude mcp add funnelplan -- node <path to this repo>/server/mcp.ts
// Changes land in ~/.funnelplan/map.json and appear in the open app within a second or two.
// Which agent makes them: the client says who it is when it connects (initialize's clientInfo), src/agents.ts agentOf
// maps it (Claude Code: Claude, Codex CLI: Codex…), its comments and notes carry that agent and are noted in
// ~/.funnelplan/agent-items.json (server/store.ts recordItem: only this server writes it), and the client is noted in
// ~/.funnelplan/agents.json for the app's Agents panel.
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import {
  FIELDS, KIND_COLOR, KIND_KEYS, COLORS, NOTE_COLORS, SECTION_NAMES, SECTION_TYPES, UTILITY_NAMES, capturesLead, foldNote, hasSections, makeEdge, needsLead, sitePages, toSections, unhook, wordsOf,
  type AppNode, type Color, type Kind, type MapDoc, type NoteColor, type Section, type SectionType, type StepData,
} from '../src/model.ts';
import { NICHES, compact, newMapId, type Niche } from '../src/model.ts';
import { isBlank } from '../src/mapLibrary.ts';
import { POST_FORMATS, POST_STATUSES, channelName, hasCalendar, mergePosts, postsOf, trafficOf, type PostFormat, type PostStatus } from '../src/model.ts';
import { planLines } from '../src/planText.ts';
import { arrange, feedOrder, folded, planSite, untangle } from '../src/flow.ts';
import { checkMap } from '../src/health.ts';
import { PLATFORMS, platformById, platformOf } from '../src/platforms.ts';
import { deleteMap, readMap, readStore, recordItem, seeAgent, withStore, writeMap, writeStore, type AgentItem } from './store.ts';
import { agentOf } from '../src/agents.ts';
import { INDUSTRIES, INDUSTRY_IDS, PAGE_KINDS, PROJECTS, PROJECT_IDS, blueprint, buildSite, libraryBrief, shownStandard, type IndustryId, type PageKindId, type ProjectId } from '../src/library.ts';

const server = new McpServer({ name: 'funnelplan', version: '0.4.1' });
/** The agent that called: the one its client named when it connected. */
const agent = () => agentOf(server.server.getClientVersion()?.name);
server.server.oninitialized = () => {
  try { seeAgent(server.server.getClientVersion()?.name ?? ''); } catch { /* only a record: the tools work without it */ }
};
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const fail = (t: string) => ({ content: [{ type: 'text' as const, text: t }], isError: true });
const newId = () => Math.random().toString(36).slice(2, 10);
const kinds = z.enum(KIND_KEYS as unknown as [Kind, ...Kind[]]);
const platformIds = PLATFORMS.map((p) => p.id);
const sectionSpec = z.object({
  type: z.enum(SECTION_TYPES as unknown as [SectionType, ...SectionType[]]).describe('The kind of block'),
  title: z.string().min(1).describe('Short name of the block (shown on the site board)'),
  headline: z.string().optional().describe('The headline people read'),
  subhead: z.string().optional().describe('The line under the headline'),
  copy: z.string().optional().describe('The body words of the block'),
});
// One post on a channel's calendar. Every field is optional here so a post can be changed by its id alone; a new one needs its day and title.
const postSpec = z.object({
  id: z.string().optional().describe('The id get_map shows in [brackets], to change that post; leave it out for a new post'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('The day it goes out, yyyy-mm-dd; needed for a new post'),
  title: z.string().max(140).optional().describe('The hook or working title'),
  format: z.enum(POST_FORMATS as unknown as [PostFormat, ...PostFormat[]]).optional(),
  status: z.enum(POST_STATUSES as unknown as [PostStatus, ...PostStatus[]]).optional().describe('idea (when left out), draft, ready, or out once it is published: only when the person said so'),
  body: z.string().max(5000).optional().describe('The caption or the script'),
  url: z.string().url().optional().describe('Where the post lives once it is out (https)'),
});
/** Posts laid on a channel's calendar, or why not: only an organic channel (a social or content step) has one, and nothing is saved when a post has no real day. */
function layPosts(doc: MapDoc, id: string, posts: z.infer<typeof postSpec>[], replace: boolean) {
  const n = doc.nodes.find((x) => x.id === id);
  if (n?.type !== 'step') return `No card with id "${id}". Call get_map for the ids.`;
  // Posts left on a paid card from before ads lost their calendar: an empty replace clears them, nothing else is allowed.
  if (replace && !posts.length && !hasCalendar(n.data.kind)) { n.data.posts = undefined; return mergePosts([], []); }
  if (trafficOf(n.data.kind) === 'Paid') return `"${channelName(n.data)}" is a paid channel (an ad step): it has a budget, not a calendar, so nothing was changed. Set its budget with update_step (reach.budget); posts go on an organic channel (a social or content step).`;
  if (!hasCalendar(n.data.kind)) return `"${n.data.label}" is a ${n.data.kind} step: only an organic channel (a social or content step) has a calendar.`;
  const out = mergePosts(replace ? [] : n.data.posts, posts);
  if (out.skipped) return `${out.skipped} of the posts had no real day (yyyy-mm-dd), or went past the 400 a calendar holds: nothing was changed.`;
  n.data.posts = out.posts.length ? out.posts : undefined;
  return out;
}

function describe(doc: MapDoc) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const order = feedOrder(doc.nodes, doc.edges);
  const lines = order.map((id, i) => {
    const n = byId.get(id)!;
    if (n.type === 'decision') return `${String(i + 1).padStart(2, '0')}. [${id}] decision: ${n.data.label}`;
    const d = (n as Extract<AppNode, { type: 'step' }>).data;
    const p = platformOf(d);
    const words = wordsOf(d);
    // Every page of a site is a card: say whose home this is, or which site it belongs to.
    const site = sitePages(doc.nodes, id);
    const where = site.length < 2 ? '' : site[0].node.id === id ? `, home of a website of ${site.length} pages (get_site)` : `, a page of the website "${site[0].node.data.label}" [${site[0].node.id}]`;
    return `${String(i + 1).padStart(2, '0')}. [${id}] ${d.kind}${p ? ` on ${p.name}` : ''}: ${d.label}${d.note ? ` (${d.note})` : ''}${words ? `, ${words} words written` : ', no content yet'}${d.comments?.length ? `, ${d.comments.length} comments` : ''}${d.url ? `, live at ${d.url}` : ''}${d.todo?.length ? `, ${d.todo.length} instructions` : ''}${d.fires?.length ? `, fires: ${d.fires.join('; ')}` : ''}${d.priority ? `, priority ${d.priority}` : ''}${hasCalendar(d.kind) ? `, a channel (organic) with ${postsOf(d).length} posts on its calendar` : trafficOf(d.kind) ? ', a channel (paid): a budget, no calendar' : ''}${capturesLead(n) ? ', people leave their contact here (leads in)' : needsLead(n) && d.lead ? ', goes to a list the person owns' : ''}${where}`;
  });
  const name = (id: string) => (byId.get(id)?.data as { label?: string })?.label ?? id;
  const fold = foldNote(doc.nodes, doc.edges); // a folded site draws only its main pages in the app: said, so nobody takes the others for missing
  const arrows = doc.edges.map((e) => `${name(e.source)} [${e.source}] -> ${name(e.target)} [${e.target}]${e.label ? ` (${e.label})` : ''}${e.data?.dashed ? ' (loop back)' : ''}`);
  return `Map: ${doc.name}${doc.description ? `\n${doc.description}` : ''}${doc.goal ? `\nGoal: ${doc.goal}` : ''}${doc.topic ? `\nTopic: ${doc.topic}` : ''}\n\nPieces in the order people meet them:\n${lines.join('\n') || '(empty)'}\n\nArrows:\n${arrows.join('\n') || '(none)'}${fold ? `\n\n${fold}` : ''}`;
}

/** Read, change and save the shared map in one go, under the map's lock: a save by the app in between is never lost. */
/** A change to the open map: an error in words, or the map changed; `wrote`: the comment or note the agent wrote, for agent-items.json. */
type Change = (doc: MapDoc) => string | MapDoc | { doc: MapDoc; note: string; wrote?: { kind: AgentItem['kind']; node: string; id?: string } };
function edit(change: Change) {
  return withStore(() => editNow(change));
}
function editNow(change: Change) {
  const { doc } = readStore();
  const out = change(structuredClone(doc));
  if (typeof out === 'string') return fail(out);
  const next = 'doc' in out && 'note' in out ? out.doc : (out as MapDoc);
  const note = 'note' in out ? out.note : 'Done.';
  next.nodes = untangle(folded(next.nodes, next.edges)); // a page a folded site keeps off the map pushes no card aside (the mark is not saved)
  const saved = writeStore(next, 'claude', agent());
  if ('wrote' in out && out.wrote) recordItem(saved.doc, out.wrote.kind, out.wrote.node, agent(), out.wrote.id);
  return text(`${note}\n\n${describe(next)}`);
}

const place = (doc: MapDoc, after?: string) => {
  const a = after ? doc.nodes.find((n) => n.id === after) : undefined;
  if (a) return { x: a.position.x + 330, y: a.position.y };
  const xs = doc.nodes.map((n) => n.position.x);
  return { x: xs.length ? Math.max(...xs) + 330 : 0, y: 0 };
};

/** The plan as get_map prints it: the target, audience and niche, each channel with its numbers and forecast row, the totals, the rest of the journey, the strategy. */
const planText = (doc: MapDoc) => `Plan:\n${planLines(doc, { brief: false }).lines.join('\n')}${doc.plan?.strategy ? `\n\nStrategy:\n${doc.plan.strategy}` : ''}`;

server.registerTool('get_map', {
  description: 'Read the Funnelplan map that is open: every piece in reading order with its id, type, platform, description and whether its content is written, plus every arrow. Then its plan: the target, audience and niche, each channel (ads, posts, lists) with its budget or posts, views, clicks and forecast row (people who reach the goal, cost per result), the totals against the target, the editorial calendar (each organic channel\'s posts dated inside the plan\'s window, with their ids: the ones the forecast counts; a paid channel has a budget and no posts), the rate and days of every other step, and the strategy. Each number says whether it is the person\'s own, a published benchmark or an example assumption.',
  inputSchema: z.object({}),
}, async () => { const { doc } = readStore(); return text(`${describe(doc)}\n\n${planText(doc)}`); });

server.registerTool('new_map', {
  description: 'Start a new, empty map with a name and a one-line description. It becomes the open map, the one every other tool works on. The map that was open is not replaced: it stays in the person\'s maps, and they open it again from the map menu in the app.',
  inputSchema: z.object({ name: z.string().min(1), description: z.string().optional() }),
}, async ({ name, description }) => {
  // The map that was open is filed in the library first (with the app closed nobody else would), or dropped while it
  // is still blank, as the app does. Then the new one, with an id of its own, takes its place in map.json: the app
  // sees the other id and opens it as another map.
  const was = withStore(() => { // under the lock: a save by the app meanwhile is filed, not lost
    const { doc } = readStore();
    if (!isBlank(doc)) writeMap(doc.id ?? newMapId(), doc);
    else if (doc.id && isBlank(readMap(doc.id)?.doc ?? doc)) deleteMap(doc.id); // only an entry that is itself blank
    writeStore({ version: 1, id: newMapId(), name, description, nodes: [], edges: [] }, 'claude', agent());
    return doc;
  });
  return text(`New map "${name}" started.${isBlank(was) ? '' : ` The map that was open ("${was.name}") is kept in the person's maps.`}`);
});

server.registerTool('set_brief', {
  description: 'Set the brief and the plan of the map: the goal (the outcome the journey is for), the topic (what it is about), the audience (who it is for), the niche (it picks the published benchmarks used where a number is empty), the window in days that budgets and posts are planned over, the target (how many people should reach the goal in that window) and the strategy text. Only what you pass changes; an empty text removes it. Claude writes every step and instruction from the goal and the topic.',
  inputSchema: z.object({
    goal: z.string().optional(), topic: z.string().optional(), audience: z.string().optional(),
    niche: z.enum(NICHES as unknown as [Niche, ...Niche[]]).optional().describe('The industry: all, legal, saas, services (B2B, agencies, consulting), education (coaching, courses), ecommerce, local, health, finance, realestate'),
    days: z.number().int().min(1).max(365).optional().describe('The window the plan covers, in days (30 when never set)'),
    target: z.number().min(0).optional().describe('How many people should reach the goal in the window'),
    strategy: z.string().optional().describe('The strategy: what each channel is for, why the budget is split this way, the content rhythm, what to measure each week, the weakest assumption'),
  }),
}, async ({ goal, topic, audience, niche, days, target, strategy }) => edit((doc) => {
  if (goal !== undefined) doc.goal = goal || undefined;
  if (topic !== undefined) doc.topic = topic || undefined;
  doc.plan = compact({ ...doc.plan, ...(audience !== undefined && { audience: audience || undefined }), ...(niche && { niche }), ...(days && { days }), ...(target !== undefined && { target }), ...(strategy !== undefined && { strategy: strategy || undefined }) });
  return { doc, note: `Brief updated.\n\n${planText(doc)}` };
}));

server.registerTool('add_step', {
  description: 'Add a card (a touchpoint) to the map. Give `after` to place it right after an existing piece and connect them.',
  inputSchema: z.object({
    label: z.string().min(1).describe('Short title, 2 to 5 words. An ad, social or content step is a channel, never a single post: its label is the channel\'s name alone ("Instagram", "Meta", "Google Ads") with its platform set. Posts go on the calendar of an organic channel, a social or content step (plan_posts); a paid one, an ad step, has a budget instead (update_step, reach.budget)'),
    kind: kinds.describe('Touchpoint type'),
    description: z.string().optional().describe('One sentence on what happens here'),
    platform: z.enum(platformIds as [string, ...string[]]).optional().describe('The channel or tool it happens on, if any'),
    after: z.string().optional().describe('Id of the piece it follows'),
    content: z.string().optional().describe('The content itself: the email, the ad copy, the page outline'),
    sections: z.array(sectionSpec).optional().describe('For a page or form: its sections top to bottom, each {type, title, copy?}'),
  }),
}, async ({ label, kind, description, platform, after, content, sections }) => edit((doc) => {
  if (after && !doc.nodes.some((n) => n.id === after)) return `No piece with id "${after}". Call get_map for the ids.`;
  const id = newId();
  const data: StepData = { label, kind, color: KIND_COLOR[kind] };
  if (description) data.note = description;
  if (platform) data.platform = platform;
  if (content) data.body = content;
  if (sections?.length && hasSections(kind)) data.sections = toSections(sections);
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
  description: 'Change a card: its title, description, type, platform, color, a page\'s sections, what fires when someone gets there, whether people leave their contact there (lead), its reach (what it brings in by itself over the plan\'s window: an ad\'s budget, the posts published, the people a list reaches), or an organic channel\'s whole calendar (posts: it replaces every post; to add some or change one, use plan_posts). Every page of a site is a card, so this works on each of them. Read the forecast back with get_map.',
  inputSchema: z.object({
    id: z.string(), label: z.string().optional(), description: z.string().optional(), kind: kinds.optional(),
    platform: z.string().optional().describe('A platform id, or "none" to show no platform on the card'),
    color: z.enum(Object.keys(COLORS) as [Color, ...Color[]]).optional(),
    sections: z.array(sectionSpec).optional().describe('For a page or form: its sections, top to bottom; [] removes them'),
    url: z.string().url().optional().describe('For a page or form: its live address, shown embedded in the app'),
    todo: z.array(z.string()).optional().describe('How to carry the step out: three short instructions; [] removes them'),
    priority: z.enum(['now', 'next', 'later', '']).optional().describe('A proposal\'s turn in the plan (a card whose description starts with "Proposed: "): now, next or later; "" removes it'),
    fires: z.array(z.string().max(80)).max(8).optional().describe('What is tracked or triggered when someone gets here, one short line each, such as "Meta Pixel: Lead", "Google Ads: conversion", "CRM: save the contact", "Email sequence starts"; [] removes them'),
    lead: z.boolean().optional().describe('Whether people leave their contact here and become leads. Leave it out for the default: yes for a form, a booking, a payment, a page with a form section and a thank-you page, no for the rest. Only a lead can get an email, a message or a call. On an email, a message or a call, true says it goes to a list the person already owns (cold outreach): only when they said so'),
    reach: z.object({
      budget: z.number().min(0).optional().describe('Money spent on this step in the window'),
      cpm: z.number().positive().optional().describe('Cost per 1,000 views; leave it out to use the published figure for the platform'),
      cpc: z.number().positive().optional().describe('Cost per click, for channels bought by the click (search)'),
      posts: z.number().int().min(0).optional().describe('Pieces published in the window. Leave it out when the channel has posts on its calendar: the ones dated inside the window are counted; a number here wins over them'),
      views: z.number().min(0).optional().describe('Views per post; with no posts, the people reached once (a list, an audience)'),
      followers: z.number().min(0).optional().describe('Followers of the account: it picks the published views per post'),
    }).optional().describe('For an ad, posts, content, an email, a message, a community or a call: the numbers it brings people in with. The numbers given replace the ones there; {} removes them all. Never put a number the person did not give you: an empty one uses a published benchmark where there is one'),
    posts: z.array(postSpec).max(400).optional().describe('For an organic channel (a social or content step): its whole editorial calendar, replacing the posts there; [] removes them all. Each new post needs its date and title. A paid channel (an ad step) has no calendar: it is refused'),
  }),
}, async ({ id, label, description, kind, platform, color, sections, url, todo, fires, lead, reach, posts, priority }) => edit((doc) => {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n) return `No piece with id "${id}".`;
  if (n.type === 'decision') { if (label) n.data.label = label; return { doc, note: 'Decision updated.' }; }
  if (n.type !== 'step') return 'Only cards and decisions can be updated.';
  if (platform && platform !== 'none' && !platformById(platform)) return `Unknown platform "${platform}". Known: ${platformIds.join(', ')}.`;
  if (kind) n.data.kind = kind; // first: whether the step has a calendar depends on it
  if (posts) { const laid = layPosts(doc, id, posts, true); if (typeof laid === 'string') return laid; }
  Object.assign(n.data, { ...(label && { label }), ...(description !== undefined && { note: description || undefined }), ...(kind && { kind }), ...(platform && { platform }), ...(color && { color }), ...(sections && { sections: sections.length ? toSections(sections) : undefined }), ...(url && { url }), ...(todo && { todo: todo.length ? todo : undefined }), ...(fires && { fires: fires.length ? fires : undefined }), ...(lead !== undefined && { lead }), ...(priority !== undefined && { priority: priority || undefined }), ...(reach && { reach: Object.keys(reach).length ? { ...n.data.reach, ...reach } : undefined }) });
  return { doc, note: `Updated "${n.data.label}".` };
}));

server.registerTool('plan_posts', {
  description: 'Lay posts on the editorial calendar of an organic channel (a social or content step; a paid channel, an ad step, has a budget and no calendar, and is refused): each on the day it goes out, with its hook as the title, a format, and when written its caption or script. A post with an id the calendar already has (get_map shows them in [brackets]) is changed, only in the fields given: its day, its status, its text. Every other post is added. The posts dated inside the plan\'s window are the ones the forecast counts. Never invent a result or a number in a post, and mark one "out" only when the person said it was published.',
  inputSchema: z.object({
    step: z.string().describe('Id of the organic channel step, from get_map'),
    posts: z.array(postSpec).min(1).max(400),
  }),
}, async ({ step, posts }) => edit((doc) => {
  const laid = layPosts(doc, step, posts, false);
  if (typeof laid === 'string') return laid;
  const n = doc.nodes.find((x) => x.id === step)!;
  return { doc, note: `${laid.added} post${laid.added === 1 ? '' : 's'} added and ${laid.updated} changed on the calendar of "${channelName(n.data as StepData)}": ${laid.posts.length} in all.\n\n${planText(doc)}` };
}));

server.registerTool('write_content', {
  description: `Write the content of a card: the actual email, ad copy, script or post. Replaces what was there. Emails and ads also have named fields (${Object.entries(FIELDS).map(([k, f]) => `${k}: ${f!.map((x) => x.key).join(', ')}`).join('; ')}). A page's words go in its sections (update_step or plan_site).`,
  inputSchema: z.object({
    id: z.string(), text: z.string().min(1).describe("The main text: the email body, the ad's primary text"),
    fields: z.record(z.string(), z.string()).optional().describe('Named fields, such as {"subject": "…", "preview": "…"}; an empty text removes one'),
  }),
}, async ({ id, text: body, fields }) => edit((doc) => {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n || n.type !== 'step') return `No card with id "${id}".`;
  n.data.body = body;
  if (fields) n.data.fields = { ...n.data.fields, ...fields }; // empty ones are dropped when the map is saved
  return { doc, note: `Content written for "${n.data.label}".` };
}));

server.registerTool('add_comment', {
  description: 'Leave a comment on a card, shown on the card and in its panel as yours: the app names the agent you are (Claude, Codex, Gemini…) from the client you run in.',
  inputSchema: z.object({ id: z.string(), text: z.string().min(1).max(2000).describe('Up to 2000 characters, as the map keeps them') }),
}, async ({ id, text: body }) => edit((doc) => {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n || n.type !== 'step') return `No card with id "${id}".`;
  const c = { id: newId(), text: body, at: Date.now(), by: 'claude' as const, agent: agent() };
  n.data.comments = [...(n.data.comments ?? []), c];
  doc.id ??= newMapId(); // the record says on which map: a map from before ids gets one
  return { doc, note: `Comment added on "${n.data.label}".`, wrote: { kind: 'comment', node: id, id: c.id } };
}));

server.registerTool('add_note', {
  description: 'Put a sticky note on the canvas, signed with the agent you are: a thought, a question or a reminder that is not a step of the journey. Optionally next to a piece.',
  inputSchema: z.object({
    text: z.string().min(1).max(2000).describe('Up to 2000 characters, as the map keeps them'), near: z.string().optional().describe('Id of the piece it sits above'),
    color: z.enum(Object.keys(NOTE_COLORS) as [NoteColor, ...NoteColor[]]).optional().describe('The note colour; amber when left out'),
  }),
}, async ({ text: body, near, color }) => edit((doc) => {
  const a = near ? doc.nodes.find((n) => n.id === near) : undefined;
  if (near && !a) return `No piece with id "${near}".`;
  const id = newId();
  const position = a ? { x: a.position.x, y: a.position.y - 220 } : place(doc);
  doc.nodes.push({ id, type: 'note', position, width: 180, height: 180, data: { text: body, ...(color && { color }), by: 'claude', agent: agent() } });
  doc.id ??= newMapId();
  return { doc, note: `Note added with id ${id}.`, wrote: { kind: 'note', node: id } };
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
  description: 'Delete a piece and its arrows. The pages under a deleted page hang from the page above it; the pages of a deleted home stay, each on its own.',
  inputSchema: z.object({ id: z.string() }),
}, async ({ id }) => edit((doc) => {
  if (!doc.nodes.some((n) => n.id === id)) return `No piece with id "${id}".`;
  doc.nodes = unhook(doc.nodes.filter((n) => n.id !== id), doc.nodes.filter((n) => n.id === id));
  doc.edges = doc.edges.filter((e) => e.source !== id && e.target !== id);
  return { doc, note: 'Removed.' };
}));

server.registerTool('arrange', {
  description: 'Lay the whole map out again, left to right (horizontal) or top to bottom (vertical).',
  inputSchema: z.object({ direction: z.enum(['horizontal', 'vertical']) }),
}, async ({ direction }) => edit((doc) => {
  const out = arrange(folded(doc.nodes, doc.edges), doc.edges, direction === 'horizontal' ? 'LR' : 'TB'); // as in the app: the cards that show
  return { doc: { ...doc, nodes: out.nodes, edges: out.edges }, note: `Arranged ${direction}ly.` };
}));

server.registerTool('check_map', {
  description: 'Run the map health check: a score out of 100 and what to fix (missing goal, dead ends, unconnected pieces, decisions without Yes/No, an email, message or call that can reach people who never left their contact...).',
  inputSchema: z.object({}),
}, async () => {
  const { doc } = readStore(); // one read: nodes and edges from the same version
  const h = checkMap(doc.nodes, doc.edges, doc.plan);
  return text(`Health: ${h.score ?? 'not scored (no arrows)'}\n${h.issues.map((i) => `- [${i.level}] ${i.title}: ${i.why}${i.ids.length ? ` Pieces: ${i.ids.join(', ')}` : ''}`).join('\n') || 'Nothing to fix.'}`);
});

const sectionLines = (list: Section[], ind: string) => list.map((s, i) =>
  `${ind}${i + 1}. ${SECTION_NAMES[s.type]}: ${s.title}${s.headline ? `\n${ind}   Headline: ${s.headline}` : ''}${s.subhead ? `\n${ind}   Subhead: ${s.subhead}` : ''}${s.copy ? `\n${ind}   Copy: ${s.copy.replace(/\s+/g, ' ')}` : ''}${s.visual ? `\n${ind}   Visual: ${s.visual}` : ''}${s.cta ? `\n${ind}   Button: "${s.cta.text}"${s.cta.to ? ` -> ${s.cta.to}` : ''}` : ''}`);

server.registerTool('get_site', {
  description: 'Read the website a page or form card belongs to: its pages as a tree, with each page\'s goal, what fires there and its sections top to bottom with their copy, plus the standard pages (404, privacy, cookies, terms). Every page is a card on the map: its id works with update_step, write_content, add_comment and connect.',
  inputSchema: z.object({ stepId: z.string().describe('Id of any page or form card of the site, from get_map') }),
}, async ({ stepId }) => {
  const nodes = readStore().doc.nodes;
  const site = sitePages(nodes, stepId);
  if (!site.length) return fail(`No page or form card with id "${stepId}". Call get_map for the ids.`);
  const home = site[0].node;
  // Every site has the four standard pages: listed for a site of two pages or more, or once one of them was edited.
  const std = shownStandard(nodes, home.id).flatMap((p) => [`- [${p.id}] ${UTILITY_NAMES[p.utility]}: ${p.title}`, ...sectionLines(p.sections, '    ')]);
  if (site.length === 1 && !home.data.sections?.length && !std.length) return text(`"${home.data.label}" is a page on its own with no sections yet: plan its site with plan_site, or start it from the library with start_site.`);
  const tree = site.flatMap(({ node, depth }) => {
    const ind = '  '.repeat(depth);
    const d = node.data;
    return [`${ind}- [${node.id}] ${d.label}${d.page?.kind ? ` (${d.page.kind})` : ''}${d.note ? `. Goal: ${d.note}` : ''}${d.fires?.length ? `. Fires: ${d.fires.join('; ')}` : ''}`, ...sectionLines(d.sections ?? [], `${ind}    `)];
  });
  return text(`Website of "${home.data.label}", ${site.length} page${site.length > 1 ? 's' : ''}, each one a card on the map. The first is the home.${libraryBrief(home.data.site) ? ` ${libraryBrief(home.data.site)}` : ''}\n\n${tree.join('\n')}${std.length ? `\n\nStandard pages (every site has these four; they are not cards):\n${std.join('\n')}` : ''}`);
});

server.registerTool('plan_site', {
  description: 'Plan the website a page or form card belongs to: replaces its pages and sections (standard pages are kept). The first page is the home, the card the site starts from; every other page names its parent by id or title and becomes a card of its own on the map, hanging from that parent. A page planned with the id get_site gave keeps its card and everything on it; pages left out are removed with their arrows. Join pages people move between with connect. A single landing page is one page.',
  inputSchema: z.object({
    stepId: z.string().describe('Id of any page or form card of the site, from get_map'),
    pages: z.array(z.object({
      id: z.string().optional().describe('The card id from get_site, to keep that page; leave it out for a new page'),
      title: z.string().min(1),
      kind: z.string().optional().describe('landing, about, pricing, blog, contact...'),
      parent: z.string().optional().describe('Id or title of the parent page; empty for the first page'),
      goal: z.string().optional().describe('What the page must get done, one sentence'),
      sections: z.array(sectionSpec).describe('Top to bottom'),
    })).min(1).max(60),
  }),
}, async ({ stepId, pages }) => edit((doc) => {
  const home = sitePages(doc.nodes, stepId)[0]?.node;
  const out = home && planSite(doc.nodes, doc.edges, home.id, pages);
  if (!out) return `No page or form card with id "${stepId}". Call get_map for the ids.`;
  return { doc: { ...doc, ...out }, note: `Website of "${home.data.label}" planned: ${sitePages(out.nodes, home.id).length} pages, each a card on the map.` };
}));

server.registerTool('list_library', {
  description: 'List the library of ready pages: project types (each a starter tree of pages), industries (how they rename and adjust pages and sections) and every page kind with its default sections. Start a site from it with start_site.',
  inputSchema: z.object({}),
}, async () => {
  const projects = PROJECT_IDS.map((id) => `- ${id}: ${PROJECTS[id].label}. ${PROJECTS[id].description}. Pages: ${blueprint(id).map((p) => p.title).join(', ')}`);
  const industries = INDUSTRY_IDS.map((id) => `- ${id}: ${INDUSTRIES[id].label}${INDUSTRIES[id].note ? `. ${INDUSTRIES[id].note}` : ''}`);
  const kinds = (Object.keys(PAGE_KINDS) as PageKindId[]).map((k) => `- ${k}: ${PAGE_KINDS[k].label}. ${PAGE_KINDS[k].description} Sections: ${PAGE_KINDS[k].sections.map((s) => `${SECTION_NAMES[s.type]} "${s.title}"`).join(', ')}`);
  return text(`Project types:\n${projects.join('\n')}\n\nIndustries:\n${industries.join('\n')}\n\nPage kinds:\n${kinds.join('\n')}`);
});

server.registerTool('start_site', {
  description: 'Start the website a page or form card belongs to from the library: a project type and an industry give its pages and their sections. Replaces its pages (standard pages are kept; the person can undo in the app). The first page is the home; every other page becomes a card of its own on the map. A funnel (every project type but website) comes with its pages already joined by arrows in the order people meet them.',
  inputSchema: z.object({
    stepId: z.string().describe('Id of any page or form card of the site, from get_map'),
    project: z.enum(PROJECT_IDS as unknown as [ProjectId, ...ProjectId[]]).describe('Project type, from list_library'),
    industry: z.enum(INDUSTRY_IDS as unknown as [IndustryId, ...IndustryId[]]).optional().describe('Industry, from list_library; general when left out'),
  }),
}, async ({ stepId, project, industry = 'general' }) => edit((doc) => {
  const home = sitePages(doc.nodes, stepId)[0]?.node;
  const out = home && buildSite(doc.nodes, doc.edges, home.id, project, industry);
  if (!out) return `No page or form card with id "${stepId}". Call get_map for the ids.`;
  return { doc: { ...doc, ...out }, note: `Website of "${home.data.label}" started from the library (${PROJECTS[project].label}, ${INDUSTRIES[industry].label}): ${sitePages(out.nodes, home.id).length} pages, each a card on the map. Read it with get_site.` };
}));

await server.connect(new StdioServerTransport());
