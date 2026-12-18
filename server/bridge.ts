// Local endpoint the app calls: /api/claude/status and /api/claude (streams NDJSON), the maps, /api/scan (a website) and
// /api/agents (the Agents panel).
// Mounted on the Vite dev and preview servers, so it only exists on this machine.
import type { Plugin, Connect } from 'vite';
import type { ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { claudeVersion, runClaude } from './claude.ts';
import { DIR, deleteMap, listMaps, readAgents, readMap, readStore, vouch, withStore, writeMap, writeStore } from './store.ts';
import { scanSite } from './scan.ts';
import { MAP_ID, sanitize, type MapDoc } from '../src/model.ts';

/** This computer's path to the MCP server, for the Agents panel's connect lines. */
const MCP = fileURLToPath(new URL('./mcp.ts', import.meta.url)).split('\\').join('/');
/**
 * The copies on disk of map `id`, what an agent's claim is checked against (store.ts vouch): map.json when it is that map
 * (or one from before maps had ids), and its library entry. The id only picks among maps on this computer: one that is
 * not on disk has no copies, so it is new here, and a save is checked against that one map, never two. A file that is
 * there but cannot be read (EPERM while the MCP server renames it, half a file) throws: the save is refused, never
 * checked against nothing.
 */
const onDisk = (id?: string): MapDoc[] => {
  const s = readStore();
  const open = s.rev ? s.doc : undefined; // rev 0: no map.json yet, so no copy
  return [open && (!open.id || open.id === id) ? open : undefined, id && MAP_ID.test(id) ? readMap(id)?.doc : undefined].filter((d): d is MapDoc => !!d);
};
/** A map the app sends, as the app may send it: no agent's name the server has no record of (store.ts vouch). Call it under withStore. */
const asApp = (d: MapDoc) => vouch(d, onDisk(d.id));

function readBody(req: Connect.IncomingMessage, res: ServerResponse, done: (body: string) => void) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (d: string) => {
    body += d;
    if (body.length > MAX_BODY) { res.statusCode = 413; res.end('Too large'); req.destroy(); }
  });
  req.on('end', () => { if (!res.writableEnded) done(body); });
}

const MAX_BODY = 1_000_000;

// Only the app itself may use your subscription: same origin plus a header a web page
// elsewhere cannot send without a CORS preflight, which this server never answers.
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function trusted(req: Connect.IncomingMessage) {
  if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return false; // started with --host: other machines still get nothing
  const origin = req.headers.origin;
  const host = req.headers.host;
  return req.headers['x-sitemap-studio'] === '1' && (!origin || origin === `http://${host}` || origin === `https://${host}`);
}

/** The library of maps: GET /api/maps lists them; GET, PUT and DELETE /api/maps/<id> read, file and remove one. */
function library(req: Connect.IncomingMessage, res: ServerResponse) {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  const end = (status: number, body: unknown = {}) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  const path = req.url!.split('?')[0];
  if (path === '/api/maps') return req.method === 'GET' ? end(200, listMaps()) : end(405);
  // The id becomes a file name: anything but a map id stops here ("../map", "a/b", an encoded slash, a longer path).
  const id = path.slice('/api/maps/'.length);
  if (!path.startsWith('/api/maps/') || !MAP_ID.test(id)) return end(400);
  if (req.method === 'GET') {
    try { const entry = readMap(id); return entry ? end(200, entry) : end(404); } catch (e) { return end(500, { error: (e as Error).message }); } // there, but it cannot be read
  }
  if (req.method === 'DELETE') { deleteMap(id); return end(200); }
  if (req.method !== 'PUT') return end(405);
  readBody(req, res, (body) => {
    let input: { doc?: unknown; updatedAt?: unknown }, doc: MapDoc;
    try { input = JSON.parse(body); doc = sanitize({ ...(input.doc as object), id }); } catch { return end(400); } // not JSON, or not a map
    const at = typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? input.updatedAt : undefined;
    // The check and the save under the map's lock, as PUT /api/map: the MCP server cannot save in between.
    try { end(200, withStore(() => writeMap(id, asApp(doc), at))); } catch (e) { end(500, { error: (e as Error).message }); } // a map file that cannot be read
  });
}

