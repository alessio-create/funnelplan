import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

test('the app and Claude saving at the same time: every read is a whole map, no save fails', async () => {
  rmSync(FILE, { force: true }); // the test above left a broken file
  store.writeStore(doc('start'), 'app');
  const url = new URL('../server/store.ts', import.meta.url).href;
  const writer = (by: string) => new Promise<number>((done) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e',
      `const s = await import(${JSON.stringify(url)}); for (let i = 0; i < 150; i++) s.writeStore({ version: 1, name: '${by} ' + i, nodes: [], edges: [] }, '${by}');`],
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
  assert.ok(store.readStore().rev >= 2);
});
