// Authoring only. Work in the same units as the town models, including seam heights.
import {boardsFor} from './terrain.mjs';
import {MIN_CITY_GAP} from '../../engine/core/entity/pack.js';
import {TIER_KIND,cityScale,fromX,fromZ,mapView,territoryMask,toX,toZ} from '../../engine/renderer/strategy/map-layout.js';
import {waterIndex} from '../../engine/renderer/strategy/water-index.js';

const circle=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)]);
const round=n=>Math.round(n*1e6)/1e6;

function terrain(boards,fitMountains) {
  const list=Object.values(boards), rivers=list.flatMap(b=>b.meta.water??[]);
  const waterByRadius=new Map();
  const at=(x,z)=>list.find(b=>b.inside(x,z));
  // In fitting mode these decorative meshes yield to the town, not vice versa.
  const hills=fitMountains ? [] : list.flatMap(({meta})=>['range-a','range-b','massif','ridge'].flatMap(kind=>{
    const pieces=meta.pieces?.[kind]??[];
    return Array.from({length:pieces.length/6},(_,i)=>[pieces[i*6],pieces[i*6+2],meta.size[kind]*0.4]);
  }));
  return (x,z,r)=>{
    const board=at(x,z);
    if (!board) return 'outside board';
    const wet=(x,z)=>{
      const b=at(x,z);
      return !b || b.heightAt(x,z)<b.sea+0.02;
    };
    if (wet(x,z)) return 'water';
    for (const [a,b] of circle) for (const d of [r*0.5,r]) if (wet(x+a*d,z+b*d)) return 'wet footprint';
    if (!waterByRadius.has(r)) waterByRadius.set(r,waterIndex(rivers,{margin:r}));
    if (waterByRadius.get(r)(x,z)) return 'river or lake';
    if (hills.some(([px,pz,size])=>Math.hypot(px-x,pz-z)<r+size)) return 'mountain';
    return null;
  };
}

// Preserve viable seats before moving any conflicting ones. Priority breaks ties
// only between competing seats, never changes the numbered roster.
export function placeCities(manifest,sites,{cities,maxShift=1.2,placement='auto'}) {
  const boards=boardsFor(manifest.boards??[]), ground=terrain(boards,manifest.fitMountains);
  const data={geography:manifest}, view=mapView(data), inLand=territoryMask(data);
  const rows=sites.cities.map(site=>{
    const scale=cityScale(data,site);
    return {site,scale,r:scale*boards.base.meta.size[TIER_KIND[site.tier]]/2,
      locked:!!cities[site.id].locked,from:[site.lon,site.lat]};
  });
  function problems(row,lon,lat,others) {
    const issues=[], x=toX(lon),z=toZ(lat);
    if (view && (x<view.x0 || x>view.x1 || z<view.z0 || z>view.z1)) issues.push('outside viewport');
    if (inLand && !inLand(x,z)) issues.push('outside territory');
    const wet=ground(x,z,row.r);
    if (wet) issues.push(wet);
    for (const other of others) {
      if (other===row) continue;
      const gap=Math.max(row.r+other.r,MIN_CITY_GAP*(row.scale+other.scale)/2);
      if (Math.hypot(toX(other.site.lon)-x,toZ(other.site.lat)-z)<gap)
        issues.push('overlap '+other.site.key);
    }
    return issues;
  }
  const placed=[],pending=[];
  for (const row of rows.slice().sort((a,b)=>Number(b.locked)-Number(a.locked))) {
    row.issues=problems(row,...row.from,placed);
    if (row.issues.length && !row.locked && placement!=='check') pending.push(row);
    else placed.push(row);
  }
  for (const row of pending) {
    const [lon,lat]=row.from;
    // Sample outward in rings. Keep the original if no suitable point was found.
    search: for (let i=1;i<=Math.ceil(maxShift/0.05);i++) {
      const d=Math.min(maxShift,i*0.05), count=Math.ceil(2*Math.PI*d/0.05);
      for (let k=0;k<count;k++) {
        const a=k*2*Math.PI/count;
        const u=round(fromX(toX(lon)+Math.cos(a)*d)),v=round(fromZ(toZ(lat)+Math.sin(a)*d));
        if (Math.hypot((u-lon)*0.9,v-lat)>maxShift || problems(row,u,v,placed).length) continue;
        row.site.lon=u; row.site.lat=v;
        break search;
      }
    }
    placed.push(row);
  }
  const report=[];
  for (const row of rows) {
    const {site:{key,lon,lat},from,issues}=row;
    const remaining=problems(row,lon,lat,rows);
    if (issues.length || remaining.length) report.push({key,from,to:[lon,lat],issues,remaining});
  }
  return report;
}
