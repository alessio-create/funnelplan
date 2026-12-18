// The map the app and Claude share on this computer: ~/.funnelplan/map.json.
// Every save bumps `rev` and records who made it, so the app can pick up Claude's changes.
// Next to it, the library: every map the person has made, one file each, in ~/.funnelplan/maps.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MAP_ID, asImported, sanitize, type MapDoc } from '../src/model.ts';
import { AGENT_WORD, agentOf, isAgent, type AgentId, type AgentSeen } from '../src/agents.ts';
import { byRecent, infoOf, nextEntry, readEntry, type MapEntry, type MapInfo } from '../src/mapLibrary.ts';

/** by: 'claude' for a save through the MCP server (from when Claude was the only agent), and `agent`: which agent made it. */
export type Stored = { rev: number; by: 'app' | 'claude'; agent?: string; doc: MapDoc };

// Before the name Funnelplan the folder was ~/.funnelplan: a computer that has it (and no ~/.funnelplan) keeps using it.
const HOME = join(homedir(), '.funnelplan'), OLD = join(homedir(), '.sitemap-studio');
export const DIR = process.env.FUNNELPLAN_HOME ?? process.env.SITEMAP_STUDIO_HOME ?? (!existsSync(HOME) && existsSync(OLD) ? OLD : HOME);
const FILE = join(DIR, 'map.json');
const LOCK = join(DIR, 'map.lock');
const EMPTY: MapDoc = { version: 1, name: 'Untitled map', nodes: [], edges: [] };

/**
 * The shared map. A file that cannot be read throws: read as an empty map, the next save (the app's, or Claude's one
 * change on top of it) would write that empty map over the person's work.
 */
export function readStore(): Stored {
  let raw: { rev?: unknown; by?: unknown; doc?: unknown };
  try { raw = JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) {
    if (missing(e)) return { rev: 0, by: 'app', doc: EMPTY };
    throw new Error(`The map file ${FILE} cannot be read (${(e as Error).message}). Nothing was saved over it.`); }
  const agent = raw.by === 'claude' && typeof (raw as { agent?: unknown }).agent === 'string' && AGENT_WORD.test((raw as { agent: string }).agent) ? (raw as { agent: string }).agent : undefined;
  return { rev: typeof raw.rev === 'number' ? raw.rev : 0, by: raw.by === 'claude' ? 'claude' : 'app', ...(agent && { agent }), doc: sanitize(raw?.doc) };
}
/** No such file. Anything else (EPERM while another process renames it on Windows, half a file) is "cannot read", never "none". */
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';

const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** A lock older than this was left by a process that died mid-save (a save holds it for milliseconds): it is taken. */
const STALE = 10_000;
let held = 0;
/**
 * Run `fn` holding the map's lock, so the app's server and Claude's MCP server (two processes) read, check and save the
 * map one at a time: without it, a save made between another's read and write was lost, and the rev went back. The lock
 * is a file created only if absent (one process wins); a process that holds it may take it again (writeStore inside).
 * `fn` must be synchronous: the lock is let go when it returns.
 */
export function withStore<T>(fn: () => T): T {
  if (held) { held++; try { return fn(); } finally { held--; } }
  mkdirSync(DIR, { recursive: true });
  for (let i = 0; ; i++) {
    try { closeSync(openSync(LOCK, 'wx')); break; } catch (e) {
      // On Windows a lock being deleted answers EPERM until it is gone: busy too, so wait.
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
    }
    // ponytail: two processes finding the same stale lock can both take it, once, after a crash; a lock with a pid check if that ever matters.
    try { if (Date.now() - statSync(LOCK).mtimeMs > STALE) { rmSync(LOCK, { force: true }); continue; } } catch { continue; /* let go meanwhile */ }
    if (i >= 2_400) throw new Error('The map is busy: another save did not finish. Try again.');
    sleep(5); // up to 12 s: past STALE, so a lock left behind is taken before this gives up
  }
  held = 1;
  try { return fn(); } finally { held = 0; rmSync(LOCK, { force: true }); }
}

/**
 * Write one file whole: the app never reads half of it. The temporary file is this process's own (the app's server and
 * Claude's MCP server write the same map), and on Windows a rename over a file another process is reading is retried.
 */
function writeWhole(file: string, text: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try { return renameSync(tmp, file); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 200 || !(code === 'EPERM' || code === 'EACCES' || code === 'EBUSY')) { rmSync(tmp, { force: true }); throw e; }
      sleep(5); // 5 ms, then again (up to 1 s): the reader lets go
    }
  }
}

