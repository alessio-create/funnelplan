// The library of maps: every map the person has made, kept. One entry per map, on this computer's disk when the app
// runs here (the bridge answers /api/maps, server/store.ts), in this browser's storage on the hosted copy.
// ~/.funnelplan/map.json stays "the open map"; its entry here is the same map, filed under its id.
import { MAP_ID, newMapId, sanitize, type MapDoc } from './model.ts';

/** What a listing says about a map. pieces: its steps and decisions, as the app counts them everywhere. */
export type MapInfo = { id: string; name: string; pieces: number; updatedAt: number };
export type MapEntry = MapInfo & { doc: MapDoc };
/** The four operations, the same on both back ends. list: the most recently edited first. put files a map under its own id. */
export type MapLibrary = {
  list: () => Promise<MapInfo[]>;
  get: (id: string) => Promise<MapEntry | null>;
  put: (doc: MapDoc, updatedAt?: number) => Promise<MapInfo>;
  remove: (id: string) => Promise<void>;
};

export const infoOf = (e: MapInfo): MapInfo => ({ id: e.id, name: e.name, pieces: e.pieces, updatedAt: e.updatedAt });
export const byRecent = (a: MapInfo, b: MapInfo) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

/**
 * The entry to store for a map: the map cleaned (sanitize), which must carry an id, and its listing fields worked out
 * from it. An explicit time wins; a map that did not change keeps the time it had, so opening a map is never an edit.
 */
export function nextEntry(raw: unknown, prev: MapEntry | null, updatedAt?: number): MapEntry {
  const doc = sanitize(raw);
  if (!doc.id) throw new Error('This map has no id.');
  const same = !!prev && JSON.stringify(prev.doc) === JSON.stringify(doc);
  return {
    id: doc.id, name: doc.name, pieces: doc.nodes.filter((n) => n.type === 'step' || n.type === 'decision').length,
    updatedAt: updatedAt ?? (same ? prev!.updatedAt : Date.now()), doc,
  };
}

/** A stored entry read back as the map filed under `id`: null when it holds no map. Only its map and its time are trusted. */
export function readEntry(raw: unknown, id: string): MapEntry | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { doc?: unknown; updatedAt?: unknown };
  try {
    return nextEntry({ ...(r.doc as object), id }, null, typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0);
  } catch {
    return null;
  }
}

// ---------- Back end 1: this browser's storage (the hosted copy, where no bridge answers) ----------
const KEY = 'sitemap-studio:maps:';
// ponytail: one storage key per map, and a listing reads them all. A browser gives a site about 5 MB: enough for
// hundreds of maps; past that, saving says so (the app shows it) and IndexedDB is the upgrade.
export function browserLibrary(storage: Storage): MapLibrary {
  const read = (id: string) => {
    try { return MAP_ID.test(id) ? readEntry(JSON.parse(storage.getItem(KEY + id) ?? 'null'), id) : null; } catch { return null; }
  };
  return {
    list: async () => Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? '').filter((k) => k.startsWith(KEY))
      .flatMap((k) => { const e = read(k.slice(KEY.length)); return e ? [infoOf(e)] : []; }).sort(byRecent),
    get: async (id) => read(id),
    put: async (doc, updatedAt) => {
      const e = nextEntry(doc, read(doc.id ?? ''), updatedAt);
      storage.setItem(KEY + e.id, JSON.stringify(e));
      return infoOf(e);
    },
    remove: async (id) => { if (MAP_ID.test(id)) storage.removeItem(KEY + id); },
  };
}

