import { DEFAULT_SCENARIO, readScenario } from './scenario.js';
import { withBaseMap, mergePack, readPack } from './pack.js';

// Metadata travels beside the opening. The legacy JSON and save layout stay intact.
export async function assemble(read,{scenario=DEFAULT_SCENARIO,pack,regions,legacy=false}={}) {
  const {data,map,start,manifest}=await readScenario(read,scenario);
  const base=withBaseMap(data,map);
  if (!legacy) base.start=start;
  const content={data:base,source:{scenario,pack:null,...(scenario===DEFAULT_SCENARIO?{}:manifest)},errors:[]};
  return pack ? overlayPack(content,pack,read,regions) : content;
}

export async function overlayPack(base,id,read,regions) {
  if (base.data.geography?.includes?.includes(id)) return structuredClone(base);
  const {pack,errors}=await readPack(id,read);
  if (errors.length) return {...base,errors};
  const result=mergePack(base.data,pack,{regions});
  if (result.errors.length) return {...base,errors:result.errors};
  for (const [lang,dict] of Object.entries(base.data.strings??{})) {
    result.data.strings[lang]={...dict,...result.data.strings[lang]};
  }
  return {data:result.data,source:{...base.source,pack:id},errors:[]};
}
