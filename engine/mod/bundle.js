// The bundle is a distribution unit. Runtime identifiers stay component-local.
export const folders = { scenarios:'scenario', maps:'map', mods:'mod', packs:'pack' };

export function validId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id) && !Object.hasOwn(Object.prototype,id);
}

export function components(meta) {
  if (!validId(meta?.id) || !meta.version) throw Error('bundle.json');
  const entries = [];
  for (const [folder,kind] of Object.entries(folders)) {
    const ids = meta[folder] ?? [];
    if (!Array.isArray(ids) || !ids.every(validId)) throw Error('bundle.json · '+folder);
    for (const id of new Set(ids)) entries.push({kind,id,root:folder+'/'+id+'/'+kind+'.json'});
  }
  if (!entries.length) throw Error('bundle.json · '+Object.keys(folders).join(' / '));
  return entries;
}
