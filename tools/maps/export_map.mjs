// Export geography only. Pack-specific officers and holdings belong to a scenario.
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {read as json,root,readContent} from '../database/read_base.mjs';
import {DEFAULT_MAP} from '../../engine/resources/maps.js';
import {addComponent} from '../database/content.mjs';

const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));

export async function exportMap({scenario='vanilla-189',pack,id,out}) {
  const regions=json('assets/maps/sandtable/regions/index.json');
  const {data:d,errors}=await readContent({scenario,pack,regions});
  if (errors.length) throw Error(errors.join('\n'));
  const base=d.geography??json('maps/'+DEFAULT_MAP+'/map.json');
  const templates=base.files.bindings ? json(base.files.bindings) : {};
  const files=pick(base.files,['battles','fields']);
  const project=out??join(root,'mods',id);
  const dir=join(project,'maps',id);
  mkdirSync(dir,{recursive:true});
  function put(key,value) {
    const file=key+'.json';
    const body=Array.isArray(value)?'[\n  '+value.map(v=>JSON.stringify(v)).join(',\n  ')+'\n]':JSON.stringify(value,null,2);
    writeFileSync(join(dir,file),body+'\n');
    if (key!=='map') files[key]='maps/'+id+'/'+file;
  }
  const cities=[],sites=[],roads={},bindings={};
  for(const c of d.cities) {
    const row=pick(c,['id','key','boardId','style','mod','facilities','rice_rate','shop','field_shop','ai_shop']);
    row.calamity=d.rules.drought_cities.includes(c.id)?'drought':'flood';
    cities.push(row);
    sites.push(pick(c,['id','key','lon','lat','tier','seat','hist','fort','bank','scale']));
    roads[c.key]=c.roads.map(n=>d.cities[n].key);
    bindings[c.key]=templates[c.key]??{terrain:c.like??c.id};
  }
  put('cities',cities); put('sites',{cities:sites}); put('roads',roads); put('bindings',bindings);
  const locales={};
  for(const [lang,dict] of Object.entries(d.strings??{}))
    locales[lang]=Object.fromEntries(Object.entries(dict).filter(([k])=>/^(city|seat)\./.test(k)));
  put('locales',locales);
  put('map',{id,version:'1.0.0',files,resources:base.resources,...pick(base,['viewport','territory','cityScale']),boards:d.pack?.boards??base.boards??[],
    includes:[...new Set([...(base.includes??[]),...(pack?[pack]:[])])]});
  if (!out) addComponent(project,'maps',id);
  return d;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [id,scenario,pack,out]=process.argv.slice(2);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id??'')) console.log('node tools/maps/export_map.mjs <id> [scenario] [pack] [out]');
  else {
    const data=await exportMap({id,scenario,pack,out});
    console.log(id,data.cities.length,'cities');
  }
}
