import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';
import { feedOrder } from './flow.ts';
import { toPrompt } from './prompt.ts';

test('the build prompt lists the pages in reading order, with their sections, and the journey as context', () => {
  const doc = TEMPLATES.find((t) => t.id === 'flow')!.build();
  const landing = doc.nodes.find((n) => n.type === 'step' && n.data.label === 'Landing page')!;
  if (landing.type === 'step') landing.data.sections = ['Hero', 'What you get', 'FAQ'];
  const prompt = toPrompt(doc, feedOrder(doc.nodes, doc.edges))!;
  assert.ok(prompt.startsWith('Build the pages of "Pre-launch growth engine"'));
  assert.match(prompt, /### 1\. Landing page[\s\S]*- Hero\n- What you get\n- FAQ/);
  assert.ok(prompt.indexOf('Landing page') < prompt.indexOf('Questionnaire page'), 'pages follow the order people reach them');
  assert.match(prompt, /## The rest of the journey[\s\S]*Decision "Qualified\?": .*\(if yes\)/);
});

test('a map without pages gives no prompt', () => {
  const doc = TEMPLATES.find((t) => t.id === 'delivery')!.build();
  assert.equal(toPrompt(doc, feedOrder(doc.nodes, doc.edges)), null);
});
