// Inference tests prove that concrete fixture markers produce conservative project metadata.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inferProject } from '../lib/infer.mjs';

test('inferProject detects a React web fixture and tolerates no Git repository', async (t) => {
  const fixture = await mkdtemp(join(tmpdir(), 'evolve-infer-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  await writeFile(join(fixture, 'package.json'), JSON.stringify({ dependencies: { react: '^19.0.0' } }));
  await writeFile(join(fixture, 'README.md'), 'A fixture web application.');
  await mkdir(join(fixture, 'src'));
  await mkdir(join(fixture, 'node_modules'));

  const project = await inferProject(fixture);
  assert.equal(project.domain, 'web');
  assert.deepEqual(project.languages, ['JavaScript']);
  assert.ok(project.frameworks.includes('react'));
  assert.deepEqual(project.topDirs, ['src']);
  assert.match(project.signals.readmeExcerpt, /fixture web/);
});

test('inferProject returns a valid empty profile for an empty folder', async (t) => {
  const fixture = await mkdtemp(join(tmpdir(), 'evolve-empty-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const project = await inferProject(fixture);
  assert.equal(project.domain, 'unknown');
  assert.deepEqual(project.languages, []);
  assert.deepEqual(project.recentThemes, []);
});