export const handler: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
  if (!req.url?.startsWith('/api/claude') && !req.url?.startsWith('/api/map') && !req.url?.startsWith('/api/scan') && req.url !== '/api/agents') return next();
  if (!trusted(req)) { res.statusCode = 403; return res.end('Forbidden'); }
  if (req.url.startsWith('/api/maps')) return library(req, res);

  // The Agents panel: the MCP clients that connected (agents.json), this computer's path to the MCP server, and the data
  // folder when it was set (FUNNELPLAN_HOME, or the old SITEMAP_STUDIO_HOME): every connect line then carries it.
  if (req.url === '/api/agents') {
    if (req.method !== 'GET') { res.statusCode = 405; return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    const home = (process.env.FUNNELPLAN_HOME ?? process.env.SITEMAP_STUDIO_HOME) ? DIR.split('\\').join('/') : undefined;
    return res.end(JSON.stringify({ agents: readAgents(), mcp: MCP, home }));
  }

  // Start from a website: POST { url } answers the Scan (src/scan.ts), or { error } in plain words.
  if (req.url === '/api/scan') {
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    if (req.method !== 'POST') { res.statusCode = 405; return res.end('{}'); }
    return readBody(req, res, async (body) => {
      let url: unknown;
      try { url = JSON.parse(body).url; } catch { /* answered below */ }
      if (typeof url !== 'string' || !url.trim() || url.length > 2000) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'Give a website address.' })); }
      try { res.end(JSON.stringify(await scanSite(url))); } catch (e) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: e instanceof Error ? e.message : 'The site could not be read.' }));
      }
    });
  }

  // The map shared with Claude (MCP server): the app saves here and picks up Claude's edits.
  if (req.url.startsWith('/api/map')) {
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    if (req.method === 'GET') {
      try { return res.end(JSON.stringify(readStore())); } catch (e) { res.statusCode = 500; return res.end(JSON.stringify({ error: (e as Error).message })); }
    }
    if (req.method === 'PUT') {
      return readBody(req, res, (body) => {
        let input: { doc?: unknown; baseRev?: unknown };
        try { input = JSON.parse(body); } catch { res.statusCode = 400; return res.end('{}'); }
        if (!input || typeof input !== 'object') { res.statusCode = 400; return res.end('{}'); }
        // The check and the save under one lock: Claude cannot save in between and be written over.
        let out: { status: number; body: unknown };
        try {
          out = withStore(() => {
            const cur = readStore();
            // Claude changed the map since the app last saw it: Claude's version wins, the app reloads it.
            if (cur.by === 'claude' && typeof input.baseRev === 'number' && cur.rev > input.baseRev) return { status: 409, body: cur };
            let doc: MapDoc;
            try { doc = sanitize(input.doc); } catch { return { status: 400, body: {} }; }
            // The doc as saved comes back: an author the server did not keep shows as saved, with no reload. A map file
            // that cannot be read throws here: 500, and the app sends it again.
            const s = writeStore(asApp(doc), 'app');
            return { status: 200, body: { rev: s.rev, doc: s.doc } };
          });
        } catch (e) { out = { status: 500, body: { error: (e as Error).message } }; }
        res.statusCode = out.status;
        res.end(JSON.stringify(out.body));
      });
    }
    res.statusCode = 405;
    return res.end('{}');
  }

  if (req.method === 'GET' && req.url.startsWith('/api/claude/status')) {
    claudeVersion().then((version) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ connected: !!version, version }));
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/claude') {
    return readBody(req, res, async (body) => {
      let input: { system?: unknown; prompt?: unknown; schema?: unknown };
      try { input = JSON.parse(body); } catch { res.statusCode = 400; return res.end('Bad request'); }
      if (!input || typeof input !== 'object' || typeof input.system !== 'string' || typeof input.prompt !== 'string') { res.statusCode = 400; return res.end('Bad request'); }
      res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
      const stop = new AbortController();
      res.on('close', () => { if (!res.writableEnded) stop.abort(); });
      try {
        const out = await runClaude(
          { system: input.system, prompt: input.prompt, schema: input.schema && typeof input.schema === 'object' ? input.schema : undefined },
          (t) => res.write(JSON.stringify({ t }) + '\n'),
          stop.signal,
        );
        res.end(JSON.stringify({ done: true, text: out.text, structured: out.structured }) + '\n');
      } catch (e) {
        if (!res.writableEnded) res.end(JSON.stringify({ error: e instanceof Error ? e.message : 'Claude failed' }) + '\n');
      }
    });
  }
  next();
};

export function claudeBridge(): Plugin {
  return {
    name: 'funnelplan-claude-bridge',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}
