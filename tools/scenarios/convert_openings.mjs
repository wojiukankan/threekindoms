// Offline conversion. Keep only identifiers, dates and relationships used by the adaptation.
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const sourceDir=fileURLToPath(new URL('sources/ctxpilot/',import.meta.url));
export const read=file=>JSON.parse(readFileSync(file));
export function selectOpening(row) {
  const {year,month,officerPositions,cityOwnership}=row.startState;
  return {id:row.id,start:{year,month:month-1},aging:!row.noLifespan,
    houses:row.factionSetups.map(f=>[f.id,f.rulerId,f.capitalCityId]),
    ownership:cityOwnership,
    officers:officerPositions.map(o=>[o.officerId,o.factionId,o.cityId])};
}

export function convertOpening(row,{officers,cities,overrides}) {
  const missing={officers:new Set(),cities:new Set()};
  function lookup(table,kind,id) {
    if (!table[id]) missing[kind].add(id);
    return table[id]?.key??null;
  }
  const person=id=>lookup(officers,'officers',id);
  const place=id=>overrides?.[row.id]?.[id]??lookup(cities,'cities',id);
  const houses=row.houses.map(([id,ruler,capital])=>({id,ruler:person(ruler),capital:place(capital)}));
  // Retain collisions for an explicit local decision, rather than last-write wins.
  const claims={};
  for (const [id,owner] of Object.entries(row.ownership)) {
    const city=place(Number(id));
    if (city) (claims[city]??=new Set()).add(owner);
  }
  const positions=row.officers.map(([id,house,city])=>({person:person(id),house,city:place(city)}));
  return {id:row.id,start:row.start,aging:row.aging,houses,positions,
    claims:Object.fromEntries(Object.entries(claims).map(([city,ids])=>[city,[...ids]])),
    missing:Object.fromEntries(Object.entries(missing).map(([k,set])=>[k,[...set].sort((a,b)=>a-b)]))};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [data,table]=process.argv.slice(2);
  if(!data) console.log('node tools/scenarios/convert_openings.mjs scenarios.json [mapping.json]');
  else {
    const {openings}=read(join(sourceDir,'source.json'));
    const rows=read(data).filter(r=>openings[r.id]).map(selectOpening);
    console.log(JSON.stringify(table?rows.map(r=>convertOpening(r,read(table))):rows,null,2));
  }
}