// ---------- Back end 2: the bridge on this computer (files in ~/.funnelplan/maps) ----------
export function bridgeLibrary(base = ''): MapLibrary {
  const call = async (path: string, method = 'GET', body?: unknown) => {
    const r = await fetch(`${base}/api/maps${path}`, {
      method, headers: { 'x-sitemap-studio': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`The library answered ${r.status}.`);
    return r.json() as Promise<unknown>;
  };
  // The id goes into the address: checked here too, so a bad one never leaves the app.
  const at = (id: string) => { if (!MAP_ID.test(id)) throw new Error('Not a map id.'); return `/${id}`; };
  const info = (raw: unknown): MapInfo => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return { id: String(r.id ?? ''), name: String(r.name ?? ''), pieces: Number(r.pieces) || 0, updatedAt: Number(r.updatedAt) || 0 };
  };
  return {
    list: async () => { const all = await call(''); return (Array.isArray(all) ? all : []).map(info).filter((m) => MAP_ID.test(m.id)).sort(byRecent); },
    get: async (id) => (MAP_ID.test(id) ? readEntry(await call(at(id)), id) : null),
    put: async (doc, updatedAt) => info(await call(at(doc.id ?? ''), 'PUT', { doc, updatedAt })),
    remove: async (id) => { if (MAP_ID.test(id)) await call(at(id), 'DELETE'); },
  };
}

/** The bridge when it answers (the app runs on this computer), this browser's storage otherwise. */
export async function openLibrary(storage: Storage, base = ''): Promise<MapLibrary> {
  try {
    const r = await fetch(`${base}/api/maps`, { headers: { 'x-sitemap-studio': '1' } });
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) return bridgeLibrary(base);
  } catch { /* no bridge: a static copy of the app */ }
  return browserLibrary(storage);
}

// ---------- What the app does with it ----------
/** A map is blank while nothing was put or typed in it. Left behind, a blank map is dropped: there is nothing to keep. */
export const isBlank = (d: MapDoc) => !d.nodes.length && !d.description && !d.goal && !d.topic && !d.plan && d.name === 'Untitled map';

/**
 * What happens to the open map when another takes its place: filed as it is, or dropped while it is still blank.
 * Only an entry that is itself blank is dropped: if another tab filled that map meanwhile, its work stays.
 */
export async function leaveMap(lib: MapLibrary, open: MapDoc): Promise<void> {
  if (!isBlank(open)) return void (await lib.put(open));
  const filed = await lib.get(open.id ?? '');
  if (filed && isBlank(filed.doc)) await lib.remove(filed.id);
}

/**
 * A map that arrives (a template, a file, a share link, a drawing by Claude, a copy) becomes a map of its own. It keeps
 * its id when that id is free and gets a new one when the library already holds a map under it: nothing is replaced.
 */
export async function addMap(lib: MapLibrary, doc: MapDoc, updatedAt?: number): Promise<MapDoc> {
  const made = { ...doc, id: doc.id && MAP_ID.test(doc.id) && !(await lib.get(doc.id)) ? doc.id : newMapId() };
  await lib.put(made, updatedAt);
  return made;
}

const PREVIOUS_KEY = 'sitemap-studio:previous';
/**
 * When the app starts: the open map is in the library. Before the library the app held one map and one "previous" copy
 * of the map it replaced; that copy becomes a map of its own, once. Its key goes only after it is filed.
 */
export async function fileOpen(lib: MapLibrary, storage: Storage, open: MapDoc): Promise<void> {
  const raw = storage.getItem(PREVIOUS_KEY);
  if (raw !== null) {
    let prev: MapDoc | null = null;
    try { prev = sanitize(JSON.parse(raw)); } catch { /* not a map: nothing to keep */ }
    if (prev?.nodes.length) await addMap(lib, prev, Date.now() - 60_000); // listed under the open map
    storage.removeItem(PREVIOUS_KEY);
  }
  await lib.put(open);
}

/** "7 pieces", "1 piece". */
export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const AGO = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** "edited 2 days ago": how long since a map last changed, in the largest unit that fits. Nothing when the time is unknown. */
export const editedAgo = (at: number, now = Date.now()) => (at ? `edited ${ago(at, now)}` : '');

/** "2 days ago", "just now": how long since `at`, in the largest unit that fits. */
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, now - at) / 1000;
  if (s < 60) return 'just now';
  const day = 86400;
  const [n, unit] = s < 3600 ? [s / 60, 'minute'] as const : s < day ? [s / 3600, 'hour'] as const : s < 7 * day ? [s / day, 'day'] as const
    : s < 30 * day ? [s / (7 * day), 'week'] as const : s < 365 * day ? [s / (30 * day), 'month'] as const : [s / (365 * day), 'year'] as const;
  return AGO.format(-Math.floor(n), unit);
}
