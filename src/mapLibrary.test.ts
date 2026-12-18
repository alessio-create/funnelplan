import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { MAP_ID, sanitize, type MapDoc } from './model.ts';
import { decodeMap, encodeMap } from './share.ts';
import { addMap, bridgeLibrary, browserLibrary, count, editedAgo, fileOpen, isBlank, leaveMap, openLibrary, type MapLibrary } from './mapLibrary.ts';

// The bridge keeps its files in FUNNELPLAN_HOME, read when server/store.ts loads: point it at a fresh folder first.
const home = mkdtempSync(join(tmpdir(), 'funnelplan-test-'));
process.env.FUNNELPLAN_HOME = home;
const store = await import('../server/store.ts');
const { handler } = await import('../server/bridge.ts');
assert.equal(store.DIR, home, 'these tests never touch the real ~/.funnelplan');
// The real bridge, on a port of its own, answering this computer only.
const server = createServer((req, res) => handler(req, res, () => { res.statusCode = 404; res.end(); }));
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); rmSync(home, { recursive: true, force: true }); });

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(),
  };
}
const map = (name: string, steps: string[], id?: string): MapDoc => sanitize({
  version: 1, id, name, edges: [],
  nodes: steps.map((label, i) => ({ id: `n${i}`, type: 'step', position: { x: i * 330, y: 0 }, data: { label, kind: 'page', color: 'yellow' } })),
});
const withStep = (d: MapDoc, label: string): MapDoc => ({ ...d, nodes: [...d.nodes, { id: `x${d.nodes.length}`, type: 'step', position: { x: 0, y: 400 }, data: { label, kind: 'email', color: 'blue' } }] });

const BACK_ENDS: [string, () => MapLibrary][] = [
  ['this browser\'s storage', () => browserLibrary(fakeStorage())],
  ['the bridge (files in a folder)', () => { rmSync(join(home, 'maps'), { recursive: true, force: true }); return bridgeLibrary(base); }],
];

