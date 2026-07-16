// Sediment tests ensure situated heuristics require a real trigger and principle before storage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { toSituatedHeuristic } from '../lib/sediment.mjs';

test('toSituatedHeuristic formats all situated fields', () => {
  assert.equal(
    toSituatedHeuristic({ trigger: 'same failure repeats', principle: 'inspect state', apply: 'compare inputs', source: 'trace' }),
    '**触发器**：same failure repeats / **原则**：inspect state / **应用**：compare inputs / **来源**：trace'
  );
});

test('toSituatedHeuristic rejects empty trigger or principle', () => {
  assert.throws(() => toSituatedHeuristic({ trigger: '', principle: 'inspect state' }), /trigger/);
  assert.throws(() => toSituatedHeuristic({ trigger: 'failure', principle: '  ' }), /principle/);
});
