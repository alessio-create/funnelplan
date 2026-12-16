// The map the app and Claude share on this computer: ~/.funnelplan/map.json.
// Every save bumps `rev` and records who made it, so the app can pick up Claude's changes.
// Next to it, the library: every map the person has made, one file each, in ~/.funnelplan/maps.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MAP_ID, sanitize, type MapDoc } from '../src/model.ts';
import { byRecent, infoOf, nextEntry, readEntry, type MapEntry, type MapInfo } from '../src/mapLibrary.ts';

export type Stored = { rev: number; by: 'app' | 'claude'; doc: MapDoc };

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
  return { rev: typeof raw.rev === 'number' ? raw.rev : 0, by: raw.by === 'claude' ? 'claude' : 'app', doc: sanitize(raw?.doc) };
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
export function writeStore(doc: MapDoc, by: 'app' | 'claude'): Stored {
  return withStore(() => {
    const next: Stored = { rev: readStore().rev + 1, by, doc: sanitize(doc) };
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