for (const [where, open] of BACK_ENDS) {
  test(`the library files, lists, reads and removes maps: ${where}`, async () => {
    const lib = open();
    assert.deepEqual(await lib.list(), []);
    const a = map('Launch', ['Ad', 'Page'], 'aaaa1111');
    const b = map('Webinar', ['Email'], 'bbbb2222');
    const c = { ...map('Blank one', [], 'cccc3333'), description: 'Nothing in it yet' };
    assert.deepEqual(await lib.put(a, 1000), { id: 'aaaa1111', name: 'Launch', pieces: 2, updatedAt: 1000 });
    await lib.put(b, 3000);
    await lib.put(c, 2000);
    assert.deepEqual(await lib.list(), [
      { id: 'bbbb2222', name: 'Webinar', pieces: 1, updatedAt: 3000 },
      { id: 'cccc3333', name: 'Blank one', pieces: 0, updatedAt: 2000 },
      { id: 'aaaa1111', name: 'Launch', pieces: 2, updatedAt: 1000 },
    ], 'the most recently edited first, and nothing but the four listing fields');
    assert.deepEqual(await lib.get('aaaa1111'), { id: 'aaaa1111', name: 'Launch', pieces: 2, updatedAt: 1000, doc: a });
    assert.equal(await lib.get('zzzz9999'), null, 'no such map');

    // Filing a map again with nothing changed keeps its time; an edit moves it to the top.
    assert.equal((await lib.put(a)).updatedAt, 1000, 'opening a map is not editing it');
    const before = Date.now();
    const edited = await lib.put(withStep({ ...a, name: 'Launch v2' }, 'Follow-up'));
    assert.ok(edited.updatedAt >= before);
    assert.deepEqual([edited.name, edited.pieces], ['Launch v2', 3]);
    assert.deepEqual((await lib.list()).map((m) => m.id), ['aaaa1111', 'bbbb2222', 'cccc3333']);

    await lib.remove('bbbb2222');
    await lib.remove('bbbb2222'); // gone already: no error
    assert.equal(await lib.get('bbbb2222'), null);
    assert.deepEqual((await lib.list()).map((m) => m.id), ['aaaa1111', 'cccc3333']);

    // An id that is not one never reaches a file or a key.
    await assert.rejects(lib.put(map('No id', ['x'])), 'a map is filed under its id: without one it is refused');
    await assert.rejects(lib.put({ ...a, id: '../map' }));
    assert.equal(await lib.get('../map'), null);
    await lib.remove('../map');
    assert.equal((await lib.list()).length, 2);
  });

  test(`switching keeps both maps intact: ${where}`, async () => {
    const lib = open();
    const a = await addMap(lib, map('A', ['a1', 'a2']));
    const b = await addMap(lib, map('B', ['b1']));
    assert.ok(MAP_ID.test(a.id!) && MAP_ID.test(b.id!) && a.id !== b.id, 'each new map gets an id of its own');
    // A is open and was edited. Switching to B files A as it is and opens B as it was.
    const a2 = withStep({ ...a, name: 'A, edited' }, 'a3');
    await leaveMap(lib, a2);
    const openB = (await lib.get(b.id!))!.doc;
    assert.deepEqual(openB, b);
    // B is edited, then back to A: A comes back with its edit, B keeps its own.
    const b2 = { ...openB, description: 'Changed while open' };
    await leaveMap(lib, b2);
    assert.deepEqual((await lib.get(a.id!))!.doc, sanitize(a2));
    assert.deepEqual((await lib.get(b.id!))!.doc, sanitize(b2));
    assert.equal((await lib.list()).length, 2);

    // A map still blank is dropped when it is left; one with a name or anything typed in it is kept.
    const blank = await addMap(lib, { version: 1, name: 'Untitled map', nodes: [], edges: [] });
    assert.ok(isBlank(blank));
    assert.equal((await lib.list()).length, 3, 'while it is open it is in the list');
    await leaveMap(lib, blank);
    assert.equal((await lib.list()).length, 2);
    // Unless another tab put pieces in it meanwhile: a tab still showing it blank must not take that work away.
    const stale = await addMap(lib, { version: 1, name: 'Untitled map', nodes: [], edges: [] });
    await lib.put(withStep(stale, 'Added in the other tab'));
    await leaveMap(lib, stale);
    assert.equal((await lib.get(stale.id!))!.pieces, 1);
    await lib.remove(stale.id!);
    const named = await addMap(lib, { version: 1, name: 'Q1 launch', nodes: [], edges: [] });
    assert.ok(!isBlank(named) && !isBlank({ ...blank, goal: 'Booked calls' }));
    await leaveMap(lib, named);
    assert.equal((await lib.list()).length, 3);
  });

  test(`a share link adds a map instead of replacing one: ${where}`, async () => {
    const lib = open();
    const mine = await addMap(lib, map('Mine', ['x']));
    // Someone reworks my map and shares it back: the link carries the same id.
    const theirs = await decodeMap(await encodeMap(withStep({ ...mine, name: 'Mine, reworked' }, 'y')));
    assert.equal(theirs.id, mine.id);
    const made = await addMap(lib, theirs);
    assert.notEqual(made.id, mine.id, 'the id is taken: the shared map gets its own');
    assert.equal((await lib.list()).length, 2);
    assert.deepEqual((await lib.get(mine.id!))!.doc, mine, 'my map is as I left it');
    assert.deepEqual((await lib.get(made.id!))!.doc, { ...theirs, id: made.id });
    // A map this library never held keeps the id it came with; a link from before ids gets one.
    assert.equal((await addMap(lib, await decodeMap(await encodeMap(map('Other', ['z'], 'zz99zz99'))))).id, 'zz99zz99');
    const old = await addMap(lib, await decodeMap(await encodeMap(map('Old link', ['w']))));
    assert.match(old.id!, MAP_ID);
    assert.equal((await lib.list()).length, 4);
  });
}

