// Which agent wrote it (src/agents.ts): an MCP client's name maps to an agent; a write through the real stdio MCP server
// puts that agent and its seal on the comment, the note and the save; agents.json notes each client; the legacy "claude"
// reads as Claude; old files and unknown agents load; the app's saves cannot claim an agent nor edit an agent's comment;
// a share link carries the author it shows and never the seal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentIn, agentOf, connectHow, whoSaved } from './agents.ts';
import { noteLook, sanitize, type AppNode, type Comment, type MapDoc } from './model.ts';
import { decodeMap, encodeMap, forShare } from './share.ts';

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
  return { call, stop: () => new Promise((ok) => { child.on('exit', ok); child.kill(); }) };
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
  assert.equal(c.seal, store.sealComment(c), 'sealed by this computer\'s key');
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

test('the app cannot claim an agent: forged comments and notes become the person\'s, an agent\'s comment cannot be edited, Undo keeps it', async () => {
  const { api, stop } = await bridge();
  try {
    const saved = store.readStore();
    const put = async (doc: MapDoc) => {
      const r = await api('PUT', '/api/map', { doc, baseRev: store.readStore().rev });
      assert.equal(r.status, 200);
      return store.readStore().doc;
    };
    const sealed = step(saved.doc, cardId).data.comments!;
    const withComments = (list: Comment[], doc = saved.doc) => ({ ...doc, nodes: doc.nodes.map((n) => (n.id === cardId ? { ...n, data: { ...n.data, comments: list } } : n)) }) as MapDoc;

    // A new comment the app signs as Codex or Claude, or with a made-up seal: the person's.
    let back = await put(withComments([...sealed,
      { id: 'forge1', text: 'I am Codex', at: 1, by: 'claude', agent: 'codex' },
      { id: 'forge2', text: 'I am Claude', at: 1, by: 'claude' },
      { id: 'forge3', text: 'Sealed?', at: 1, by: 'claude', agent: 'codex', seal: 'A'.repeat(32) },
    ]));
    let list = step(back, cardId).data.comments!;
    assert.deepEqual(list.slice(3).map((m) => [m.id, m.by, m.agent, m.seal, agentIn(m)]), [['forge1', undefined, undefined, undefined, undefined], ['forge2', undefined, undefined, undefined, undefined], ['forge3', undefined, undefined, undefined, undefined]]);
    assert.deepEqual(list.slice(0, 3), sealed, 'the agents\' own comments pass, seal and all');

    // A person's comment turned into an agent's: still the person's. An agent's comment edited: put back as it was.
    back = await put(withComments([{ ...sealed[0], text: 'Edited by the app' }, sealed[1], sealed[2], { ...list[3], by: 'claude', agent: 'gemini' }]));
    list = step(back, cardId).data.comments!;
    assert.equal(list[0].text, 'Headline written.', 'an agent\'s comment cannot be edited');
    assert.deepEqual(list[0], sealed[0]);
    assert.equal(agentIn(list[3]), undefined);

    // Deleted, then brought back with Undo: the seal travels with it, so it stays Codex's.
    await put(withComments([]));
    back = await put(withComments(sealed));
    assert.deepEqual(step(back, cardId).data.comments, sealed);

    // A note: its words are the person's to edit and it stays the agent's; a note the app signs is the person's.
    const note = back.nodes.find((n) => n.type === 'note')!;
    const forged: AppNode = { id: 'fnote1', type: 'note', position: { x: 0, y: 0 }, width: 180, data: { text: 'Fake', by: 'claude', agent: 'claude' } } as AppNode;
    back = await put({ ...back, nodes: [...back.nodes.map((n) => (n.id === note.id ? { ...n, data: { ...n.data, text: 'Check the price twice.' } }  as AppNode : n)), forged] });
    const mine = back.nodes.find((n) => n.id === note.id)!;
    assert.deepEqual([(mine.data as { text: string }).text, noteLook(mine.data as never).by], ['Check the price twice.', 'Codex']);
    assert.equal(noteLook(back.nodes.find((n) => n.id === 'fnote1')!.data as never).by, 'You');

    // The library goes through the same check.
    const id = back.id!;
    const r = await api('PUT', `/api/maps/${id}`, { doc: withComments([...sealed, { id: 'forge4', text: 'Library', at: 1, by: 'claude', agent: 'cursor' }], back) });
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

test('a share link carries each comment\'s and note\'s author as the map shows it, never the seal or who connected', async () => {
  const doc = store.readStore().doc;
  const withAgents: MapDoc = { ...doc, nodes: [...doc.nodes, { id: 'shn00001', type: 'note', position: { x: 0, y: 0 }, width: 180, data: { text: 'n', by: 'claude', agent: 'codex', seal: 'y'.repeat(32) } } as AppNode] };
  const json = JSON.stringify(forShare(withAgents));
  assert.ok(!json.includes('"seal"'), 'no seal');
  for (const client of ['codex-mcp-client', 'gemini-cli-mcp-client', 'my-bot', 'firstSeen', 'lastSeen']) assert.ok(!json.includes(client), client);
  const back = await decodeMap(await encodeMap(withAgents));
  assert.deepEqual(step(back, 'olds0001').data.comments!.map((m) => agentIn(m)), ['claude', undefined, 'other', 'claude']);
  assert.equal(noteLook(back.nodes.find((n) => n.id === 'shn00001')!.data as never).by, 'Codex');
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
