// The local diet records project-derived learning topics and how often each one proves useful.
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { evolveDir } from './util.mjs';
import { safeJson, safeRead } from './util.mjs';

const DIET_FILE = 'diet.json';

function dietPath() {
  return join(evolveDir(), DIET_FILE);
}

export async function loadDiet() {
  const parsed = safeJson(await safeRead(dietPath()), null);
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.entries)) return null;
  return parsed;
}

export async function saveDiet(diet) {
  if (!diet || diet.version !== 1 || !Array.isArray(diet.entries)) {
    throw new TypeError('invalid diet');
  }
  const directory = evolveDir();
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `.diet-${process.pid}-${Date.now()}.tmp`);
  await writeFile(temporary, `${JSON.stringify(diet, null, 2)}\n`, 'utf8');
  await rename(temporary, dietPath());
  return dietPath();
}

function disciplineFor(topic, domain) {
  const normalized = topic.toLowerCase();
  if (['react', 'vue', 'next', 'svelte', 'angular', 'nuxt'].includes(normalized)) return 'human-computer interaction';
  if (['airflow', 'pandas', 'torch', 'tensorflow', 'numpy', 'polars'].includes(normalized)) return 'data science';
  if (['rust', 'go', 'c#'].includes(normalized) || domain === 'systems') return 'software systems';
  if (['godot', 'unity'].includes(normalized) || domain === 'game-dev') return 'game studies and simulation';
  return domain === 'web' ? 'web engineering' : 'software engineering';
}

export function seedDiet(project) {
  const addedAt = new Date().toISOString();
  const markers = [
    ...(project?.frameworks ?? []),
    ...(project?.languages ?? []),
    ...(project?.recentThemes ?? [])
  ];
  const seen = new Set();
  const entries = [];
  for (const marker of markers) {
    const topic = String(marker).trim();
    const key = topic.toLowerCase();
    if (!topic || seen.has(key)) continue;
    seen.add(key);
    entries.push({
      topic,
      discipline: disciplineFor(topic, project?.domain ?? 'unknown'),
      why: `Observed in this project's ${project?.frameworks?.includes(marker) ? 'frameworks' : project?.languages?.includes(marker) ? 'languages' : 'recent commit themes'}.`,
      addedAt,
      source: 'project-inference',
      fireCount: 0
    });
  }

  return {
    version: 1,
    seededFrom: project?.domain === 'unknown'
      ? { domain: 'unknown', comment: 'Minimal cold start: real traces will correct this diet from day two.' }
      : { domain: project?.domain ?? 'unknown', frameworks: project?.frameworks ?? [], languages: project?.languages ?? [] },
    entries
  };
}
