import type { MapDoc } from './model.ts';
import { sanitize } from './model.ts';

// A share link carries the whole map in the URL hash: no server, nothing stored.
// ponytail: very large maps make very long links; add a paste-bin backend only if people hit browser URL limits.

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/**
 * What a share link carries: the map, each comment and note with the author it shows (by, and which agent), never the
 * seal that proved it on this computer (server/store.ts). Which agents connected (agents.json) never leaves it.
 */
export function forShare(doc: MapDoc): MapDoc {
  const d = sanitize(doc);
  const open = <T extends { seal?: string }>({ seal: _seal, ...rest }: T) => rest as T;
  return {
    ...d,
    nodes: d.nodes.map((n) => n.type === 'step' && n.data.comments ? { ...n, data: { ...n.data, comments: n.data.comments.map(open) } }
      : n.type === 'note' ? { ...n, data: open(n.data) } : n),
  };
}

export async function encodeMap(doc: MapDoc) {
  const json = new TextEncoder().encode(JSON.stringify(forShare(doc)));
  return toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

export async function decodeMap(code: string): Promise<MapDoc> {
  const json = await pipe(fromBase64Url(code), new DecompressionStream('deflate-raw'));
  return sanitize(JSON.parse(new TextDecoder().decode(json)));
}
