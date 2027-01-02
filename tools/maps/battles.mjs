// The direction of an entrance comes from the attacker's deployment on that
// battlefield, not the ID of the city that happened to use it in vanilla.
import {toX,toZ} from '../../engine/renderer/strategy/map-layout.js';

function entrances(deploy) {
  return Object.entries(deploy??{}).map(([id,{attacker,defender}])=>{
    const avg=(points,axis)=>points.reduce((sum,p)=>sum+p[axis],0)/points.length;
    const dx=avg(attacker,0)-avg(defender,0), dy=avg(attacker,1)-avg(defender,1);
    return {id:Number(id),angle:Math.atan2(dy,dx)};
  });
}

function bestEntry(entries,angle) {
  let score=-2,id;
  for (const e of entries) {
    const alignment=Math.cos(angle-e.angle);
    if (alignment>score) { score=alignment; id=e.id; }
  }
  return {score,id};
}

export function assignBattles(layout,rows) {
  const {fields,battles,sites,roads,bindings}=layout;
  const byKey=new Map(sites.cities.map(c=>[c.key,c]));
  const options=battles.map((grid,id)=>{
    const counts=fields.terrain_names.map(()=>0);
    for (const tile of grid.flat()) counts[tile]++;
    return {id,counts,entries:entrances(fields.deploy[id])};
  });
  const report=[];
  for (const city of sites.cities) {
    const {key}=city, source=rows[city.id], config=bindings[key];
    const directions=roads[key].filter(k=>byKey.has(k)).map(from=>{
      const c=byKey.get(from);
      return [from,Math.atan2(toZ(c.lat)-toZ(city.lat),toX(c.lon)-toX(city.lon))];
    });
    const type=source.terrain??(city.tier==='pass'?'mountain':'plain');
    if (source.binding?.terrain==null && (source.terrain!=null || source.like==null)) {
      const index=fields.terrain_names.indexOf(type);
      if (index<0 || type==='castle') throw Error(key+' unknown terrain '+type);
      // A strong terrain match first, then favour the closest approach on each road.
      const shortlist=options.slice().sort((a,b)=>b.counts[index]-a.counts[index]).slice(0,5);
      const score=option=>directions.reduce((sum,[,angle])=>sum+bestEntry(option.entries,angle).score,0);
      config.terrain=shortlist.sort((a,b)=>score(b)-score(a))[0].id;
    }
    const formation=config.formation??config.terrain, entries=options[formation]?.entries;
    if (entries?.length) {
      const automatic=Object.fromEntries(directions.map(([from,angle])=>[from,bestEntry(entries,angle).id]));
      config.entries={...automatic,...config.entries};
    }
    report.push({key,terrain:config.terrain,formation,entries:config.entries,retreat:config.retreat??roads[key]});
  }
  return report;
}
