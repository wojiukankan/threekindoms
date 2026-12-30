// Topological order; the user's order and then manifest priority break ties.
export function plan(catalog, prefs) {
  const rank = p => prefs[p.id]?.order ?? p.priority ?? 100;
  const pending = new Set(catalog.filter(p => prefs[p.id]?.enabled ?? p.enabledByDefault)
    .sort((a,b) => rank(a) - rank(b)));
  const ready = new Map();
  while (pending.size) {
    const next = [...pending].find(p => (p.dependencies ?? []).every(id => ready.has(id)));
    if (!next) break;
    ready.set(next.id, next);
    pending.delete(next);
  }
  return { ordered: [...ready.values()], unresolved: [...pending] };
}
