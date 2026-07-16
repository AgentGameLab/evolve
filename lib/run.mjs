// The daily loop finds evidenced gaps or untouched topics, stopping at an explicit non-fabricating learn seam.
import { readTraces } from '../adapters/claude-code/traces.mjs';
import { loadDiet } from './diet.mjs';
import { findGaps } from './gaps.mjs';
import { homeDir } from './util.mjs';

const TOPIC_STOPWORDS = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'from', 'have', 'what', 'when', 'where', 'please']);

function frequentUntouchedTopics(traces, diet) {
  const counts = new Map();
  const texts = [
    ...traces.sessions.map((item) => item.text),
    ...traces.commits.map((item) => item.subject)
  ];
  for (const text of texts) {
    const words = String(text).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) ?? [];
    for (const word of words) {
      if (word.length < 4 || TOPIC_STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  const known = new Set((diet?.entries ?? []).map((entry) => String(entry?.topic ?? '').toLowerCase()).filter(Boolean));
  return [...counts.entries()]
    .filter(([topic, count]) => count >= 3 && !known.has(topic))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([topic, count]) => ({ topic, count }));
}

export async function run({ dryRun = false } = {}) {
  const traces = await readTraces({ home: homeDir() });
  const gaps = await findGaps(traces);
  const diet = await loadDiet();

  let candidates;
  if (gaps.length > 0) {
    console.log(`Path: evidenced gaps (${gaps.length}).`);
    candidates = gaps.map((gap) => ({
      topic: gap.signal.id,
      evidence: gap.evidence.excerpt,
      weight: gap.weight
    }));
  } else {
    candidates = frequentUntouchedTopics(traces, diet);
    console.log(`Path: used but never examined (${candidates.length} candidate topics).`);
  }

  if (candidates.length === 0) {
    console.log('Nothing honest to learn today: no evidenced gaps or frequent untouched topics were found.');
    return { path: gaps.length ? 'gaps' : 'used-but-unexamined', candidates: [], dryRun };
  }

  console.log(`${dryRun ? 'Would examine' : 'Candidates to examine'}:`);
  for (const candidate of candidates) {
    console.log(`  - ${candidate.topic}${candidate.evidence ? `: ${candidate.evidence}` : ` (${candidate.count} touches)`}`);
  }
  // TODO(learning seam): call an explicitly configured local thinking core to produce a validated
  // surface/essence/discipline/boundary/strength mapping, then sediment the resulting heuristic.
  console.log('TODO learn seam: no LLM is configured, so no mapping or mneme entry was fabricated or written.');
  return { path: gaps.length ? 'gaps' : 'used-but-unexamined', candidates, dryRun };
}
