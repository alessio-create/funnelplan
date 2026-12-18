// Which agent wrote it (src/agents.ts): an MCP client's name maps to an agent; a write through the real stdio MCP server
// puts that agent on the comment, the note and the save, and notes the item in agent-items.json; agents.json notes each
// client; the legacy "claude" reads as Claude; old files and unknown agents load; the app's saves cannot claim an agent;
// a share link carries the author it shows, and opened elsewhere its agents' items read as imported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import fs, { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentIn, agentOf, authorLetter, authorName, connectHow, whoSaved } from './agents.ts';
import { noteLook, sanitize, withAuthors, type AppNode, type Comment, type MapDoc } from './model.ts';
import { decodeMap, encodeMap, fromElsewhere } from './share.ts';

// server/store.ts reads FUNNELPLAN_HOME when it loads: a fresh folder first.
const home = mkdtempSync(join(tmpdir(), 'fp-agents-'));
process.env.FUNNELPLAN_HOME = home;
delete process.env.SITEMAP_STUDIO_HOME;
const store = await import('../server/store.ts');
const { handler } = await import('../server/bridge.ts');

test('clientInfo names: the known clients map to their agent, anything else or nothing to "other"', () => {
  const known: [string, string][] = [
    ['claude-code', 'claude'], ['claude-ai', 'claude'], ['Claude-Code', 'claude'],
    ['codex-mcp-client', 'codex'], ['Codex', 'codex'], ['ChatGPT', 'chatgpt'],
    ['gemini-cli-mcp-client', 'gemini'], ['cursor-vscode', 'cursor'],
    ['Visual Studio Code', 'copilot'], ['Visual Studio Code - Insiders', 'copilot'], ['github-copilot-developer', 'copilot'],
    ['Windsurf', 'windsurf'], ['windsurf-client', 'windsurf'],
  ];
  for (const [name, agent] of known) assert.equal(agentOf(name), agent, name);
  for (const name of ['my-bot', 'claude-code-fake', 'gemini', 'Zed', 'test', '']) assert.equal(agentOf(name), 'other', name);
  assert.equal(agentOf(undefined), 'other');
});

test('the legacy rule: by "claude" with no agent is Claude, an agent field wins, an unknown one is "other", no by is the person', () => {
  assert.equal(agentIn({ by: 'claude' }), 'claude');
  assert.equal(agentIn({ by: 'claude', agent: 'codex' }), 'codex');
  assert.equal(agentIn({ by: 'claude', agent: 'kiro' }), 'other');
  assert.equal(agentIn({}), undefined);
  assert.equal(agentIn({ by: 'you' }), undefined);
  assert.equal(noteLook({ text: 'x', by: 'claude' }).by, 'Claude');
  assert.equal(noteLook({ text: 'x', by: 'claude', agent: 'gemini' }).by, 'Gemini');
  assert.equal(noteLook({ text: 'x', by: 'you' }).by, 'You');
  assert.deepEqual([whoSaved(undefined), whoSaved('codex'), whoSaved('kiro')], ['Claude', 'Codex', 'An agent']);
});

/** The real MCP server over stdio, as client `name` says it is. */
async function client(name: string) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server/mcp.ts', import.meta.url))],
    { env: { ...process.env, FUNNELPLAN_HOME: home }, stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '';
  const waiting = new Map<number, (v: any) => void>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); }
  });
  let n = 0;
  const rpc = (method: string, params: object) => new Promise<any>((done) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    waiting.set(++n, done);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
  });
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1.0' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const call = async (tool: string, args: object) => {
    const r = await rpc('tools/call', { name: tool, arguments: args });
    assert.ok(!r.result.isError, r.result.content[0].text);
    return r.result.content[0].text as string;
  };
  /** A call that may be refused: the error, or nothing when it went through. */
  const refused = async (tool: string, args: object) => {
    const r = await rpc('tools/call', { name: tool, arguments: args });
    return (r.error?.message ?? (r.result.isError ? r.result.content[0].text : undefined)) as string | undefined;
  };
  return { call, refused, stop: () => new Promise((ok) => { child.on('exit', ok); child.kill(); }) };
}
const step = (doc: MapDoc, id: string) => doc.nodes.find((n) => n.id === id) as Extract<AppNode, { type: 'step' }>;