/** Save the map as the next rev. Under the lock: a caller that read the map to change it holds it too (withStore). */
export function writeStore(doc: MapDoc, by: 'app' | 'claude', agent?: AgentId): Stored {
  return withStore(() => {
    const next: Stored = { rev: readStore().rev + 1, by, ...(by === 'claude' && agent && { agent }), doc: sanitize(doc) };
    writeWhole(FILE, JSON.stringify(next));
    return next;
  });
}

// ---------- The library: maps/<id>.json, each { id, name, pieces, updatedAt, doc } ----------
const MAPS = join(DIR, 'maps');
/** The file of a map. The id is checked here, where it becomes a path, so no caller can skip the check. */
const mapFile = (id: string) => {
  if (!MAP_ID.test(id)) throw new Error('Not a map id.');
  return join(MAPS, `${id}.json`);
};

/** A map of the library, or null when there is none. A file that cannot be read throws, as map.json does (readStore). */
export function readMap(id: string): MapEntry | null {
  const file = mapFile(id);
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) {
    if (missing(e)) return null;
    throw new Error(`The map file ${file} cannot be read (${(e as Error).message}). Nothing was saved over it.`);
  }
  return readEntry(raw, id);
}

/** Every map, the most recently edited first. */
export function listMaps(): MapInfo[] {
  if (!existsSync(MAPS)) return [];
  // ponytail: a listing reads every map file; keep an index file if a library grows past a few hundred maps.
  return readdirSync(MAPS).flatMap((f) => {
    const id = f.endsWith('.json') ? f.slice(0, -5) : '';
    let e: MapEntry | null = null;
    try { e = MAP_ID.test(id) ? readMap(id) : null; } catch { /* left out of the list until it can be read */ }
    return e ? [infoOf(e)] : [];
  }).sort(byRecent);
}

/** File a map under `id`. A map that did not change keeps its time (nextEntry). Throws when it is not a map. */
export function writeMap(id: string, doc: unknown, updatedAt?: number): MapInfo {
  const file = mapFile(id);
  const entry = nextEntry({ ...(doc as object), id }, readMap(id), updatedAt);
  mkdirSync(MAPS, { recursive: true });
  writeWhole(file, JSON.stringify(entry));
  return infoOf(entry);
}

export function deleteMap(id: string) {
  rmSync(mapFile(id), { force: true });
}

// ---------- Which agent wrote it: the record of what agents wrote, and the agents that connected ----------

/**
 * One comment or sticky note an agent wrote through the MCP server, in ~/.funnelplan/agent-items.json: on which map, on
 * which card (a note: the note itself), which agent, and the hash of its words as the map keeps them. Only the MCP
 * server writes it (recordItem). The document carries no proof: an item is the agent's when this record says so.
 */
export type AgentItem = { id: string; kind: 'comment' | 'note'; map: string; node: string; agent: string; hash: string; at: number };
const ITEMS_FILE = join(DIR, 'agent-items.json');
export const textHash = (text: string) => createHash('sha256').update(text).digest('base64url');
const itemOk = (x: unknown): x is AgentItem => {
  const i = x as AgentItem;
  return !!i && typeof i === 'object' && (i.kind === 'comment' || i.kind === 'note') && [i.id, i.map, i.node, i.hash].every((s) => typeof s === 'string' && s.length > 0)
    && typeof i.agent === 'string' && AGENT_WORD.test(i.agent);
};
/** What agents wrote on this computer. A missing or broken file reads as none: the map's own copies on disk still count (vouch). */
export function readItems(): AgentItem[] {
  try { const raw = JSON.parse(readFileSync(ITEMS_FILE, 'utf8')); return Array.isArray(raw) ? raw.filter(itemOk) : []; } catch { return []; }
}

/**
 * Note that `agent` wrote item `id` (a comment on card `node`; a note: `node` itself) in `doc` as saved, so its words are
 * hashed as the map keeps them. Called by the MCP server after the save: should it stop in between, the item is still
 * the agent's while the map on disk holds it as it is (vouch).
 */
export function recordItem(doc: MapDoc, kind: AgentItem['kind'], node: string, agent: string, id = node) {
  const n = doc.nodes.find((x) => x.id === node);
  const text = kind === 'note' ? (n?.type === 'note' ? n.data.text : undefined) : n?.type === 'step' ? n.data.comments?.find((c) => c.id === id)?.text : undefined;
  if (text === undefined || !doc.id) return;
  const item: AgentItem = { id, kind, map: doc.id, node, agent, hash: textHash(text), at: Date.now() };
  // ponytail: the record keeps every item ever written (about 150 bytes each); prune the ones no map holds if it ever grows large.
  withStore(() => writeWhole(ITEMS_FILE, JSON.stringify([...readItems(), item], null, 1)));
}

