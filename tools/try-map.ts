// Draws a map with Claude exactly as the app does (Claude Code + your subscription) and checks it.
// Run: npm run try-map -- "your strategy in words"
import { writeFileSync } from 'node:fs';
import { runClaude } from '../server/claude.ts';
import { mapRequest, parseMap, toDoc } from '../src/studio.ts';
import { checkMap } from '../src/health.ts';
import { feedOrder } from '../src/flow.ts';
import { platformOf } from '../src/platforms.ts';

const prompt = process.argv.slice(2).join(' ')
  || 'A webinar funnel for a business coach: Meta ads to a free webinar, a replay email for people who miss it, then a sales call.';
const started = Date.now();
let chars = 0;
const out = await runClaude(mapRequest(prompt, null), (t) => { chars += t.length; });
const doc = toDoc(parseMap(out), []);
const health = checkMap(doc.nodes, doc.edges);
const byId = new Map(doc.nodes.map((n) => [n.id, n]));
console.log(`"${doc.name}" in ${Math.round((Date.now() - started) / 1000)}s (${out.structured ? 'structured output' : `parsed from ${chars} chars of text`})`);
console.log(`${health.stats.pieces} pieces, ${health.stats.decisions} decisions, ${health.stats.loops} loops back, health ${health.score}`);
for (const i of health.issues) console.log(`  [${i.level}] ${i.title}`);
console.log('Order:', feedOrder(doc.nodes, doc.edges).map((id) => {
  const n = byId.get(id)!;
  const p = n.type === 'step' ? platformOf(n.data) : undefined;
  return `${(n.data as { label: string }).label}${p ? ` [${p.name}]` : ''}`;
}).join(' > '));
writeFileSync('try-map.json', JSON.stringify(doc, null, 2));
console.log('Saved try-map.json: open it in the app from the map menu: New map, then Open a .json.');
