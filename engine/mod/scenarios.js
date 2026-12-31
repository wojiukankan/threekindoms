// Overlay only the opening rows. Static maps, localized names and pack indices
// stay shared. The save contains the resulting campaign, never the callbacks.
export function openingFor(base,spec) {
  if (!spec) return base;
  const result={...base,start:{...base.start,...spec.start}};
  if (spec.houseOrder) result.rules={...base.rules,houseOrder:spec.houseOrder};
  for (const type of ['cities','officers','factions']) {
    const changes=new Map((spec[type] ?? []).map(row=>[row.id,row]));
    result[type]=base[type].map(row=>({...row,...changes.get(row.id)}));
  }
  // The opening roster decides which officers are in service. Rebuild it only
  // when a scenario moves officers, so a date-only overlay preserves pack data.
  if (!spec.cities?.some(city=>city.officers)) return result;
  for (const o of result.officers) if (o.appear === 'initial') o.appear = 'later';
  for (const city of result.cities) for (const id of city.officers) {
    const o=result.officers[id];
    if (o) { o.city=city.id; o.appear='initial'; }
  }
  return result;
}
