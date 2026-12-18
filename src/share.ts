import type { MapDoc } from './model.ts';
import { asImported, sanitize } from './model.ts';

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

// A share link carries the map, each comment and note with the author it shows (by, and which agent). The record of what
// agents wrote (agent-items.json) and which agents connected (agents.json) never leave this computer, so a map opened
// from a link or a file reads every agent's item as imported (fromElsewhere), with or without a server to vouch.
export async function encodeMap(doc: MapDoc) {
  const json = new TextEncoder().encode(JSON.stringify(sanitize(doc)));
  return toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

export async function decodeMap(code: string): Promise<MapDoc> {
  const json = await pipe(fromBase64Url(code), new DecompressionStream('deflate-raw'));
  return fromElsewhere(JSON.parse(new TextDecoder().decode(json)));
}

/** A map that came from outside (a share link, a .json file): its agents' items are imported, never the agents' own. */
export const fromElsewhere = (raw: unknown): MapDoc => asImported(sanitize(raw));
