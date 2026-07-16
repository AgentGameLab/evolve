// Initialization creates only Evolve's local diet and honestly reports external setup steps.
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectEnvironment } from './detect.mjs';
import { saveDiet, seedDiet } from './diet.mjs';
import { evolveDir } from './util.mjs';

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function schedulerCommand() {
  const executable = process.execPath;
  const cli = fileURLToPath(new URL('../bin/evolve.mjs', import.meta.url));
  if (process.platform === 'win32') {
    const action = `"${executable}" "${cli}" run`.replaceAll("'", "''");
    return `$evolveAction = '${action}'; schtasks.exe /Create /SC DAILY /TN Evolve /TR $evolveAction /ST 09:00`;
  }
  return `(crontab -l 2>/dev/null; echo '0 9 * * * "${executable}" "${cli}" run') | crontab -`;
}

export async function init({ keepExisting = false, dryRun = false } = {}) {
  const environment = await detectEnvironment(process.cwd());
  console.log('Detected:');
  console.log(`  Claude Code: ${environment.harness ?? 'missing'}`);
  console.log(`  mneme: ${environment.memoryStore ?? 'missing'}`);
  console.log(`  scheduler: ${environment.scheduler ?? 'not configured'}`);
  console.log(`  project domain: ${environment.project.domain}`);

  const path = join(evolveDir(), 'diet.json');
  const present = await exists(path);
  if (present && keepExisting) {
    console.log(`Kept existing diet: ${path}`);
  } else {
    const diet = seedDiet(environment.project);
    if (dryRun) {
      console.log(`Would ${present ? 'replace' : 'create'} ${path} with ${diet.entries.length} project-derived entries.`);
    } else {
      await saveDiet(diet);
      console.log(`${present ? 'Replaced' : 'Created'} ${path} with ${diet.entries.length} project-derived entries.`);
    }
  }

  if (!environment.memoryStore) console.log('Install the memory store: npm install');
  else if (dryRun) console.log('Would initialize mneme using its local initMemory().');
  else {
    const { initMemory } = await import('mneme');
    await initMemory();
    console.log('Initialized mneme local memory storage.');
  }
  if (!environment.harness) console.log('Claude Code transcripts are unavailable; install/configure Claude Code if you want session-derived gaps.');
  if (!environment.scheduler) console.log(`To schedule the daily loop, review and run:\n  ${schedulerCommand()}`);
  console.log('The learning/discipline mapping step remains a TODO until a local thinking core is explicitly configured; no result is fabricated.');
  return environment;
}
