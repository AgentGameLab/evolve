// Essence tests ensure mappings fail loudly when their evidence strength or boundary is absent.
import assert from 'node:assert/strict';
import test from 'node:test';
import { STRENGTH, validateMapping } from '../lib/essence.mjs';

const valid = {
  surface: 'Repeated retries',
  essence: 'Feedback without state change',
  discipline: 'control theory',
  boundary: 'Only when the retry receives equivalent input',
  strength: STRENGTH.ANALOGY
};

test('validateMapping accepts a complete mapping', () => {
  assert.equal(validateMapping(valid), valid);
});

test('validateMapping rejects missing boundary and invalid strength', () => {
  assert.throws(() => validateMapping({ ...valid, boundary: '' }), /boundary/);
  assert.throws(() => validateMapping({ ...valid, strength: 'rhyming' }), /strength/);
});
