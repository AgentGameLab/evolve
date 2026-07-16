// Project-only cold-start inference derives a conservative working profile without a questionnaire.
import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { safeJson, safeRead } from './util.mjs';

const execFileAsync = promisify(execFile);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build']);
const WEB_FRAMEWORKS = ['next', 'react', 'vue', 'svelte', 'angular', 'express', 'nuxt'];
const DATA_FRAMEWORKS = ['airflow', 'pandas', 'torch', 'tensorflow', 'numpy', 'polars'];
const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'add', 'fix', 'update',
  'remove', 'change', 'chore', 'feat', 'docs', 'test', 'style', 'refactor', 'perf',
  'build', 'revert', 'merge', 'release', 'bump', 'use', 'using', 'support', 'version'
]);

function unique(values) {
  return [...new Set(values)];
}

function commitThemes(log) {
  const counts = new Map();
  for (const line of log.split(/\r?\n/)) {
    const subject = line.replace(/^[0-9a-f]+\s+/i, '').replace(
      /^(?:feat|fix|chore|docs|test|style|refactor|perf|build|ci|revert)(?:\([^)]*\))?!?:\s*/i,
      ''
    );
    const words = subject.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) ?? [];
    for (const raw of words) {
      const word = raw.replace(/^[-_]+|[-_]+$/g, '');
      if (word.length < 3 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([word]) => word);
}

export async function inferProject(cwd) {
  const empty = {
    languages: [], frameworks: [], domain: 'unknown', topDirs: [], recentThemes: [], signals: {}
  };

  let entries = [];
  try {
    entries = await readdir(cwd, { withFileTypes: true });
  } catch {
    return empty;
  }

  const names = new Set(entries.map((entry) => entry.name));
  const topDirs = entries
    .filter((entry) => entry.isDirectory() && !IGNORED_DIRS.has(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
  const csprojFiles = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.csproj'));

  const [packageText, readme, pyproject, cargo, goMod, godot] = await Promise.all([
    safeRead(join(cwd, 'package.json')),
    safeRead(join(cwd, 'README.md')),
    safeRead(join(cwd, 'pyproject.toml')),
    safeRead(join(cwd, 'Cargo.toml')),
    safeRead(join(cwd, 'go.mod')),
    safeRead(join(cwd, 'project.godot'))
  ]);
  const packageJson = safeJson(packageText, {});
  const dependencies = {
    ...(packageJson?.dependencies ?? {}),
    ...(packageJson?.devDependencies ?? {})
  };
  const dependencyNames = Object.keys(dependencies).map((name) => name.toLowerCase());
  const combinedManifestText = [pyproject, cargo, goMod].filter(Boolean).join('\n').toLowerCase();

  const languages = [];
  if (packageText) languages.push('JavaScript');
  if (names.has('tsconfig.json') || dependencyNames.includes('typescript')) languages.push('TypeScript');
  if (pyproject) languages.push('Python');
  if (cargo) languages.push('Rust');
  if (goMod) languages.push('Go');
  if (csprojFiles.length > 0) languages.push('C#');
  if (godot) languages.push('GDScript');

  const frameworks = [];
  for (const framework of [...WEB_FRAMEWORKS, ...DATA_FRAMEWORKS]) {
    if (dependencyNames.some((name) => name === framework || name.endsWith(`/${framework}`)) ||
        combinedManifestText.includes(framework)) {
      frameworks.push(framework);
    }
  }
  const unity = names.has('Assets') && names.has('ProjectSettings');
  if (godot) frameworks.push('godot');
  if (unity) frameworks.push('unity');

  let domain = 'unknown';
  if (godot || unity) domain = 'game-dev';
  else if (frameworks.some((name) => DATA_FRAMEWORKS.includes(name))) domain = 'data';
  else if (frameworks.some((name) => WEB_FRAMEWORKS.includes(name))) domain = 'web';
  else if (cargo || goMod) domain = 'systems';

  let gitLog = '';
  try {
    ({ stdout: gitLog } = await execFileAsync('git', ['log', '--oneline', '-n', '200'], {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10_000
    }));
  } catch {
    // Empty/non-Git projects are normal during cold start.
  }

  return {
    languages: unique(languages),
    frameworks: unique(frameworks),
    domain,
    topDirs,
    recentThemes: commitThemes(gitLog),
    signals: {
      packageJson: Boolean(packageText),
      readmeExcerpt: readme?.slice(0, 2000) ?? null,
      pyproject: Boolean(pyproject),
      cargo: Boolean(cargo),
      goMod: Boolean(goMod),
      csproj: csprojFiles.map((entry) => entry.name),
      godot: Boolean(godot),
      unity,
      dependencies: dependencyNames.sort()
    }
  };
}