type Claim = { by?: string; agent?: string; imported?: boolean; text: string };
const claims = (x: { by?: string; agent?: string }) => x.by === 'claude' || !!x.agent;
const plain = <T extends { by?: string; agent?: string; imported?: boolean }>({ by: _by, agent: _agent, imported: _imported, ...rest }: T) => rest as T;
const authorOf = (x: Claim) => ({ by: 'claude' as const, ...(x.agent && { agent: x.agent }), ...(x.imported && { imported: true as const }) });

/**
 * A map the app saves, as the app may save it: the app speaks for the person, so it cannot put an agent's name on what
 * it sends. `copies`: this same map as saved on this computer (map.json, its library entry), found by the caller from
 * disk; none when the map is new here. A comment or a note that claims an agent (by 'claude', or an agent) is:
 * - imported, every one, when the map is new here (a share link, a file, a duplicate, another computer), whatever the
 *   record says: its words were not checked on this computer, so it never reads as the agent's own (model.ts asImported);
 * - as it was, when a copy on disk holds it on the same card with the same words and agent (a save already checked it):
 *   the agent's own, imported ones, and entries from before the record (by 'claude', when Claude was the only agent);
 * - else the agent's, when agent-items.json has it on this map, on this card, with these words (Undo brings it back);
 * - else the person's: moved, copied or edited, or a claim the app makes on a map that is already here.
 */
export function vouch(doc: MapDoc, copies: MapDoc[]): MapDoc {
  if (!copies.length) return asImported(doc);
  const items = new Map(readItems().map((i) => [`${i.kind} ${i.id}`, i]));
  const held = new Map<string, Claim>();
  for (const k of copies) for (const n of k.nodes) {
    if (n.type === 'step') for (const c of n.data.comments ?? []) if (claims(c)) held.set(`comment ${n.id} ${c.id}`, c);
    if (n.type === 'note' && claims(n.data)) held.set(`note ${n.id} ${n.id}`, n.data);
  }
  const check = <T extends Claim>(kind: AgentItem['kind'], node: string, id: string, x: T): T => {
    if (!claims(x)) return x;
    const was = held.get(`${kind} ${node} ${id}`); // as the map on disk holds it, which a save already checked
    if (was && was.text === x.text && was.agent === x.agent) return { ...plain(x), ...authorOf(was) };
    const rec = items.get(`${kind} ${id}`);
    return rec && rec.map === doc.id && rec.node === node && rec.hash === textHash(x.text) ? { ...plain(x), by: 'claude', agent: rec.agent } : plain(x);
  };
  return {
    ...doc,
    nodes: doc.nodes.map((n) => {
      if (n.type === 'step' && n.data.comments?.some(claims)) return { ...n, data: { ...n.data, comments: n.data.comments.map((c) => check('comment', n.id, c.id, c)) } };
      if (n.type === 'note' && claims(n.data)) return { ...n, data: check('note', n.id, n.id, n.data) };
      return n;
    }),
  };
}

const AGENTS_FILE = join(DIR, 'agents.json');
const seenOk = (x: unknown): x is AgentSeen => {
  const s = x as AgentSeen;
  return !!s && typeof s === 'object' && typeof s.client === 'string' && s.client.length > 0 && s.client.length <= 100 && isAgent(s.agent)
    && typeof s.firstSeen === 'string' && typeof s.lastSeen === 'string';
};

/** Every MCP client that has connected (agents.json), the last seen first. A missing or broken file reads as none: it is only a record. */
export function readAgents(): AgentSeen[] {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(AGENTS_FILE, 'utf8')); } catch { return []; }
  return (Array.isArray(raw) ? raw.filter(seenOk) : []).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

/**
 * Note that MCP client `client` (its clientInfo.name) connected now: one record per client name, its agent from
 * agentOf, when it was first and last seen; the 50 most recent are kept. Written by the MCP server as a client connects.
 */
export function seeAgent(client: string, now = new Date().toISOString()): AgentSeen {
  const name = client.trim().slice(0, 100) || 'unknown';
  return withStore(() => { // the map's lock, held for the moment it takes: two clients connecting together both stay
    const all = readAgents();
    const was = all.find((a) => a.client === name);
    const seen: AgentSeen = { client: name, agent: agentOf(name), firstSeen: was?.firstSeen ?? now, lastSeen: now };
    writeWhole(AGENTS_FILE, JSON.stringify([seen, ...all.filter((a) => a !== was)].slice(0, 50), null, 1));
    return seen;
  });
}
