// Transcript sanitation tests pin the boundary between human evidence and harness context.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { isHumanAuthored, readTraces, sanitizeText } from '../adapters/claude-code/traces.mjs';

test('sanitizeText strips a system-reminder block', () => {
  assert.equal(
    sanitizeText('保留前文\n<system-reminder>\n不对，这是系统上下文。\n</system-reminder>\n保留后文'),
    '保留前文\n\n保留后文'
  );
});

test('sanitizeText returns empty text for an interrupted-request artifact', () => {
  assert.equal(sanitizeText('[Request interrupted by user]'), '');
});

test('sanitizeText strips local-command and command wrapper blocks', () => {
  const raw = [
    '保留',
    '<local-command-caveat>删除本地命令内容</local-command-caveat>',
    '<command-message>删除命令内容</command-message>',
    '继续'
  ].join('\n');
  assert.equal(sanitizeText(raw), '保留\n\n继续');
});

test('sanitizeText strips a current-reality context paragraph', () => {
  const raw = '[当前现实 · 每轮刷新]\n现在：2026/7/16\n来源：daemon\n\n用户正文';
  assert.equal(sanitizeText(raw), '用户正文');
});

test('sanitizeText drops recent-conversation history and everything after it', () => {
  const raw = '用户正文\n## 近期对话历史\n[旁听·成员] 不对';
  assert.equal(sanitizeText(raw), '用户正文');
});

test('sanitizeText rejects image, system, tool, and caveat artifacts', () => {
  const artifacts = [
    '[Image: original 2036x1389, displayed at 2000x1364]',
    '[System]',
    '[Tool]',
    'Caveat: synthetic context'
  ];
  for (const artifact of artifacts) assert.equal(sanitizeText(artifact), '');
});

test('sanitizeText trims whitespace and collapses three newlines to two', () => {
  assert.equal(sanitizeText('  first\n\n\n\nsecond  '), 'first\n\nsecond');
});

test('isHumanAuthored rejects non-human and noisy messages', () => {
  assert.equal(isHumanAuthored({ role: 'assistant', text: '不对' }), false);
  assert.equal(isHumanAuthored({ role: 'user', text: 'x'.repeat(601) }), false);
  assert.equal(isHumanAuthored({ role: 'user', text: '[System]' }), false);
  assert.equal(isHumanAuthored({ role: 'user', text: '{"ok":true}' }), false);
  assert.equal(isHumanAuthored({ role: 'user', text: '<tool-result>ok</tool-result>' }), false);
  assert.equal(isHumanAuthored({ role: 'user', text: 'error: timeout' }), false);
});

test('isHumanAuthored accepts a short genuine user line', () => {
  assert.equal(isHumanAuthored({ role: 'user', text: '不对，不是这个意思' }), true);
});

test('readTraces sanitizes emitted messages and preserves raw provenance', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'evolve-traces-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const project = join(home, '.claude', 'projects', 'sample');
  await mkdir(project, { recursive: true });
  const raw = '请继续\n<system-reminder>不对，这是注入内容。</system-reminder>';
  const records = [
    { timestamp: '1', type: 'user', message: { role: 'user', content: raw } },
    { timestamp: '2', type: 'user', message: { role: 'user', content: '[System]' } }
  ];
  await writeFile(join(project, 'session.jsonl'), `${records.map(JSON.stringify).join('\n')}\n`, 'utf8');

  const traces = await readTraces({ home });

  assert.deepEqual(traces.sessions, [{ ts: '1', role: 'user', text: '请继续', raw }]);
});