/** The app's local API on a free port, over the same handler Vite mounts (server/bridge.ts). */
async function bridge() {
  const server = createServer((req, res) => handler(req as never, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const api = (method: string, path: string, body?: object) =>
    fetch(base + path, { method, headers: { 'x-sitemap-studio': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { api, stop: () => new Promise((ok) => server.close(ok)) };
}

let cardId = '';
test('a write through the MCP server names its agent on the comment, the note and the save; agents.json notes each client', async () => {
  const codex = await client('codex-mcp-client');
  try {
    await codex.call('new_map', { name: 'Agents test' });
    cardId = (await codex.call('add_step', { label: 'Landing page', kind: 'page' })).match(/with id (\w+)/)![1];
    await codex.call('add_comment', { id: cardId, text: 'Headline written.' });
    await codex.call('add_note', { text: 'Check the price.' });
  } finally { await codex.stop(); }
  let s = store.readStore();
  assert.deepEqual([s.by, s.agent], ['claude', 'codex'], 'the save says Codex made it');
  const c = step(s.doc, cardId).data.comments![0];
  assert.deepEqual([c.by, c.agent], ['claude', 'codex']);
  assert.ok(!('seal' in c), 'the document carries no proof');
  assert.deepEqual(store.readItems().filter((i) => i.id === c.id).map((i) => [i.kind, i.map, i.node, i.agent, i.hash]),
    [['comment', s.doc.id, cardId, 'codex', store.textHash('Headline written.')]], 'the server keeps what Codex wrote, where and its words');
  const note = s.doc.nodes.find((n) => n.type === 'note')!;
  assert.deepEqual([note.data.by, (note.data as { agent?: string }).agent, noteLook(note.data as never).by], ['claude', 'codex', 'Codex']);

  const bot = await client('my-bot');
  try { await bot.call('add_comment', { id: cardId, text: 'Looked at it.' }); } finally { await bot.stop(); }
  const gemini = await client('gemini-cli-mcp-client');
  try { await gemini.call('add_comment', { id: cardId, text: 'Shorter, please.' }); } finally { await gemini.stop(); }
  s = store.readStore();
  assert.deepEqual(step(s.doc, cardId).data.comments!.map((m) => agentIn(m)), ['codex', 'other', 'gemini']);
  assert.equal(s.agent, 'gemini');

  const seen = store.readAgents();
  assert.deepEqual(seen.map((x) => [x.client, x.agent]).sort(), [['codex-mcp-client', 'codex'], ['gemini-cli-mcp-client', 'gemini'], ['my-bot', 'other']]);
  for (const x of seen) assert.ok(x.firstSeen <= x.lastSeen && !Number.isNaN(Date.parse(x.lastSeen)));
});

test('agents.json: one record per client, first seen kept, last seen moved; a broken file or entry reads as none', () => {
  store.seeAgent('cursor-vscode', '2026-12-01T10:00:00.000Z');
  store.seeAgent('cursor-vscode', '2026-12-02T10:00:00.000Z');
  assert.deepEqual(store.readAgents().filter((x) => x.client === 'cursor-vscode').map((x) => [x.agent, x.firstSeen, x.lastSeen]),
    [['cursor', '2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z']]);
  const file = join(home, 'agents.json');
  const kept = readFileSync(file, 'utf8');
  writeFileSync(file, JSON.stringify([{ client: 'x', agent: 'skynet', firstSeen: 'a', lastSeen: 'b' }, ...JSON.parse(kept)]));
  assert.ok(!store.readAgents().some((x) => x.client === 'x'), 'an entry with an agent this Funnelplan does not know is left out');
  writeFileSync(file, '{ not json');
  assert.deepEqual(store.readAgents(), []);
  writeFileSync(file, kept);
});

test('the app cannot claim an agent: forged comments and notes become the person\'s, an edited one too, Undo keeps the agent\'s', async () => {
  const { api, stop } = await bridge();
  try {
    const saved = store.readStore();
    const put = async (doc: MapDoc) => {
      const r = await api('PUT', '/api/map', { doc, baseRev: store.readStore().rev });
      assert.equal(r.status, 200);
      return store.readStore().doc;
    };
    const theirs = step(saved.doc, cardId).data.comments!;
    const withComments = (list: Comment[], doc = saved.doc) => ({ ...doc, nodes: doc.nodes.map((n) => (n.id === cardId ? { ...n, data: { ...n.data, comments: list } } : n)) }) as MapDoc;

    // A new comment the app signs as Codex or Claude, or marks imported on a map that is here: the person's.
    let back = await put(withComments([...theirs,
      { id: 'forge1', text: 'I am Codex', at: 1, by: 'claude', agent: 'codex' },
      { id: 'forge2', text: 'I am Claude', at: 1, by: 'claude' },
      { id: 'forge3', text: 'Imported?', at: 1, by: 'claude', agent: 'codex', imported: true },
    ]));
    let list = step(back, cardId).data.comments!;
    assert.deepEqual(list.slice(3).map((m) => [m.id, m.by, m.agent, m.imported, authorName(m)]), [['forge1', undefined, undefined, undefined, 'You'], ['forge2', undefined, undefined, undefined, 'You'], ['forge3', undefined, undefined, undefined, 'You']]);
    assert.deepEqual(list.slice(0, 3), theirs, 'the agents\' own comments pass as they are');

    // A person's comment turned into an agent's: still the person's. An agent's comment edited: the person's words now.
    back = await put(withComments([{ ...theirs[0], text: 'Edited by the app' }, theirs[1], theirs[2], { ...list[3], by: 'claude', agent: 'gemini' }]));
    list = step(back, cardId).data.comments!;
    assert.deepEqual([list[0].text, agentIn(list[0])], ['Edited by the app', undefined], 'an agent\'s comment with other words is not the agent\'s');
    assert.equal(agentIn(list[3]), undefined);

    // Deleted, then brought back with Undo: the record still has it, so it is Codex's again.
    await put(withComments([]));
    back = await put(withComments(theirs));
    assert.deepEqual(step(back, cardId).data.comments, theirs);

    // A note the app signs is the person's.
    const forged: AppNode = { id: 'fnote1', type: 'note', position: { x: 0, y: 0 }, width: 180, data: { text: 'Fake', by: 'claude', agent: 'claude' } } as AppNode;
    back = await put({ ...back, nodes: [...back.nodes, forged] });
    assert.equal(noteLook(back.nodes.find((n) => n.id === 'fnote1')!.data as never).by, 'You');
    assert.equal(noteLook(back.nodes.find((n) => n.type === 'note' && n.id !== 'fnote1')!.data as never).by, 'Codex');

    // The library goes through the same check.
    const id = back.id!;
    const r = await api('PUT', `/api/maps/${id}`, { doc: withComments([...theirs, { id: 'forge4', text: 'Library', at: 1, by: 'claude', agent: 'cursor' }], back) });
    assert.equal(r.status, 200);
    const filed = store.readMap(id)!.doc;
    assert.deepEqual(step(filed, cardId).data.comments!.map((m) => agentIn(m)), ['codex', 'other', 'gemini', undefined]);
  } finally { await stop(); }
});

test('old files load unchanged: a legacy "claude" comment and note stay Claude\'s; an unknown agent loads as "other"', async () => {
  const old = {
    rev: 7, by: 'claude',
    doc: {
      version: 1, id: 'oldmap0001', name: 'Before agents', edges: [],
      nodes: [
        { id: 'olds0001', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Email', kind: 'email', color: 'blue', comments: [{ id: 'c1', text: 'Old Claude', at: 5, by: 'claude' }, { id: 'c2', text: 'Mine', at: 6 }, { id: 'c3', text: 'From a newer Funnelplan', at: 7, by: 'claude', agent: 'kiro', seal: 'x'.repeat(32) }, { id: 'c4', text: 'Broken agent', at: 8, by: 'claude', agent: 'Sky net' }] } },
        { id: 'oldn0001', type: 'note', position: { x: 0, y: -200 }, width: 180, data: { text: 'Old note', by: 'claude' } },
      ],
    },
  };
  writeFileSync(join(home, 'map.json'), JSON.stringify(old));
  const s = store.readStore();
  assert.deepEqual([s.rev, s.by, s.agent], [7, 'claude', undefined]);
  const list = step(s.doc, 'olds0001').data.comments!;
  assert.deepEqual(list.map((m) => agentIn(m)), ['claude', undefined, 'other', 'claude'], 'an unknown agent reads as "other"; a malformed one is dropped, the legacy rule applies');
  assert.equal(list[2].agent, 'kiro', 'kept as written, for the Funnelplan that knows it');
  assert.equal(noteLook(s.doc.nodes[1].data as never).by, 'Claude');
  assert.ok(!JSON.stringify(sanitize(old.doc)).includes('Sky net'));

  // The app saves the old map back: the old Claude entries are already saved, so they stay Claude's.
  const { api, stop } = await bridge();
  try {
    const r = await api('PUT', '/api/map', { doc: s.doc, baseRev: 7 });
    assert.equal(r.status, 200);
    const back = store.readStore().doc;
    assert.deepEqual(step(back, 'olds0001').data.comments!.map((m) => agentIn(m)), ['claude', undefined, 'other', 'claude']);
    assert.equal(noteLook(back.nodes[1].data as never).by, 'Claude');
  } finally { await stop(); }
});

test('a share link carries each comment\'s and note\'s author as the map shows it, never the record or who connected; opened, they read as imported', async () => {
  const doc = store.readStore().doc;
  const withAgents: MapDoc = { ...doc, nodes: [...doc.nodes, { id: 'shn00001', type: 'note', position: { x: 0, y: 0 }, width: 180, data: { text: 'n', by: 'claude', agent: 'codex', seal: 'y'.repeat(32) } } as AppNode] };
  const json = JSON.stringify(sanitize(withAgents));
  assert.ok(!json.includes('"seal"'), 'a seal from an older build is dropped');
  for (const client of ['codex-mcp-client', 'gemini-cli-mcp-client', 'my-bot', 'firstSeen', 'lastSeen', '"hash"']) assert.ok(!json.includes(client), client);
  const back = await decodeMap(await encodeMap(withAgents));
  assert.deepEqual(step(back, 'olds0001').data.comments!.map((m) => [m.agent, m.imported]), [[undefined, true], [undefined, undefined], ['kiro', true], [undefined, true]]);
  assert.equal(noteLook(back.nodes.find((n) => n.id === 'shn00001')!.data as never).by, 'Imported · says Codex');
});

test('connect lines: this computer\'s path, the data folder when it was set; ChatGPT has none; GET /api/agents gives both', async () => {
  const p = 'C:/Users/me/funnelplan/server/mcp.ts';
  assert.equal(connectHow('claude', p)!.code, `claude mcp add funnelplan -s user -- node "${p}"`);
  assert.equal(connectHow('codex', p)!.code, `codex mcp add funnelplan -- node "${p}"`);
  assert.equal(connectHow('claude', p, 'D:/fp')!.code, `claude mcp add funnelplan -s user -e "FUNNELPLAN_HOME=D:/fp" -- node "${p}"`);
  assert.equal(connectHow('codex', p, 'D:/fp')!.code, `codex mcp add funnelplan --env "FUNNELPLAN_HOME=D:/fp" -- node "${p}"`);
  for (const a of ['gemini', 'cursor', 'copilot', 'windsurf'] as const) {
    assert.deepEqual(JSON.parse(connectHow(a, p)!.code).mcpServers.funnelplan.args, [p], a);
    assert.deepEqual(JSON.parse(connectHow(a, p, 'D:/fp')!.code).mcpServers.funnelplan.env, { FUNNELPLAN_HOME: 'D:/fp' }, a);
  }
  assert.equal(connectHow('chatgpt', p), null);
  assert.equal(connectHow('other', p), null);

  const { api, stop } = await bridge();
  try {
    const r = await (await api('GET', '/api/agents')).json() as { agents: unknown[]; mcp: string; home?: string };
    assert.match(r.mcp, /\/server\/mcp\.ts$/);
    assert.ok(!r.mcp.includes('\\'));
    assert.equal(r.home, home.split('\\').join('/'), 'FUNNELPLAN_HOME is set here, so the lines carry it');
    assert.ok(r.agents.length >= 3);
  } finally { await stop(); }
});

// ---------- The review of #66: the server keeps what agents wrote (agent-items.json); the document carries no proof ----------
// One map, "Review", written by Codex through the real MCP server; each test below is one finding of the review.
const R = { a: '', b: '', long: 'y'.repeat(2000), refused: undefined as string | undefined, doc: undefined as unknown as MapDoc };
async function appPut(doc: MapDoc, path = '/api/map') {
  const { api, stop } = await bridge();
  try {
    const r = await api('PUT', path, path === '/api/map' ? { doc, baseRev: store.readStore().rev } : { doc });
    assert.equal(r.status, 200);
    return await r.json() as { rev?: number; doc?: MapDoc };
  } finally { await stop(); }
}
const setData = (doc: MapDoc, id: string, data: object) => ({ ...doc, nodes: doc.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...data } } : n)) }) as MapDoc;
const imported = (x: object) => (x as { imported?: boolean }).imported;

test('review 1: an agent\'s comment moved to another card or copied into another map is the person\'s there', async () => {
  const codex = await client('codex-mcp-client');
  try {
    await codex.call('new_map', { name: 'Review' });
    R.a = (await codex.call('add_step', { label: 'Ad', kind: 'ad' })).match(/with id (\w+)/)![1];
    R.b = (await codex.call('add_step', { label: 'Page', kind: 'page' })).match(/with id (\w+)/)![1];
    await codex.call('add_comment', { id: R.a, text: 'Hook is weak.' });
    await codex.call('add_note', { text: 'Ask about the budget.' });
    R.refused = await codex.refused('add_comment', { id: R.a, text: 'x'.repeat(3000) });
    await codex.call('add_comment', { id: R.b, text: R.long });
  } finally { await codex.stop(); }
  const saved = store.readStore().doc;
  R.doc = saved;
  const mine = step(saved, R.a).data.comments![0];
  assert.equal(agentIn(mine), 'codex');
  await appPut(setData(setData(saved, R.a, { comments: [] }), R.b, { comments: [...step(saved, R.b).data.comments!, mine] }));
  assert.equal(agentIn(step(store.readStore().doc, R.b).data.comments!.find((c) => c.id === mine.id)!), undefined, 'moved to another card');
  await appPut({ ...saved, id: 'othermap1', name: 'Other' }, '/api/maps/othermap1');
  assert.equal(agentIn(step(store.readMap('othermap1')!.doc, R.a).data.comments![0]), undefined, 'copied into another map');
  await appPut(saved); // put back on its own card: the agent's again
  assert.equal(agentIn(step(store.readStore().doc, R.a).data.comments![0]), 'codex');
});

test('review 2: an agent\'s sticky note the person rewrote is the person\'s', async () => {
  const saved = store.readStore().doc;
  const note = saved.nodes.find((n) => n.type === 'note')!;
  assert.equal(noteLook(note.data as never).by, 'Codex');
  await appPut(setData(saved, note.id, { text: 'Ask about the budget, and the deadline.' }));
  assert.equal(noteLook(store.readStore().doc.nodes.find((n) => n.id === note.id)!.data as never).by, 'You');
  await appPut({ ...saved, nodes: saved.nodes.map((n) => (n.id === note.id ? { ...n, position: { x: 500, y: 500 }, data: { ...n.data, color: 'pink' } } : n)) } as MapDoc);
  assert.equal(noteLook(store.readStore().doc.nodes.find((n) => n.id === note.id)!.data as never).by, 'Codex', 'moved on the canvas or recoloured, the words unchanged: still the agent\'s');
});

test('review 3: a comment over 2000 characters is refused; one of 2000 survives delete then Undo as the agent\'s', async () => {
  assert.ok(R.refused, 'a 3000-character comment is refused by the MCP schema');
  const saved = store.readStore().doc;
  const long = step(saved, R.b).data.comments![0];
  assert.deepEqual([long.text, agentIn(long)], [R.long, 'codex']);
  await appPut(setData(saved, R.b, { comments: [] }));
  await appPut(saved);
  assert.equal(agentIn(step(store.readStore().doc, R.b).data.comments![0]), 'codex');
});

test('review 4: a map from elsewhere keeps its agents\' names as imported, never "You"; PUT /api/map answers with the doc as saved', async () => {
  const foreign = { version: 1, id: 'fromafar1', name: 'From a share', edges: [], nodes: [
    { id: 'fstep001', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Email', kind: 'email', color: 'blue', comments: [{ id: 'fc1', text: 'From Codex', at: 1, by: 'claude', agent: 'codex' }, { id: 'fc2', text: 'Old Claude', at: 2, by: 'claude' }, { id: 'fc3', text: 'Mine', at: 3 }] } },
    { id: 'fnote001', type: 'note', position: { x: 0, y: -200 }, width: 180, data: { text: 'From Gemini', by: 'claude', agent: 'gemini' } },
  ] } as unknown as MapDoc;
  await appPut(foreign, '/api/maps/fromafar1'); // the app files the share as a new map
  const shown = await appPut(foreign); // and opens it
  assert.ok(shown.doc, 'the doc as saved comes back');
  for (const d of [shown.doc!, store.readStore().doc, store.readMap('fromafar1')!.doc]) {
    const cs = step(d, 'fstep001').data.comments!;
    assert.deepEqual(cs.map((c) => [c.id, agentIn(c), imported(c)]), [['fc1', undefined, true], ['fc2', undefined, true], ['fc3', undefined, undefined]]);
    assert.deepEqual(cs.map((c) => authorName(c)), ['Imported · says Codex', 'Imported · says Claude', 'You']);
    assert.equal(noteLook(d.nodes.find((n) => n.id === 'fnote001')!.data as never).by, 'Imported · says Gemini');
  }
  // A claim the app adds to a map already here is the person's, not "imported".
  const now = store.readStore().doc;
  const back = await appPut(setData(now, 'fstep001', { comments: [...step(now, 'fstep001').data.comments!, { id: 'fc4', text: 'Forged', at: 4, by: 'claude', agent: 'claude' }] }));
  const fc4 = step(back.doc!, 'fstep001').data.comments!.find((c) => c.id === 'fc4')!;
  assert.deepEqual([fc4.by, fc4.agent, imported(fc4)], [undefined, undefined, undefined]);
});

test('review 5: a request\'s doc.id pulls in no other map\'s claims', async () => {
  // map.json is "Review" again, with a legacy claim the old check trusted from it.
  const doc = setData(R.doc, R.b, { comments: [{ id: 'leg1', text: 'Legacy', at: 9, by: 'claude' }] });
  const restore = () => writeFileSync(join(home, 'map.json'), JSON.stringify({ rev: store.readStore().rev + 1, by: 'app', doc }));
  restore();
  // Sent as "othermap1" (a map on disk): Review's agent comment and Review's legacy claim are the person's there.
  const pulled = await appPut({ ...doc, id: 'othermap1', name: 'Other' });
  const d = pulled.doc ?? store.readStore().doc;
  assert.deepEqual([agentIn(step(d, R.a).data.comments![0]), agentIn(step(d, R.b).data.comments![0])], [undefined, undefined]);
  // Sent under an id with no map on disk: Review's recorded comment is not the agent's there either.
  restore();
  const nowhere = await appPut({ ...doc, id: 'nowhere01' });
  assert.equal(agentIn(step(nowhere.doc ?? store.readStore().doc, R.a).data.comments![0]), undefined);
});

test('the app shows the authors the server saved, and keeps what was typed meanwhile', () => {
  const on: AppNode[] = [
    { id: 's1', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Typed since', kind: 'email', color: 'blue', comments: [{ id: 'c1', text: 'Hi', at: 1, by: 'claude', agent: 'codex' }, { id: 'c2', text: 'New', at: 2 }] } } as AppNode,
    { id: 'n1', type: 'note', position: { x: 0, y: 0 }, width: 180, data: { text: 'Note', by: 'claude', agent: 'gemini' } } as AppNode,
  ];
  const saved = { version: 1, name: 'm', edges: [], nodes: [
    { ...on[0], data: { label: 'Older', kind: 'email', color: 'blue', comments: [{ id: 'c1', text: 'Hi', at: 1, by: 'claude', agent: 'codex', imported: true }] } },
    { ...on[1], data: { text: 'Note' } },
  ] } as unknown as MapDoc;
  const out = withAuthors(on, saved);
  const s = out[0] as Extract<AppNode, { type: 'step' }>;
  assert.equal(s.data.label, 'Typed since');
  assert.deepEqual(s.data.comments!.map((c) => authorName(c)), ['Imported · says Codex', 'You']);
  assert.equal(noteLook(out[1].data as never).by, 'You');
});

// ---------- The third review of #66 ----------
test('review 3.1: every claim on a map new to this computer reads imported (recorded elsewhere or not), and stays imported', async () => {
  // A copy of "Review" (Codex's recorded comment and note) filed as a map of its own, as Duplicate does, then saved again.
  const copy = { ...R.doc, id: 'dupe00001', name: 'Copy of Review' };
  for (let i = 0; i < 2; i++) {
    await appPut(copy, '/api/maps/dupe00001');
    const d = store.readMap('dupe00001')!.doc;
    const c = step(d, R.a).data.comments![0];
    assert.deepEqual([c.agent, imported(c), authorName(c)], ['codex', true, 'Imported · says Codex'], `save ${i + 1}: never "You"`);
    assert.equal(noteLook(d.nodes.find((n) => n.type === 'note')!.data as never).by, 'Imported · says Codex');
  }
  // Opened as the open map under an id with no map on disk: the same.
  const opened = await appPut({ ...R.doc, id: 'dupe00002' });
  assert.deepEqual(step(opened.doc!, R.a).data.comments!.map((c) => [c.agent, imported(c)]), [['codex', true]]);
});

test('review 3.3: a map file that cannot be read (EPERM) refuses the save with 500, and nothing is written over it', async () => {
  // Review filed in the library as the agent's (map.json holds it), then map.json is another map.
  writeFileSync(join(home, 'map.json'), JSON.stringify({ rev: store.readStore().rev + 1, by: 'app', doc: R.doc }));
  await appPut(R.doc, `/api/maps/${R.doc.id}`);
  const file = join(home, 'maps', `${R.doc.id}.json`);
  assert.equal(agentIn(step(store.readMap(R.doc.id!)!.doc, R.a).data.comments![0]), 'codex');
  writeFileSync(join(home, 'map.json'), JSON.stringify({ rev: store.readStore().rev + 1, by: 'app', doc: { ...R.doc, id: 'nowhere01' } }));
  const before = readFileSync(file, 'utf8');
  const real = fs.readFileSync;
  fs.readFileSync = ((p: unknown, ...a: unknown[]) => {
    if (String(p) === file) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
    return (real as (...x: unknown[]) => unknown)(p, ...a);
  }) as typeof fs.readFileSync;
  syncBuiltinESMExports();
  const { api, stop } = await bridge();
  try {
    assert.equal((await api('PUT', `/api/maps/${R.doc.id}`, { doc: R.doc })).status, 500, 'the library save is refused');
    assert.equal((await api('PUT', '/api/map', { doc: R.doc, baseRev: store.readStore().rev })).status, 500, 'the open map\'s save is refused');
    assert.ok(Array.isArray(store.listMaps()), 'the list of maps still loads');
  } finally {
    fs.readFileSync = real;
    syncBuiltinESMExports();
    await stop();
  }
  assert.equal(readFileSync(file, 'utf8'), before, 'the map file is as it was');
  assert.equal(store.readStore().doc.id, 'nowhere01', 'map.json is as it was');
});

test('review 3.4: an imported item never speaks as the agent: named "Imported · says Codex", no mark, no agent letter', () => {
  const x = { by: 'claude', agent: 'codex', imported: true };
  assert.deepEqual([agentIn(x), authorName(x), authorLetter(x)], [undefined, 'Imported · says Codex', '·']);
  assert.deepEqual([authorName({ by: 'claude', imported: true }), authorLetter({ by: 'claude', imported: true })], ['Imported · says Claude', '·']);
  assert.equal(noteLook({ text: 'n', by: 'claude', agent: 'gemini', imported: true }).by, 'Imported · says Gemini');
  assert.deepEqual([authorName({ by: 'claude', agent: 'codex' }), authorLetter({ by: 'claude', agent: 'codex' })], ['Codex', 'X'], 'the agent\'s own: its name and letter');
});

test('review 3.5: a map from a share link or a file reads every claim as imported, with no server to vouch for it', async () => {
  const doc = { version: 1, id: 'sharedmap1', name: 'Shared', edges: [], nodes: [
    { id: 'shs00001', type: 'step', position: { x: 0, y: 0 }, data: { label: 'Email', kind: 'email', color: 'blue', comments: [{ id: 'k1', text: 'Codex', at: 1, by: 'claude', agent: 'codex' }, { id: 'k2', text: 'Legacy', at: 2, by: 'claude' }, { id: 'k3', text: 'Mine', at: 3 }] } },
    { id: 'shn00002', type: 'note', position: { x: 0, y: -200 }, width: 180, data: { text: 'Gemini', by: 'claude', agent: 'gemini' } },
    { id: 'shn00003', type: 'note', position: { x: 0, y: -400 }, width: 180, data: { text: 'Mine', by: 'you' } },
  ] } as unknown as MapDoc;
  for (const [how, d] of [['share link', await decodeMap(await encodeMap(doc))], ['file', fromElsewhere(JSON.parse(JSON.stringify(doc)))]] as const) {
    assert.deepEqual(step(d, 'shs00001').data.comments!.map((c) => [agentIn(c), authorName(c)]), [[undefined, 'Imported · says Codex'], [undefined, 'Imported · says Claude'], [undefined, 'You']], how);
    assert.deepEqual(d.nodes.filter((n) => n.type === 'note').map((n) => noteLook(n.data as never).by), ['Imported · says Gemini', 'You'], how);
  }
});
