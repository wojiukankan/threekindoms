// Turn a compact authoring source into ordinary map files. No game-side compiler.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {read} from '../database/read_base.mjs';
import {addComponent} from '../database/content.mjs';
import {inspect} from './map.mjs';
import {placeCities} from './placement.mjs';
import {connectRoads} from './roads.mjs';
import {assignBattles} from './battles.mjs';

const base=read('maps/vanilla-30/map.json');
const defaults=read(base.files.cities), seats=read(base.files.sites).cities;
const pick=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj[k]!=null).map(k=>[k,obj[k]]));

function label(locales,key,value) {
  if (typeof value==='string') value={'zh-Hans':value};
  for (const [lang,text] of Object.entries(value??{})) (locales[lang]??={})[key]=text;
}

// Preserve authored order: AI routing uses it to resolve ties.
function connections(rows) {
  const roads=Object.fromEntries(rows.map(c=>[c.key,[...new Set(c.roads)]]));
  for (const [key,list] of Object.entries(roads)) for (const to of list) {
    if (Object.hasOwn(roads,to) && !roads[to].includes(key)) roads[to].push(key);
  }
  return roads;
}

export function compileMap(spec) {
  const {id,version='1.0.0',cities:rows}=spec;
  const files=pick(base.files,['battles','fields']);
  for (const key of ['cities','sites','roads','bindings','locales']) files[key]='maps/'+id+'/'+key+'.json';
  const manifest={id,version,files,resources:{...base.resources,terrain:'assets/maps/sandtable/flat/terrain'},
    ...pick(spec,['boards','viewport','territory','cityScale','fitMountains'])};
  const cities=[],sites={cities:[]},bindings={},locales={};
  for (const [index,c] of rows.entries()) {
    const {key,lon,lat,tier='county',style=spec.style}=c;
    const like=c.like??seats.find(s=>s.tier===tier)?.id??0;
    const template=defaults[like];
    if (!template) throw Error(key+' unknown city template '+like);
    const identity={id:index,key};
    const shopKeys=['rice_rate','shop','field_shop','ai_shop'];
    cities.push({...identity,boardId:like,...pick(template,shopKeys),...pick(c,[...shopKeys,'calamity']),
      facilities:{...template.facilities,...c.facilities}});
    const site={...identity,lon,lat,tier,...pick(c,['scale','fort','bank'])};
    if (style && style!=='han') site.style=style;
    sites.cities.push(site);
    label(locales,'city.'+key,c.name);
    if (c.seat) { site.seat=key; label(locales,'seat.'+key,c.seat); }
    bindings[key]={terrain:like,...c.binding};
  }
  const roads=connections(rows), report={placement:placeCities(manifest,sites,spec)};
  const auto=spec.autoRoads??!rows.some(c=>c.roads!=null);
  report.roads=auto?connectRoads(sites.cities,roads,manifest.boards??[]):[];
  const layout={manifest,cities,sites,roads,bindings,locales,report,
    battles:read(files.battles),fields:read(files.fields)};
  report.battles=assignBattles(layout,rows);
  return layout;
}

export function writeMap(layout,project) {
  const {manifest}=layout, {id}=manifest;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw Error('map id: '+id);
  const dir=join(project,'maps',id);
  mkdirSync(dir,{recursive:true});
  const put=(key,body)=>writeFileSync(join(dir,key+'.json'),JSON.stringify(body,null,2)+'\n');
  for (const key of ['cities','sites','roads','bindings','locales']) put(key,layout[key]);
  put('map',manifest);
  addComponent(project,'maps',id);
  return dir;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [, ,source,project,reportPath]=process.argv;
  if (!source || !project) console.log('node tools/maps/compile.mjs source.json project-directory [report.json]');
  else {
    const layout=compileMap(JSON.parse(readFileSync(source,'utf8')));
    const errors=inspect(layout);
    if (reportPath) writeFileSync(reportPath,JSON.stringify({...layout.report,errors},null,2)+'\n');
    for (const {key,from,to,remaining} of layout.report.placement)
      console.log(key,from.join(','),'->',to.join(','),remaining.join(', '));
    if (errors.length) { console.error(errors.join('\n')); process.exitCode=1; }
    else console.log(writeMap(layout,project));
  }
}
