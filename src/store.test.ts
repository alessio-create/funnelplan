import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// server/store.ts reads FUNNELPLAN_HOME when it loads: a fresh folder first.
const home = mkdtempSync(join(tmpdir(), 'fp-store-'));
process.env.FUNNELPLAN_HOME = home;
const store = await import('../server/store.ts');
const FILE = join(home, 'map.json');
const doc = (name: string) => ({ version: 1 as const, name, nodes: [], edges: [] });

test('a map file that cannot be read is never saved over: reading and saving both refuse', () => {
  writeFileSync(FILE, '{"rev": 7, "doc": {"name": "half wri');
  assert.throws(() => store.readStore(), /cannot be read/);
  assert.throws(() => store.writeStore(doc('one change'), 'claude'), /cannot be read/);
  assert.equal(readFileSync(FILE, 'utf8'), '{"rev": 7, "doc": {"name": "half wri');
});

test('the app and Claude changing the map at the same time: no change is lost, every read is a whole map, no save fails', async () => {
  rmSync(FILE, { force: true }); // the test above left a broken file
  const start = store.writeStore(doc('0'), 'app').rev;
  const url = new URL('../server/store.ts', import.meta.url).href;
  const writer = (by: string) => new Promise<number>((done) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e',
      `const s = await import(${JSON.stringify(url)}); for (let i = 0; i < 150; i++) s.withStore(() => { const { doc } = s.readStore(); s.writeStore({ ...doc, name: String(Number(doc.name) + 1) }, '${by}'); });`],
    { env: { ...process.env, FUNNELPLAN_HOME: home }, stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('close', (code) => done(code ?? 1));
  });
  const writing = Promise.all([writer('app'), writer('claude')]);
  let reads = 0, settled = false;
  writing.then(() => { settled = true; });
  while (!settled) {
    try { JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EPERM' && (e as NodeJS.ErrnoException).code !== 'EBUSY') throw e; }
    reads++;
    await new Promise((r) => setTimeout(r, 5)); // the app polls far less often than this
  }
  assert.deepEqual(await writing, [0, 0], 'neither writer threw');
  assert.ok(reads > 10, `the map was read while being written (${reads} reads)`);
  const end = store.readStore();
  assert.equal(end.doc.name, '300', 'each of the 300 changes was made on top of the one before');
  assert.equal(end.rev, start + 300, 'the rev went up once per save, never back');
});

test('a lock left by a process that died is taken: the map can still be saved', () => {
  const lock = join(home, 'map.lock');
  writeFileSync(lock, '');
  const old = new Date(Date.now() - 60_000);
  utimesSync(lock, old, old);
  const rev = store.readStore().rev;
  assert.equal(store.writeStore(doc('after a crash'), 'app').rev, rev + 1);
  assert.throws(() => readFileSync(lock), /ENOENT/, 'the lock is let go after the save');
});
