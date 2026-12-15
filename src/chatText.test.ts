import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocksOf, drawProgress, phaseOf, spansOf, tookText } from './chatText.ts';

test('an answer reads as paragraphs, labels and lists', () => {
  const text = 'The weak point is **Thank-you page**.\nIt asks for nothing.\n\nWhat to change:\n- **Thank-you page**: add the call link\n- **Email 2**: one ask\n\n1. Write it\n2. Test it\nThat is all.';
  assert.deepEqual(blocksOf(text), [
    { kind: 'p', lines: ['The weak point is **Thank-you page**.', 'It asks for nothing.'] },
    { kind: 'label', lines: ['What to change'] },
    { kind: 'ul', lines: ['**Thank-you page**: add the call link', '**Email 2**: one ask'] },
    { kind: 'ol', lines: ['Write it', 'Test it'] },
    { kind: 'p', lines: ['That is all.'] },
  ]);
});

test('a long line ending in a colon stays a sentence, and stray markup shows as typed', () => {
  const long = 'This sentence is far too long to be a label for the list that follows it below:';
  assert.equal(blocksOf(long)[0].kind, 'p');
  assert.deepEqual(blocksOf('# Not a heading'), [{ kind: 'p', lines: ['# Not a heading'] }]);
  assert.deepEqual(spansOf('Open **Email 2** and **Ad**.'), ['Open ', 'Email 2', ' and ', 'Ad', '.']);
  assert.deepEqual(spansOf('a * b'), ['a * b']);
  // Mid-stream, a bold that has not closed yet reads as plain words.
  assert.deepEqual(spansOf('- **Email 2**: one ask, **Intake form*'), ['- ', 'Email 2', ': one ask, Intake form']);
  assert.deepEqual(spansOf('**Intake fo'), ['Intake fo']);
});

test('the phase follows the part of the answer that is streaming', () => {
  assert.equal(phaseOf(''), 'Reading the map');
  assert.equal(phaseOf('{"say":"'), 'Reading the map');
  assert.equal(phaseOf('{"say":"Adding two'), 'Answering');
  assert.equal(phaseOf('{"say":"Done","map":{"name"'), 'Drawing the map');
  assert.equal(phaseOf('{"say":"Done","map":null,"write":{"step"'), 'Writing the piece');
  assert.equal(phaseOf('{"say":"Done","map":null,"write":null,"site":[{'), 'Planning the pages');
  assert.equal(phaseOf('Plain words'), 'Answering');
});

test('time worked reads short', () => {
  assert.equal(tookText(300), '1 s');
  assert.equal(tookText(12_400), '12 s');
  assert.equal(tookText(60_000), '1 min');
  assert.equal(tookText(72_000), '1 min 12 s');
});

test('drawProgress: the name, then the steps by name as they stream in, then the arrows', () => {
  assert.deepEqual(drawProgress(''), { name: '', steps: [], arrows: false });
  assert.deepEqual(drawProgress('{"name":"Bookkeep'), { name: '', steps: [], arrows: false }, 'a half-written name is not shown yet');
  const head = '{"name":"From ad to \\"call\\"","description":"A label: \\"label\\" here","nodes":[{"id":"a","label":"Google  Ads","kind":"ad"},{"id":"b","label":"Landing page","kind":"page"},{"id":"c","label":"Intake fo';
  assert.deepEqual(drawProgress(head), { name: 'From ad to "call"', steps: ['Google Ads', 'Landing page'], arrows: false }, 'the description is not a step; the third label is not finished');
  assert.equal(drawProgress(head + 'rm"}],"edges":[').arrows, false, 'no arrow written yet');
  const all = drawProgress(head + 'rm"}],"edges":[{"source":"a","target":"b","label":"Click"}]}');
  assert.deepEqual([all.steps.length, all.arrows], [3, true], 'an arrow label is not a step');
});
