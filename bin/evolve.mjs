#!/usr/bin/env node
// The Evolve CLI dispatches local setup, daily analysis, status, and diagnostics without network access.
import { parseArgs } from 'node:util';

function usage() {
  console.log(`Usage: evolve <command> [options]

Commands:
  init [--keep-existing] [--dry-run]  Detect and initialize the local diet
  run [--dry-run]                     Run the daily trace analysis loop
  status                              Show diet size and fire-rate summary
  doctor                              Diagnose local prerequisites`);
}

async function status() {
  const { loadDiet } = await import('../lib/diet.mjs');
  const diet = await loadDiet();
  if (!diet) {
    console.log('Diet: not initialized');
    console.log('Fire rate: 0 total fires across 0 entries');
    return;
  }
  const fires = diet.entries.reduce((sum, entry) => sum + (Number(entry.fireCount) || 0), 0);
  const active = diet.entries.filter((entry) => (Number(entry.fireCount) || 0) > 0).length;
  console.log(`Diet: ${diet.entries.length} entries (version ${diet.version})`);
  console.log(`Fire rate: ${fires} total fires; ${active}/${diet.entries.length} entries have fired`);
}

async function doctor() {
  const { detectEnvironment } = await import('../lib/detect.mjs');
  const environment = await detectEnvironment(process.cwd());
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  console.log(`Node >=20: ${nodeMajor >= 20 ? 'ok' : `missing (found ${process.versions.node})`}`);
  console.log(`Claude Code: ${environment.harness ?? 'missing (daily runs will have no session transcripts)'}`);
  console.log(`mneme: ${environment.memoryStore ?? 'missing (sedimentation unavailable until npm install)'}`);
  console.log(`Scheduler: ${environment.scheduler ?? 'not configured'}`);
  console.log('Thinking core: not configured (learn step is intentionally a TODO)');
  console.log(`Project inference: ${environment.project.domain}; languages=${environment.project.languages.join(', ') || 'none'}; frameworks=${environment.project.frameworks.join(', ') || 'none'}`);
}

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    'keep-existing': { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false }
  },
  strict: false,
  allowPositionals: true
});

const [command] = positionals;
if (values.help || !command) {
  usage();
} else if (command === 'init') {
  const { init } = await import('../lib/init.mjs');
  await init({ keepExisting: values['keep-existing'], dryRun: values['dry-run'] });
} else if (command === 'run') {
  const { run } = await import('../lib/run.mjs');
  await run({ dryRun: values['dry-run'] });
} else if (command === 'status') {
  await status();
} else if (command === 'doctor') {
  await doctor();
} else {
  usage();
}
