import {registerRuleset, rulesetId, selectRuleset, vanilla} from '../core/ruleset.js';

// Read manifests only. Imported archives have already been resolved by type and
// version. The engine always supplies its synchronous vanilla implementation.
export async function discoverRulesets(catalog,installed,read,report) {
  const ids=catalog.index('rulesets/index.json').filter(id=>id!==vanilla.id);
  const rows=await Promise.all(ids.map(async id=>{
    const path=catalog.resolve('rulesets/'+id+'/mod.json');
    try {
      const meta=await read(path);
      if (meta.labels) {
        const labels=await read(path.slice(0,path.lastIndexOf('/')+1)+meta.labels);
        meta.name=Object.fromEntries(Object.entries(labels).map(([lang,table])=>[lang,table[meta.name]??meta.id]));
      }
      const base=new URL('../../'+path,import.meta.url);
      return {...meta,kind:'ruleset',load:()=>import(new URL(meta.entry || 'main.js',base).href)};
    } catch (error) { report(error,id); }
  }));
  const found=new Map([[vanilla.id,vanilla]]);
  for (const row of [...rows,...installed])
    if (row?.kind==='ruleset' && row.id!==vanilla.id) found.set(row.id,row);
  return found;
}

export async function activateRuleset(ref,available) {
  const id=rulesetId(ref), meta=available.get(id);
  if (!meta) return false;
  if (id!==vanilla.id) {
    const module=await meta.load();
    if (!module.rules) return false;
    registerRuleset(meta,module.rules,module.state);
  }
  return selectRuleset(id);
}
