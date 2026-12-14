import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capturesLead, makeEdge, needsLead, sanitize, type AppNode, type Kind, type StepData, type StepNode } from './model.ts';

const step = (id: string, kind: Kind, data: Partial<StepData> = {}): StepNode =>
  ({ id, type: 'step', position: { x: 0, y: 0 }, data: { label: id, kind, color: 'blue', ...data } });

test('where people become leads: the default for each step, and the step\'s own switch over it', () => {
  const on = (kind: Kind, data: Partial<StepData> = {}) => capturesLead(step('x', kind, data));
  assert.deepEqual((['form', 'booking', 'payment'] as Kind[]).map((k) => on(k)), [true, true, true]);
  assert.deepEqual((['start', 'ad', 'social', 'content', 'page', 'community', 'data', 'system', 'task', 'goal'] as Kind[]).map((k) => on(k)), Array(10).fill(false));
  assert.equal(on('page', { sections: [{ id: 'a', type: 'hero', title: 'Hero' }, { id: 'b', type: 'form', title: 'Sign up' }] }), true, 'a page with a form section');
  assert.equal(on('page', { sections: [{ id: 'a', type: 'hero', title: 'Hero' }] }), false);
  assert.equal(on('page', { page: { kind: 'thank-you' } }), true, 'you only get to a thank-you page by sending the form');
  assert.equal(on('page', { page: { kind: 'pricing' } }), false);
  // The step's own switch wins, both ways.
  assert.equal(on('form', { lead: false }), false);
  assert.equal(on('page', { lead: false, page: { kind: 'thank-you' } }), false);
  assert.equal(on('page', { lead: true }), true);
  assert.equal(on('community', { lead: true }), true);
  // An email, a message or a call needs a lead: it never makes one.
  assert.deepEqual((['email', 'message', 'call'] as Kind[]).map((k) => [needsLead(step('x', k)), on(k), on(k, { lead: true })]), Array(3).fill([true, false, false]));
  assert.equal(needsLead(step('x', 'form')), false);
  const decision: AppNode = { id: 'd', type: 'decision', position: { x: 0, y: 0 }, data: { label: '?' } };
  assert.deepEqual([capturesLead(decision), needsLead(decision), capturesLead(undefined)], [false, false, false]);
});

test('a map keeps `lead` only as true or false', () => {
  const doc = sanitize({
    nodes: [step('a', 'page', { lead: true }), step('b', 'form', { lead: false }), step('c', 'page'), { ...step('d', 'page'), data: { label: 'd', kind: 'page', color: 'blue', lead: 'yes' } }],
    edges: [makeEdge({ source: 'a', target: 'b' })],
  });
  assert.deepEqual(doc.nodes.map((n) => (n.type === 'step' ? n.data.lead : null)), [true, false, undefined, undefined]);
  assert.equal('lead' in doc.nodes[2].data, false, 'unset stays out of the file');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(doc))), doc, 'saving it again changes nothing');
});
