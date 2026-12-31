// Synthetic rule-layer data. No art, historical assertions or baked terrain.
import { readBase } from '../database/read_base.mjs';
import { NONE } from '../../engine/core/entity/identity.js';

export async function scaleFixture(count,houses,people) {
  const d=await readBase(), ids=Array.from({length:houses},(_,i)=>i<NONE?i:i+1);
  d.factions=ids.map((id,i)=>({id,key:'house_'+id,ruler:i,like:i%7}));
  if (houses>NONE) d.factions.splice(NONE,0,{id:NONE,placeholder:true,ruler:null});
  d.cities=Array.from({length:count},(_,id)=>({
    ...structuredClone(d.cities[id%30]),id,key:'city_'+id,faction:ids[id%houses],
    officers:[],roads:[(id+1)%count,(id+count-1)%count],
  }));
  d.officers=Array.from({length:people},(_,id)=>{
    const city=id%count;
    d.cities[city].officers.push(id);
    return {...d.officers[id%d.officers.length],id,key:'officer_'+id,city,appear:'initial',
      death:300,year:189,loyalty:id<houses?100:80};
  });
  d.join_table={}; d.search_table={}; d.succession={};
  d.rules.search_preference={};
  d.rules.turn_orders=[ids];
  return d;
}
