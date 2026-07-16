// Environment detection reports available local pieces without mutating or failing on absence.
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { inferProject } from './infer.mjs';
import { evolveDir, homeDir } from './util.mjs';

async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export async function detectEnvironment(cwd) {
  const harness = await isDirectory(join(homeDir(), '.claude')) ? 'claude-code' : null;
  let memoryStore = null;
  try {
    await import('mneme');
    memoryStore = 'mneme';
  } catch {
    // A missing optional-at-startup package is reported, not raised.
  }

  let project;
  try {
    project = await inferProject(cwd);
  } catch {
    project = { languages: [], frameworks: [], domain: 'unknown', topDirs: [], recentThemes: [], signals: {} };
  }

  return {
    harness,
    memoryStore,
    scheduler: await exists(join(evolveDir(), 'scheduler.json')) ? 'configured' : null,
    thinkingCore: null,
    project
  };
}
