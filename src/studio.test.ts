import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { writeStep } from './studio.ts';

const doc = () => TEMPLATES.find((t) => t.id === 'flow')!.build();
const stepId = (label: string) => doc().nodes.find((n) => n.type === 'step' && n.data.label === label)!.id;
const withFetch = async (fake: typeof fetch, run: () => Promise<unknown>) => {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await run(); } finally { globalThis.fetch = real; }
};

test('a failed write says what failed, not "Claude is not connected"', async () => {
  const id = stepId('Landing page');
  const errorOf = (fake: typeof fetch) => withFetch(fake, () => writeStep(doc(), id, '', new AbortController().signal, () => {})).then(() => '', (e: Error) => e.message);
  const net = await errorOf(async () => { throw new TypeError('Failed to fetch'); });
  assert.match(net, /Failed to fetch/);
  assert.doesNotMatch(net, /not connected/);
  const http = await errorOf(async () => new Response('Forbidden', { status: 403 }));
  assert.match(http, /403/);
  assert.match(http, /Forbidden/);
});
