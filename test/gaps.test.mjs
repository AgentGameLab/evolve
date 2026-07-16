// Gap tests pin evidence-only correction, repetition, and retraction heuristics.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findGaps, NOISE_PATTERNS } from '../lib/gaps.mjs';

test('findGaps finds explicit evidence and sorts by weight', async () => {
  const repeated = 'How do I make this query safe?';
  const traces = {
    sessions: [
      { ts: '1', role: 'user', text: repeated },
      { ts: '2', role: 'assistant', text: 'Actually, I was wrong about the transaction.' },
      { ts: '3', role: 'user', text: repeated },
      { ts: '4', role: 'user', text: repeated },
      { ts: '5', role: 'user', text: "No, that's not what I meant." }
    ],
    commits: []
  };
  const gaps = await findGaps(traces);
  assert.deepEqual(gaps.map((gap) => gap.signal.id), ['corrected', 'self-retract', 'repeated-lookup']);
});

test('findGaps does not invent unsupported signals', async () => {
  const gaps = await findGaps({
    sessions: [
      { ts: '1', role: 'user', text: 'Build the feature.' },
      { ts: '2', role: 'user', text: '[Request interrupted by user]' },
      { ts: '3', role: 'user', text: '[Request interrupted by user]' },
      { ts: '4', role: 'user', text: '[Request interrupted by user]' }
    ],
    commits: []
  });
  assert.deepEqual(gaps, []);
});

test('a system-reminder blob containing a correction produces no gaps', async () => {
  const gaps = await findGaps({
    sessions: [{
      ts: '1',
      role: 'user',
      text: '<system-reminder>\n不对，这段是注入上下文。\n</system-reminder>'
    }],
    commits: []
  });
  assert.deepEqual(gaps, []);
});

test('an interrupted-request artifact repeated five times produces no gaps', async () => {
  const gaps = await findGaps({
    sessions: Array.from({ length: 5 }, (_, index) => ({
      ts: String(index), role: 'user', text: '[Request interrupted by user]'
    })),
    commits: []
  });
  assert.deepEqual(gaps, []);
});

test('an image artifact repeated three times produces no gaps', async () => {
  const image = '[Image: original 2036x1389, displayed at 2000x1364]';
  const gaps = await findGaps({
    sessions: Array.from({ length: 3 }, (_, index) => ({
      ts: String(index), role: 'user', text: image
    })),
    commits: []
  });
  assert.deepEqual(gaps, []);
});

test('a genuine short user correction produces exactly one corrected gap', async () => {
  const gaps = await findGaps({
    sessions: [{ ts: '1', role: 'user', text: '不对，不是这个意思' }],
    commits: []
  });
  assert.deepEqual(gaps.map((gap) => gap.signal.id), ['corrected']);
});

test('a 2000-character paste containing a correction phrase produces no gaps', async () => {
  const paste = `${'长文本'.repeat(667)}不对`;
  assert.ok(paste.length >= 2000);
  const gaps = await findGaps({
    sessions: [{ ts: '1', role: 'user', text: paste }],
    commits: []
  });
  assert.deepEqual(gaps, []);
});

test('a correction phrase inside a Markdown quote produces no gaps', async () => {
  const gaps = await findGaps({
    sessions: [{ ts: '1', role: 'user', text: '> 不对，不是这个意思' }],
    commits: []
  });
  assert.deepEqual(gaps, []);
});

test('an assistant retraction inside a code fence produces no gaps', async () => {
  const gaps = await findGaps({
    sessions: [{ ts: '1', role: 'assistant', text: '```text\nActually, I was wrong.\n```' }],
    commits: []
  });
  assert.deepEqual(gaps, []);
});

test('corrected evidence is capped at 120 characters', async () => {
  const gaps = await findGaps({
    sessions: [{ ts: '1', role: 'user', text: `不对，${'补充'.repeat(90)}` }],
    commits: []
  });
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].evidence.excerpt.length, 120);
});

test('NOISE_PATTERNS cover bracketed artifacts, system reminders, and caveats', () => {
  const samples = ['[System]', '<system-reminder>noise', 'Caveat: synthetic context'];
  for (const sample of samples) {
    assert.ok(NOISE_PATTERNS.some((pattern) => pattern.test(sample)), sample);
  }
});
