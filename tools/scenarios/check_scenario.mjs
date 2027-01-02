// Diagnostics for authors. No validation runs on the player's command path.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {read} from '../database/read_base.mjs';
import {readMap} from '../../engine/resources/maps.js';
import {inspect} from '../maps/map.mjs';
import {reference} from '../../engine/core/entity/roster.js';
import {campaignPlan} from '../../engine/mod/order.js';

export async function checkScenario(id,get=read) {
  const issues=[], fail=(file,message)=>issues.push(file+'.json: '+message);
  const dir='scenarios/'+id+'/', meta=get(dir+'scenario.json');
  if(meta.labels) get(dir+meta.labels);
  const common=meta.shared?'scenarios/'+meta.shared+'/':dir;
  const map=meta.map?.id??meta.map, layout=await readMap(get,map);
  for(const issue of inspect(layout)) fail('map',issue);
  const {cities}=layout, houses=meta.factions.filter(f=>!f.placeholder);
  const city=reference(cities), house=reference(houses);
  if(meta.id!==id||!meta.version||!meta.name) fail('scenario','id / version / name');
  if(!Number.isInteger(meta.start?.year)||!Number.isInteger(meta.start?.month)||meta.start.month<0||meta.start.month>11) fail('scenario','start');
  if(meta.cityCount!==cities.length) fail('scenario','cityCount '+cities.length);
  const people=get('database/officers/index.json'), template=reference(people);
  for(const extra of meta.addOfficers??[]) {
    const like=people[template(extra.like)];
    if(extra.art!=null && !people[template(extra.art)]) fail('scenario','art '+extra.art);
    if(!like||people.some(o=>o.key===extra.key)) fail('scenario','addOfficers '+extra.key+' like '+extra.like);
    people.push({...like,...extra,id:people.length});
  }
  const officer=reference(people), roster=new Map(), active=new Set();
  for(const [i,row] of get(common+'officers.json').entries()) {
    const n=officer(row.key??row.id), who=people[n];
    if (!who || roster.has(n)) fail('officers',i+' duplicate/unknown '+n);
    roster.set(n,row);
    if(row.appear==='absent') continue;
    active.add(n);
    const year=row.year??meta.start.year;
    if(!Number.isInteger(year)||year>who?.death||year<(row.birth??who?.birth??-Infinity)||
       (row.appear==='initial' && year>meta.start.year)) fail('officers',i+' year '+year);
    if(!['initial','search_city','automatic_faction'].includes(row.appear)) fail('officers',i+' appear');
    if(row.appear!=='automatic_faction'&&!cities.some(c=>c.id===city(row.city))) fail('officers',i+' city '+row.city);
    if(row.appear!=='search_city'&&!houses.some(f=>f.id===house(row.faction))) fail('officers',i+' faction '+row.faction);
  }
  const owners=new Map(), stationed=new Map();
  for(const [i,c] of get(dir+'cities.json').entries()) {
    const n=city(c.key??c.id), f=house(c.faction);
    if(owners.has(n)||!cities.some(row=>row.id===n)) fail('cities',i+' duplicate/unknown '+n);
    if(f!==7&&!houses.some(row=>row.id===f)) fail('cities',n+' owner '+f);
    owners.set(n,f);
    if(c.officers.length>10) fail('cities',n+' capacity '+c.officers.length);
    for(const ref of c.officers) {
      const key=officer(ref), o=roster.get(key);
      if(stationed.has(key)) fail('cities',n+' duplicate officer '+ref);
      if(o?.appear!=='initial'||city(o.city)!==n||house(o.faction)!==f) fail('cities',n+' officer '+ref+' ownership');
      stationed.set(key,n);
    }
  }
  for(const c of cities) if(!owners.has(c.id)) fail('cities','missing '+c.key);
  for(const [n,o] of roster) if(o.appear==='initial'&&!stationed.has(n)) fail('officers','not stationed '+n);
  for(const f of houses) if(owners.get(stationed.get(officer(f.ruler)))!==f.id) fail('scenario',f.key+' ruler '+f.ruler);
  function checkLists(file,kind,table) {
    const search=kind==='search_table';
    for(const [key,list] of Object.entries(table??{})) {
      const target=search?city(key):house(key);
      if(search?!owners.has(target):!houses.some(f=>f.id===target)) fail(file,kind+' target '+key);
      for(const ref of list) {
        const n=officer(ref), o=roster.get(n);
        if(!active.has(n)||(search&&(o.appear!=='search_city'||city(o.city)!==target))||
           (kind==='join_table'&&(o.appear!=='automatic_faction'||house(o.faction)!==target)))
          fail(file,kind+'['+key+'] officer '+ref);
      }
    }
  }
  const events=get(common+'events.json'), strategy=get(common+'strategy.json');
  for(const kind of ['search_table','join_table','succession']) checkLists('events',kind,events[kind]);
  checkLists('strategy','search_preference',strategy.search_preference);
  if(!strategy.turn_orders?.length) fail('strategy','turn_orders empty');
  for(const order of strategy.turn_orders??[]) {
    const ids=new Set(order.map(house));
    if(order.length!==houses.length||houses.some(f=>!ids.has(f.id))) fail('strategy','turn_orders '+order);
  }
  const mods=get('mods/plugins.json').map(p=>get('mods/'+p+'/mod.json'));
  for(const key of campaignPlan(meta,mods,{}).missing) fail('scenario','dependencies '+key);
  for(const file of Object.values(meta.locales??{})) if(typeof file==='string') get(dir+file);
  return issues;
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const id=process.argv[2];
  for(const key of !id||id==='--all'?read('scenarios/index.json'):[id]) {
    try {
      const issues=await checkScenario(key);
      if(!issues.length) console.log(key,'OK');
      for(const issue of issues) console.error(key,issue);
      if(issues.length) process.exitCode=1;
    } catch(e) { console.error(key,e.message); process.exitCode=1; }
  }
}
