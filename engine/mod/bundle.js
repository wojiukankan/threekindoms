// The bundle is a distribution unit. Runtime identifiers stay component-local.
export const folders = { scenarios:'scenario', maps:'map', gameplay:'mod', packs:'pack', rulesets:'ruleset', mods:'mod' };

export function validId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id) && !Object.hasOwn(Object.prototype,id);
}

export function components(meta) {
  if (!validId(meta?.id) || !meta.version) throw Error('bundle.json');
  const entries = [], seen = new Set();
  for (const [folder,kind] of Object.entries(folders)) {
    const ids = meta[folder] ?? [];
    if (!Array.isArray(ids) || !ids.every(validId)) throw Error('bundle.json · '+folder);
    for (const id of ids) {
      const key = kind+'.'+id;
      if (seen.has(key)) continue; // gameplay takes precedence over the B-series alias.
      seen.add(key);
      const file = kind==='ruleset' ? 'mod' : kind;
      entries.push({kind,id,root:folder+'/'+id+'/'+file+'.json'});
    }
  }
  if (!entries.length) throw Error('bundle.json · '+Object.keys(folders).join(' / '));
  return entries;
}

// Capability gaps are diagnostics. Unannotated plugins retain their old behavior.
export function missingCapabilities(plugin,ruleset) {
  const needs=plugin.requires?.capabilities;
  if (!Array.isArray(needs)) return [];
  return needs.filter(name=>!ruleset?.capabilities?.includes(name));
}
