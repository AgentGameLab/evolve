// Essence mappings carry evidence strength and boundaries so analogies remain falsifiable and useful.
export const STRENGTH = {
  DIRECT: 'direct',
  ANALOGY: 'analogy',
  HEURISTIC: 'heuristic'
};

export function validateMapping(mapping) {
  if (!mapping || typeof mapping !== 'object') throw new TypeError('mapping must be an object');
  for (const field of ['surface', 'essence', 'discipline']) {
    if (typeof mapping[field] !== 'string' || !mapping[field].trim()) {
      throw new TypeError(`${field} must be a non-empty string`);
    }
  }
  // 无边界条件的映射没有 pre-mortem 价值；无强度标签会把“名称相似”误当作证据。
  if (typeof mapping.boundary !== 'string' || !mapping.boundary.trim()) {
    throw new TypeError('boundary must be a non-empty string');
  }
  if (!Object.values(STRENGTH).includes(mapping.strength)) {
    throw new TypeError(`strength must be one of: ${Object.values(STRENGTH).join(', ')}`);
  }
  return mapping;
}

export function formatMapping(mapping) {
  const valid = validateMapping(mapping);
  return `${valid.surface} → ${valid.essence} (${valid.discipline}, ${valid.strength}; boundary: ${valid.boundary})`;
}
