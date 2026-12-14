import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROWS, SOURCES, bench, bracketOf } from './benchmarks.ts';
import { NICHES } from './model.ts';

type Entry = { value: unknown; source_url: string; region: string; period: string; verified: boolean };
const research: Entry[] = JSON.parse(readFileSync(new URL('../docs/benchmarks/research.json', import.meta.url), 'utf8'));

test('a lookup returns the published figure with its source', () => {
  const cpm = bench('cpm', { platform: 'meta' })!;
  assert.equal(cpm.value, 19.72);
  assert.equal(cpm.unit, 'USD');
  assert.match(cpm.source.url, /^https:\/\/www\.superads\.ai\//);
  assert.equal(cpm.source.short, 'Superads 2026');
  const italy = cpm.alternatives.find((a) => a.alt === 'Italy')!;
  assert.equal(italy.value, 10.8);
  assert.equal(italy.flag, 'currency not stated by the source');
  // Rates come back as a share, ready for the simulation.
  assert.equal(bench('rate', { kind: 'ad', platform: 'meta', niche: 'legal' })!.value, 1.77 / 100);
  assert.equal(bench('rate', { kind: 'page' })!.value, 6.6 / 100);
  assert.equal(bench('rate', { kind: 'email' })!.value, 2.09 / 100);
  assert.equal(bench('open')!.flag, 'inflated by Apple Mail privacy');
  // Facebook and Instagram ads are bought on Meta; search is bought by the click.
  assert.equal(bench('cpm', { platform: 'instagram' })!.value, 19.72);
  assert.equal(bench('cpc', { platform: 'googleads', niche: 'legal' })!.value, 9.87);
  assert.deepEqual(bench('cpm', { platform: 'linkedin' })!.alternatives.map((a) => [a.alt, a.value, a.flag]), [['EU', 36.88, undefined], ['Italy', 41.3, '5 accounts']]);
});

test('a gap stays a gap: no figure where no source has one', () => {
  assert.equal(bench('cpm', { platform: 'youtube' }), undefined);
  assert.equal(bench('cpm', { platform: 'googleads' }), undefined);
  assert.equal(bench('cpc', { platform: 'meta' }), undefined);
  assert.equal(bench('cpm', {}), undefined);
  assert.equal(bench('rate', { kind: 'social', platform: 'instagram' }), undefined);
  assert.equal(bench('rate', { kind: 'form' }), undefined);
  assert.equal(bench('views', { platform: 'youtube', followers: 20_000 }), undefined);
});

test('a niche the source lacks falls back to all industries, and says so', () => {
  const saas = bench('rate', { kind: 'ad', platform: 'meta', niche: 'saas' })!;
  assert.equal(saas.niche, 'all');
  assert.equal(saas.value, 1.93 / 100);
  assert.equal(bench('rate', { kind: 'page', niche: 'realestate' })!.niche, 'all');
  // TikTok has one figure, from e-commerce data: it serves every niche and carries the caution.
  const tiktok = bench('cpm', { platform: 'tiktok', niche: 'legal' })!;
  assert.deepEqual([tiktok.value, tiktok.niche, tiktok.category, tiktok.flag], [4.8, 'all', 'E-commerce', 'e-commerce data, no sample size']);
  // A niche figure offers the all-industries one, and the source's other categories for that niche.
  const health = bench('rate', { kind: 'page', niche: 'health' })!;
  assert.equal(health.niche, 'health');
  assert.deepEqual(health.alternatives.map((a) => a.alt), ['Health (wellness)', 'Health (medical treatment)', 'Health (dental)', 'All industries']);
  for (const niche of NICHES) assert.ok(bench('rate', { kind: 'email', niche }), niche);
});

test('views per post follow the follower bracket; none under 1,000 or over 1,000,000', () => {
  const views = (followers?: number) => bench('views', { platform: 'instagram', followers })?.value;
  assert.deepEqual([999, 1_000, 4_999, 5_000, 12_000, 50_000, 1_000_000, 1_000_001, undefined].map(views), [undefined, 658, 658, 1035, 3225, 4915, 31076, undefined, undefined]);
  assert.equal(bracketOf(99_999), 3);
  assert.match(bench('views', { platform: 'linkedin', followers: 12_000 })!.what, /text post.*10-50K followers/);
  assert.equal(bench('views', { platform: 'tiktok', followers: 12_000 })!.value, 2500);
  assert.equal(bench('views', { platform: 'facebook', followers: 12_000 })!.value, 1000);
});

test('no unverified row gets in: every figure is a verified research entry, and the table matches the script', () => {
  assert.ok(ROWS.length > 100);
  for (const r of ROWS) {
    const hit = research.find((e) => e.verified === true && e.value === r.value && e.source_url === SOURCES[r.src].url && e.region === r.region && e.period === r.period);
    assert.ok(hit, `not a verified research entry: ${JSON.stringify(r)}`);
    assert.match(SOURCES[r.src].url, /^https:\/\//);
  }
  // The figures the research could not verify (seen in a search summary only) are not in the table.
  const unverified = research.filter((e) => e.verified !== true && typeof e.value === 'number');
  assert.ok(unverified.length >= 5);
  for (const e of unverified) assert.ok(!ROWS.some((r) => r.value === e.value && SOURCES[r.src].url === e.source_url), `unverified figure in the table: ${e.value} ${e.source_url}`);
  // The committed table is what the pick script writes from the research file.
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/pick-benchmarks.mjs', import.meta.url)), '--check'], { stdio: 'pipe' });
});
