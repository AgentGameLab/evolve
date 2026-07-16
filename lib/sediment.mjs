// Sedimentation turns learned principles into trigger-keyed mneme entries that can fire in context.
export function toSituatedHeuristic({ trigger, principle, apply = '', source = '' }) {
  if (typeof trigger !== 'string' || !trigger.trim()) throw new TypeError('trigger must be non-empty');
  if (typeof principle !== 'string' || !principle.trim()) throw new TypeError('principle must be non-empty');
  return `**触发器**：${trigger.trim()} / **原则**：${principle.trim()} / **应用**：${String(apply).trim()} / **来源**：${String(source).trim()}`;
}

export async function sediment(entry, { dryRun = false } = {}) {
  const content = toSituatedHeuristic(entry);
  const payload = {
    content,
    summary: `${entry.trigger.trim()}：${entry.principle.trim()}`.slice(0, 240),
    category: 'skill',
    memory_level: 'meta_knowledge',
    importance: Number.isFinite(entry.importance) ? entry.importance : 0.7,
    tags: Array.isArray(entry.tags) ? entry.tags : ['evolve', 'situated-heuristic']
  };

  // 惰性事实不会在需要时自动浮现；只有按触发器组织的条目才能被上下文召回。
  if (dryRun) return payload;
  const { initMemory, storeMemory } = await import('mneme');
  await initMemory();
  return storeMemory(payload);
}
