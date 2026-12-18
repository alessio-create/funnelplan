// The map the app and Claude share on this computer: ~/.funnelplan/map.json.
// Every save bumps `rev` and records who made it, so the app can pick up Claude's changes.
// Next to it, the library: every map the person has made, one file each, in ~/.funnelplan/maps.
import { createHmac, randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MAP_ID, sanitize, type Comment, type MapDoc, type NoteData } from '../src/model.ts';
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
  if (!existsSync(FILE)) return { rev: 0, by: 'app', doc: EMPTY };
  let raw: { rev?: unknown; by?: unknown; doc?: unknown };
  try { raw = JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) { throw new Error(`The map file ${FILE} cannot be read (${(e as Error).message}). Nothing was saved over it.`); }
  const agent = raw.by === 'claude' && typeof (raw as { agent?: unknown }).agent === 'string' && AGENT_WORD.test((raw as { agent: string }).agent) ? (raw as { agent: string }).agent : undefined;
  return { rev: typeof raw.rev === 'number' ? raw.rev : 0, by: raw.by === 'claude' ? 'claude' : 'app', ...(agent && { agent }), doc: sanitize(raw?.doc) };
}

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

export function readMap(id: string): MapEntry | null {
  const file = mapFile(id);
  if (!existsSync(file)) return null;
  try { return readEntry(JSON.parse(readFileSync(file, 'utf8')), id); } catch { return null; }
}

/** Every map, the most recently edited first. */
export function listMaps(): MapInfo[] {
  if (!existsSync(MAPS)) return [];
  // ponytail: a listing reads every map file; keep an index file if a library grows past a few hundred maps.
  return readdirSync(MAPS).flatMap((f) => {
    const id = f.endsWith('.json') ? f.slice(0, -5) : '';
    const e = MAP_ID.test(id) ? readMap(id) : null;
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

// ---------- Which agent wrote it: the seal, and the agents that connected ----------

/**
 * This computer's key for the seal on what an agent writes (agents.key, made once): only a process that can read it, the
 * MCP server, can put an agent's name on a comment or a note. Created with 'wx', so two processes that start together
 * agree on one key: the one that loses the race reads the winner's (retried while it is still being written).
 */
let key: Buffer | undefined;
function sealKey(): Buffer {
  if (key) return key;
  const file = join(DIR, 'agents.key');
  mkdirSync(DIR, { recursive: true });
  try { writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  for (let i = 0; i < 200; i++) {
    const hex = readFileSync(file, 'utf8').trim();
    if (/^[0-9a-f]{64}$/.test(hex)) return (key = Buffer.from(hex, 'hex'));
    sleep(5);
  }
  throw new Error(`The agents' key ${file} cannot be read: delete it and start again.`);
}
const seal = (parts: unknown[]) => createHmac('sha256', sealKey()).update(JSON.stringify(parts)).digest('base64url').slice(0, 32);
/** A comment's seal: its id, agent, words and time, so none of them can change and keep it. */
export const sealComment = (c: Pick<Comment, 'id' | 'agent' | 'text' | 'at'>) => seal(['comment', c.id, c.agent, c.text, c.at]);
/** A sticky note's seal: its id and agent only, since the person may edit a note's words where it stands. */
export const sealNote = (id: string, agent: string) => seal(['note', id, agent]);

const claims = (x: { by?: string; agent?: string }) => x.by === 'claude' || !!x.agent;
const plain = <T extends { by?: string; agent?: string; seal?: string }>({ by: _by, agent: _agent, seal: _seal, ...rest }: T) => rest as T;

/**
 * A map the app saves, as the app may save it: the app speaks for the person, so it cannot put an agent's name on what
 * it sends. A comment or a note that claims an agent (by 'claude', or an agent) keeps the claim when the MCP server's seal
 * says so, or when `known` (the map as saved, its copy in the library) already holds it: a comment as it was there (an
 * agent's comment cannot be edited, only deleted), a note with the same author (its words are the person's to edit). Any
 * other claim is dropped: the comment or the note is the person's. Old entries (by 'claude' with no agent or seal) pass
 * because they are already saved; one deleted and brought back with Undo comes back as the person's.
 */
export function vouch(doc: MapDoc, known: (MapDoc | undefined)[]): MapDoc {
  const comments = new Map<string, Comment>(), notes = new Map<string, NoteData>();
  for (const k of known) for (const n of k?.nodes ?? []) {
    if (n.type === 'step') for (const c of n.data.comments ?? []) if (claims(c)) comments.set(c.id, c);
    if (n.type === 'note' && claims(n.data)) notes.set(n.id, n.data);
  }
  const sealed = (x: { agent?: string; seal?: string }, want: () => string) => !!x.agent && !!x.seal && x.seal === want();
  return {
    ...doc,
    nodes: doc.nodes.map((n) => {
      if (n.type === 'step' && n.data.comments?.some(claims)) {
        return { ...n, data: { ...n.data, comments: n.data.comments.map((c) => (!claims(c) || sealed(c, () => sealComment(c)) ? c : comments.get(c.id) ?? plain(c))) } };
      }
      if (n.type === 'note' && claims(n.data) && !sealed(n.data, () => sealNote(n.id, n.data.agent!))) {
        const was = notes.get(n.id);
        const same = was && was.by === n.data.by && was.agent === n.data.agent && was.seal === n.data.seal;
        return same ? n : { ...n, data: plain(n.data) };
      }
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