test('the bridge keeps each map in its own file, next to map.json and never in its place', async () => {
  rmSync(join(home, 'maps'), { recursive: true, force: true });
  const shared = store.writeStore(map('The open map', ['s'], 'open1234'), 'app');
  const lib = bridgeLibrary(base);
  await lib.put(map('Filed', ['a', 'b'], 'file5678'), 5000);
  assert.deepEqual(readdirSync(join(home, 'maps')), ['file5678.json']);
  const onDisk = JSON.parse(readFileSync(join(home, 'maps', 'file5678.json'), 'utf8'));
  assert.deepEqual(Object.keys(onDisk), ['id', 'name', 'pieces', 'updatedAt', 'doc']);
  assert.deepEqual([onDisk.id, onDisk.name, onDisk.pieces, onDisk.updatedAt, onDisk.doc.id], ['file5678', 'Filed', 2, 5000, 'file5678']);
  assert.deepEqual(store.readStore(), shared, 'map.json is untouched: it stays the open map');
  // A file that is not a map, or not named like one, is not listed; asked for, one that cannot be read is an error, never "no map".
  writeFileSync(join(home, 'maps', 'junk1234.json'), 'not json');
  writeFileSync(join(home, 'maps', 'notes.txt'), 'x');
  assert.deepEqual((await lib.list()).map((m) => m.id), ['file5678']);
  await assert.rejects(lib.get('junk1234'), /500/);
});

test('the bridge refuses an id that is not one, before it can name a file', async () => {
  rmSync(join(home, 'maps'), { recursive: true, force: true });
  store.writeStore(map('The open map', ['s'], 'open1234'), 'app');
  writeFileSync(join(home, 'secret.json'), '{"keep":"me"}');
  const body = JSON.stringify({ doc: map('Evil', ['x'], 'evil1234') });
  const ours = { 'x-sitemap-studio': '1' };
  const ask = (method: string, path: string, headers: Record<string, string> = ours, send?: string) => new Promise<number>((done, fail) => {
    const r = request(base, { method, path, headers }, (res) => { res.resume(); res.on('end', () => done(res.statusCode ?? 0)); });
    r.on('error', fail);
    r.end(send);
  });
  const tricks = ['../map', '..%2Fmap', '..%5Cmap', '%2e%2e/secret', '../../etc/passwd', 'a/b', 'evil1234/extra', 'evil1234.json', 'abc', 'EVIL1234', 'a'.repeat(25), 'com1', 'evil%20123', ''];
  for (const t of tricks) {
    assert.equal(await ask('GET', `/api/maps/${t}`), 400, `GET ${t}`);
    assert.equal(await ask('PUT', `/api/maps/${t}`, ours, body), 400, `PUT ${t}`);
    assert.equal(await ask('DELETE', `/api/maps/${t}`), 400, `DELETE ${t}`);
  }
  assert.equal(await ask('GET', '/api/mapsecret'), 400, 'a longer name is no library address');
  assert.equal(readFileSync(join(home, 'secret.json'), 'utf8'), '{"keep":"me"}');
  assert.equal(store.readStore().doc.name, 'The open map');
  assert.ok(!existsSync(join(home, 'maps')), 'nothing was written anywhere');
  for (const bad of ['../map', '..', 'a/b', 'com1', '']) {
    assert.throws(() => store.readMap(bad), `readMap ${bad}`);
    assert.throws(() => store.writeMap(bad, map('Evil', ['x'])), `writeMap ${bad}`);
    assert.throws(() => store.deleteMap(bad), `deleteMap ${bad}`);
  }

  // The same guards as /api/map: only the app's own page, on this computer.
  assert.equal(await ask('GET', '/api/maps', {}), 403, 'no header');
  assert.equal(await ask('GET', '/api/maps', { ...ours, origin: 'https://evil.example' }), 403, 'another site');
  assert.equal(await ask('PUT', '/api/maps/evil1234', { origin: 'https://evil.example' }, body), 403);
  assert.equal(await ask('GET', '/api/maps'), 200);

  // What is filed is a map, under the id in the address.
  assert.equal(await ask('PUT', '/api/maps/good1234', ours, 'not json'), 400);
  assert.equal(await ask('PUT', '/api/maps/good1234', ours, JSON.stringify({ doc: { nodes: 'x' } })), 400);
  assert.ok(!existsSync(join(home, 'maps', 'good1234.json')));
  assert.equal(await ask('PUT', '/api/maps/good1234', ours, body), 200);
  assert.equal((await bridgeLibrary(base).get('good1234'))!.doc.id, 'good1234', 'the address names the file, whatever id the body carried');
  assert.equal(await ask('POST', '/api/maps/good1234', ours, body), 405);
  assert.equal(await ask('DELETE', '/api/maps'), 405);
});

