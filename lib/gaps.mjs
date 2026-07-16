// Transparent gap heuristics identify only evidence present in local traces and never fabricate findings.
import { isHumanAuthored, sanitizeText } from '../adapters/claude-code/traces.mjs';

export const GAP_SIGNALS = [
  { id: 'corrected', label: 'User correction', weight: 1, describe: () => 'The user explicitly corrected the assistant.' },
  { id: 'self-retract', label: 'Assistant retraction', weight: 0.9, describe: () => 'The assistant explicitly retracted its answer.' },
  { id: 'repeated-lookup', label: 'Repeated lookup', weight: 0.8, describe: () => 'The same query-like phrase appeared at least three times.' },
  { id: 'long-way', label: 'Long way around', weight: 0.6, describe: () => 'Reserved until path-efficiency evidence can be measured honestly.' },
  { id: 'overtime', label: 'Overtime', weight: 0.5, describe: () => 'Reserved until reliable duration evidence is available.' },
  { id: 'reinvented', label: 'Reinvented', weight: 0.5, describe: () => 'Reserved until duplication can be compared with known solutions.' },
  { id: 'avoided', label: 'Avoided', weight: 0.4, describe: () => 'Reserved until avoidance can be distinguished from deliberate scope.' }
];

export const NOISE_PATTERNS = [
  /^\[[^\]]{0,80}\]$/u,
  /<\/?system-reminder\b/iu,
  /^\s*Caveat:/iu
];

const signalById = new Map(GAP_SIGNALS.map((signal) => [signal.id, signal]));
const CORRECTED = /不对|不是这个意思|你没理解|no,? that's not|not what I meant|wrong/i;
const SELF_RETRACT = /我错了|retract|correction:|actually,? I was wrong/i;
const BRACKETED_ARTIFACT = /^\[[^\]]{0,80}\]$/u;

function excerpt(text, limit = 240) {
  return text.replace(/\s+/g, ' ').trim().slice(0, limit);
}

function normalizeQuery(text) {
  return text
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isQueryLike(text) {
  const trimmed = text.trim();
  return /[?？]/u.test(trimmed) ||
    /^(?:how|what|why|when|where|who|can|could|should|would|please)\b/i.test(trimmed) ||
    /^(?:怎么|如何|为什么|什么|哪里|谁|能否|可以|请)/u.test(trimmed);
}

function messageText(item) {
  const raw = typeof item?.raw === 'string' ? item.raw : item?.text;
  return sanitizeText(raw);
}

function withoutQuotedBlocks(text) {
  return text
    .split('\n')
    .filter((line) => !/^[ \t]{0,3}>/u.test(line))
    .join('\n');
}

function withoutCodeFences(text) {
  let fence = null;
  return text
    .split('\n')
    .map((line) => {
      const match = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/u);
      if (match) {
        const marker = match[1][0];
        if (fence === null) fence = marker;
        else if (fence === marker) fence = null;
        return '';
      }
      return fence === null ? line : '';
    })
    .join('\n');
}

export async function findGaps(traces) {
  const findings = [];
  const sessions = Array.isArray(traces?.sessions) ? traces.sessions : [];

  for (const item of sessions) {
    const text = messageText(item);
    // 纠正必须是短人类发言，避免系统注入、粘贴内容和引用文本冒充真实纠正。
    if (isHumanAuthored(item) && text.length <= 200 && CORRECTED.test(withoutQuotedBlocks(text))) {
      const signal = signalById.get('corrected');
      findings.push({ signal, evidence: { ts: item.ts ?? null, excerpt: excerpt(text, 120) }, weight: signal.weight });
    }
    // 自我撤回应来自简短助手正文；代码围栏里的示例和长输出都不是可靠证据。
    if (item?.role === 'assistant' && text.length <= 400 && SELF_RETRACT.test(withoutCodeFences(text))) {
      const signal = signalById.get('self-retract');
      findings.push({ signal, evidence: { ts: item.ts ?? null, excerpt: excerpt(text) }, weight: signal.weight });
    }
  }

  // Exact normalized user phrases repeated three times indicate repeated lookup without semantic guessing.
  const repeated = new Map();
  for (const item of sessions) {
    const text = messageText(item);
    // 重复查询只统计足够长的人类问题，短语和方括号工件缺乏可诚实归因的查询语义。
    if (!isHumanAuthored(item) || BRACKETED_ARTIFACT.test(text) || !isQueryLike(text)) continue;
    const normalized = normalizeQuery(text);
    if (normalized.length < 8) continue;
    const group = repeated.get(normalized) ?? [];
    group.push({ ...item, text });
    repeated.set(normalized, group);
  }
  for (const group of repeated.values()) {
    if (group.length < 3) continue;
    const signal = signalById.get('repeated-lookup');
    const item = group[group.length - 1];
    findings.push({ signal, evidence: { ts: item.ts ?? null, excerpt: excerpt(item.text) }, weight: signal.weight });
  }

  // long-way/overtime/reinvented/avoided intentionally emit nothing until trustworthy evidence exists.
  // 最终硬防线拒绝已知噪声残留；证据不可信时宁可不产出 gap。
  return findings
    .filter((finding) => !NOISE_PATTERNS.some((pattern) => pattern.test(finding?.evidence?.excerpt ?? '')))
    .sort((a, b) => b.weight - a.weight);
}
