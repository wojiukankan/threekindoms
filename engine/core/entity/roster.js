// Translate references against this opening, never against the previous campaign.
export function reference(rows) {
  const ids=new Map(rows.map(row=>[row.key,row.id]));
  return value=>typeof value==='string' ? ids.get(value)??(/^\d+$/.test(value)?Number(value):value) : value;
}

export function prepareRoster({scenario,people,places,holdings,roster,events,strategy}) {
  const city=reference(places), house=reference(scenario.factions), original=reference(people);
  const templates=new Map(people.map(o=>[o.id,o]));
  for(const extra of scenario.addOfficers??[]) {
    const base=templates.get(original(extra.like));
    const row={...base,...extra,id:people.length,art:original(extra.art??extra.like)};
    people.push(row);
  }
  const person=reference(people);
  for(const o of roster) {
    o.id=person(o.key??o.id);
    o.city=city(o.city);
    o.faction=house(o.faction);
  }
  const active=new Set(roster.filter(o=>o.appear && o.appear!=='absent').map(o=>o.id));
  const members=list=>list.map(person).filter(id=>active.has(id));
  for(const c of holdings) {
    c.id=city(c.key??c.id);
    c.faction=house(c.faction);
    c.officers=members(c.officers);
  }
  for(const f of scenario.factions) f.ruler=person(f.ruler);
  const queues=(table,resolve)=>Object.fromEntries(Object.entries(table??{}).map(([key,ids])=>[resolve(key),members(ids)]));
  for(const key of ['search_table','join_table','succession'])
    events[key]=queues(events[key],key==='search_table'?city:house);
  if(strategy.search_preference) strategy.search_preference=queues(strategy.search_preference,house);
  strategy.turn_orders=strategy.turn_orders.map(order=>order.map(house));
}