test('first run: the open map and the "previous" map from before the library become its first entries', async () => {
  const storage = fakeStorage();
  const lib = browserLibrary(storage);
  const previous = map('The one before', ['p1', 'p2', 'p3']);
  storage.setItem('sitemap-studio:previous', JSON.stringify(previous));
  const open = map('On screen', ['o1'], 'open1234'); // the app gave it its id when it loaded
  await fileOpen(lib, storage, open);
  const list = await lib.list();
  assert.deepEqual(list.map((m) => [m.name, m.pieces]), [['On screen', 1], ['The one before', 3]], 'the open map first');
  assert.match(list[1].id, MAP_ID);
  assert.deepEqual((await lib.get(list[1].id))!.doc, { ...previous, id: list[1].id });
  assert.equal(storage.getItem('sitemap-studio:previous'), null, 'the old key is gone once its map is filed');
  // Every later start files the open map again and changes nothing.
  await fileOpen(lib, storage, open);
  assert.deepEqual(await lib.list(), list);

  // A "previous" that holds no map is dropped; one that cannot be filed stays for the next start.
  storage.setItem('sitemap-studio:previous', '{broken');
  await fileOpen(lib, storage, open);
  assert.equal(storage.getItem('sitemap-studio:previous'), null);
  assert.equal((await lib.list()).length, 2);
  storage.setItem('sitemap-studio:previous', JSON.stringify(previous));
  await assert.rejects(fileOpen({ ...lib, put: async () => { throw new Error('storage full'); } }, storage, open));
  assert.notEqual(storage.getItem('sitemap-studio:previous'), null, 'never dropped before it is safe in the library');
});

test('the app uses the bridge when it answers and this browser\'s storage when it does not', async () => {
  rmSync(join(home, 'maps'), { recursive: true, force: true });
  const storage = fakeStorage();
  await (await openLibrary(storage, base)).put(map('On disk', ['a'], 'disk1234'));
  assert.ok(existsSync(join(home, 'maps', 'disk1234.json')));
  assert.equal(storage.length, 0);
  // A static host answers every address with the page itself: that is no bridge.
  const page = createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end('<!doctype html>'); });
  await new Promise<void>((done) => page.listen(0, '127.0.0.1', done));
  await (await openLibrary(storage, `http://127.0.0.1:${(page.address() as AddressInfo).port}`)).put(map('In the browser', ['a'], 'brow1234'));
  page.close();
  assert.equal(storage.length, 1);
  assert.ok(!existsSync(join(home, 'maps', 'brow1234.json')));
});

test('"edited 2 days ago": the time since a map last changed', () => {
  const now = Date.UTC(2026, 11, 14, 12);
  const s = 1000, m = 60 * s, h = 60 * m, d = 24 * h;
  assert.deepEqual([5 * s, 59 * s, 1 * m, 5 * m, 1 * h, 23 * h, 1 * d, 2 * d, 6 * d, 8 * d, 21 * d, 45 * d, 200 * d, 800 * d].map((ago) => editedAgo(now - ago, now)), [
    'edited just now', 'edited just now', 'edited 1 minute ago', 'edited 5 minutes ago', 'edited 1 hour ago', 'edited 23 hours ago',
    'edited yesterday', 'edited 2 days ago', 'edited 6 days ago', 'edited last week', 'edited 3 weeks ago', 'edited last month', 'edited 6 months ago', 'edited 2 years ago',
  ]);
  assert.equal(editedAgo(now + 5 * m, now), 'edited just now', 'a clock a little ahead is not the future');
  assert.equal(editedAgo(0, now), '', 'an unknown time says nothing');
  assert.deepEqual([count(0, 'piece'), count(1, 'piece'), count(1, 'decision'), count(17, 'piece')], ['0 pieces', '1 piece', '1 decision', '17 pieces']);
});
