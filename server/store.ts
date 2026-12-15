// The map the app and Claude share on this computer: ~/.funnelplan/map.json.
// Every save bumps `rev` and records who made it, so the app can pick up Claude's changes.
// Next to it, the library: every map the person has made, one file each, in ~/.funnelplan/maps.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MAP_ID, sanitize, type MapDoc } from '../src/model.ts';
import { byRecent, infoOf, nextEntry, readEntry, type MapEntry, type MapInfo } from '../src/mapLibrary.ts';

export type Stored = { rev: number; by: 'app' | 'claude'; doc: MapDoc };

// Before the name Funnelplan the folder was ~/.funnelplan: a computer that has it (and no ~/.funnelplan) keeps using it.
const HOME = join(homedir(), '.funnelplan'), OLD = join(homedir(), '.sitemap-studio');
export const DIR = process.env.FUNNELPLAN_HOME ?? process.env.SITEMAP_STUDIO_HOME ?? (!existsSync(HOME) && existsSync(OLD) ? OLD : HOME);
const FILE = join(DIR, 'map.json');
const EMPTY: MapDoc = { version: 1, name: 'Untitled map', nodes: [], edges: [] };

export function readStore(): Stored {
  if (!existsSync(FILE)) return { rev: 0, by: 'app', doc: EMPTY };
  try {
    const raw = JSON.parse(readFileSync(FILE, 'utf8')) as { rev?: unknown; by?: unknown; doc?: unknown };
    return { rev: typeof raw.rev === 'number' ? raw.rev : 0, by: raw.by === 'claude' ? 'claude' : 'app', doc: sanitize(raw.doc) };
  } catch {
    return { rev: 0, by: 'app', doc: EMPTY };
  }
}

/** Write one file whole: the app never reads half of it. */
function writeWhole(file: string, text: string) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

export function writeStore(doc: MapDoc, by: 'app' | 'claude'): Stored {
  mkdirSync(DIR, { recursive: true });
  const next: Stored = { rev: readStore().rev + 1, by, doc: sanitize(doc) };
  writeWhole(FILE, JSON.stringify(next));
  return next;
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
