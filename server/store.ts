// The map the app and Claude share on this computer: ~/.sitemap-studio/map.json.
// Every save bumps `rev` and records who made it, so the app can pick up Claude's changes.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sanitize, type MapDoc } from '../src/model.ts';

export type Stored = { rev: number; by: 'app' | 'claude'; doc: MapDoc };

const DIR = process.env.SITEMAP_STUDIO_HOME ?? join(homedir(), '.sitemap-studio');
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

export function writeStore(doc: MapDoc, by: 'app' | 'claude'): Stored {
  mkdirSync(DIR, { recursive: true });
  const next: Stored = { rev: readStore().rev + 1, by, doc: sanitize(doc) };
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(next));
  renameSync(tmp, FILE); // atomic: the app never reads half a file
  return next;
}

