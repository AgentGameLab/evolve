// The Claude Code adapter reads bounded local transcripts and Git subjects without network access.
import { execFile } from 'node:child_process';
import { open, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const MAX_FILES = 20;
const MAX_LINES = 200;
const MAX_TAIL_BYTES = 4 * 1024 * 1024;
const WHOLE_MESSAGE_ARTIFACTS = [
  /^\[Request interrupted by user\]$/iu,
  /^\[Image:[\s\S]*\]$/iu,
  /^\[(?:System|Tool)\]$/iu,
  /^Caveat:/iu
];

export function sanitizeText(raw) {
  if (typeof raw !== 'string') return '';

  let text = raw
    .replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder\s*>/giu, '')
    .replace(/<((?:local-command|command)-[A-Za-z0-9_-]+)\b[^>]*>[\s\S]*?<\/\1\s*>/giu, '')
    .replace(/^[ \t]*\[当前现实[^\r\n]*(?:\r?\n(?![ \t]*(?:\r?\n|$))[^\r\n]*)*/gmu, '')
    .replace(/^[ \t]*##[ \t]+近期对话历史[^\r\n]*[\s\S]*$/mu, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');

  if (WHOLE_MESSAGE_ARTIFACTS.some((pattern) => pattern.test(text))) return '';
  return text;
}

export function isHumanAuthored(msg) {
  if (msg?.role !== 'user') return false;
  const raw = typeof msg?.raw === 'string' ? msg.raw : msg?.text;
  const text = sanitizeText(raw);
  if (!text || text.length > 600) return false;
  if (/^\[[^\]]{0,80}\]$/u.test(text)) return false;
  if (/^[{<]/u.test(text) || /^\s*(?:ok|error)\s*[:=]/iu.test(text)) return false;
  return true;
}

async function listJsonlFiles(root) {
  const files = [];
  let projects;
  try {
    projects = await readdir(root, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const project of projects) {
    if (!project.isDirectory()) continue;
    let children = [];
    try {
      children = await readdir(join(root, project.name), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children) {
      if (!child.isFile() || !child.name.endsWith('.jsonl')) continue;
      const path = join(root, project.name, child.name);
      try {
        const info = await stat(path);
        files.push({ path, mtimeMs: info.mtimeMs, size: info.size });
      } catch {
        // A transcript can disappear while Claude rotates sessions.
      }
    }
  }
  return files.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, MAX_FILES);
}

async function readRecentLines(file) {
  const handle = await open(file.path, 'r');
  try {
    let position = file.size;
    let buffer = Buffer.alloc(0);
    while (position > 0 && buffer.length < MAX_TAIL_BYTES) {
      const length = Math.min(64 * 1024, position, MAX_TAIL_BYTES - buffer.length);
      position -= length;
      const chunk = Buffer.allocUnsafe(length);
      await handle.read(chunk, 0, length, position);
      buffer = Buffer.concat([chunk, buffer]);
      if ((buffer.toString('utf8').match(/\n/g) ?? []).length > MAX_LINES) break;
    }
    return buffer.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-MAX_LINES);
  } finally {
    await handle.close();
  }
}

function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((block) => block && (block.type === 'text' || typeof block.text === 'string'))
    .map((block) => block.text ?? '')
    .filter(Boolean)
    .join('\n');
}

function normalizeRecord(record) {
  const role = record?.message?.role ?? (record?.type === 'user' || record?.type === 'assistant' ? record.type : record?.role);
  if (role !== 'user' && role !== 'assistant') return null;
  const raw = contentText(record?.message?.content ?? record?.content ?? record?.text);
  const text = sanitizeText(raw);
  if (!text) return null;
  return { ts: record?.timestamp ?? record?.ts ?? null, role, text, raw };
}

export async function readTraces({ home }) {
  const sessions = [];
  const files = await listJsonlFiles(join(home, '.claude', 'projects'));
  for (const file of files) {
    let lines = [];
    try {
      lines = await readRecentLines(file);
    } catch {
      continue;
    }
    for (const line of lines) {
      try {
        const normalized = normalizeRecord(JSON.parse(line));
        if (normalized) sessions.push(normalized);
      } catch {
        // Malformed or partial JSONL lines are skipped independently.
      }
    }
  }

  const commits = [];
  try {
    const { stdout } = await execFileAsync('git', ['log', '--oneline', '-n', '200'], {
      cwd: process.cwd(), encoding: 'utf8', windowsHide: true, timeout: 10_000
    });
    for (const line of stdout.split(/\r?\n/).filter(Boolean)) {
      commits.push({ ts: null, subject: line.replace(/^[0-9a-f]+\s+/i, '') });
    }
  } catch {
    // No Git executable/repository is valid local input.
  }
  return { sessions, commits };
}
