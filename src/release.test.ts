// Release hygiene: package.json, both plugin files and the changelog agree on the version,
// so a release never ships half-bumped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const json = (file: string) => JSON.parse(read(file));

test('package.json, plugin.json, marketplace.json, the MCP server and the changelog name the same version', () => {
  const pkg = json('package.json').version;
  const plugin = json('.claude-plugin/plugin.json').version;
  const entry = json('.claude-plugin/marketplace.json').plugins.find((p: { name: string }) => p.name === 'funnelplan');
  assert.ok(entry, 'marketplace.json lists funnelplan');
  const mcp = /new McpServer\(\{ name: '[^']+', version: '([^']+)' \}\)/.exec(read('server/mcp.ts'));
  assert.ok(mcp, 'server/mcp.ts names its version');
  const top = /^## (\d+\.\d+\.\d+) \(\d{4}-\d{2}-\d{2}\)$/m.exec(read('CHANGELOG.md'));
  assert.ok(top, 'CHANGELOG.md has a release heading like "## 0.2.0 (2026-12-15)"');
  assert.match(pkg, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(
    { plugin, marketplace: entry.version, mcp: mcp[1], changelog: top[1] },
    { plugin: pkg, marketplace: pkg, mcp: pkg, changelog: pkg },
    `every version must be package.json's ${pkg}`,
  );
});
