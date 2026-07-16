// Shared, failure-tolerant filesystem helpers keep missing local data from becoming fatal.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export async function safeRead(file, encoding = 'utf8') {
  try {
    return await readFile(file, encoding);
  } catch {
    return null;
  }
}

export function safeJson(text, fallback = null) {
  if (typeof text !== 'string') return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function homeDir() {
  return homedir();
}

export function evolveDir(home = homeDir()) {
  return join(home, '.evolve');
}
