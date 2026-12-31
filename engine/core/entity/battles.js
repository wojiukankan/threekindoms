// Compile template references once. Battle saves keep the same city-local indices.
export function bindBattles(data,bindings) {
  if (!bindings) return;
  const {maps,deploy,villages,cities}=data;
  const ids=new Map(cities.map(c=>[c.key,c.id]));
  data.maps=[]; data.deploy={}; data.villages={};
  for (const c of cities) {
    const spec=bindings[c.key], terrain=spec.terrain, formation=spec.formation??terrain;
    data.maps[c.id]=maps[terrain];
    c.like=spec.art??terrain;
    const shops=villages[spec.villages??terrain];
    if (shops) data.villages[c.id]=shops;
    const choices=deploy[formation], first=Object.values(choices)[0];
    const local=data.deploy[c.id]={};
    for (const n of c.roads) {
      const from=cities[n];
      local[n]=choices[spec.entries?.[from.key]??from.boardId??n]??first;
    }
    if (!c.roads.length) local.default=first;
    if (spec.retreat) c.retreat=spec.retreat.map(key=>ids.get(key));
  }
}

export function battleSite(data,{city,from}) {
  const choices=data.deploy[city];
  return {map:data.maps[city],dep:choices[from]??Object.values(choices)[0],villages:data.villages[city]??[]};
}

export function exits(data,id) {
  const c=data.cities[id];
  return c.retreat??c.roads;
}
