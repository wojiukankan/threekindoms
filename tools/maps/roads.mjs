import {boardsFor} from './terrain.mjs';
import {toX,toZ} from '../../engine/renderer/strategy/map-layout.js';
import {waterIndex} from '../../engine/renderer/strategy/water-index.js';

// A straight-line estimate for route selection. The renderer chooses the
// actual curve and draws sea segments on the same ordinary road.
function crossings(boards) {
  const parts=Object.values(boardsFor(boards));
  const fresh=waterIndex(parts.flatMap(b=>b.meta.water??[]));
  return (a,b,length)=>{
    const steps=Math.ceil(length/0.05);
    for (let i=1;i<steps;i++) {
      const x=a.x+(b.x-a.x)*i/steps,z=a.z+(b.z-a.z)*i/steps;
      const board=parts.find(p=>p.inside(x,z));
      if (!board || (board.heightAt(x,z)<board.sea+0.01 && !fresh(x,z))) return true;
    }
    return false;
  };
}

export function connectRoads(sites,roads,boards=[]) {
  if (sites.length<2) return [];
  const points=sites.map(({key,lon,lat})=>({key,x:toX(lon),z:toZ(lat)}));
  const parent=new Map(points.map(p=>[p.key,p.key]));
  function root(key) {
    while (parent.get(key)!==key) key=parent.get(key);
    return key;
  }
  // Existing links count for connectivity and stay first in the AI's order.
  for (const {key} of points) for (const to of roads[key])
    if (parent.has(to)) parent.set(root(key),root(to));

  const overWater=crossings(boards), edges=[], added=[];
  for (const [i,a] of points.entries()) for (const b of points.slice(i+1)) {
    if (a.key===b.key || roads[a.key].includes(b.key)) continue;
    const length=Math.hypot(a.x-b.x,a.z-b.z);
    if (Number.isFinite(length)) edges.push({a,b,length,overSea:overWater(a,b,length)});
  }
  edges.sort((u,v)=>u.overSea-v.overSea || u.length-v.length);
  for (const {a,b,overSea} of edges) {
    const from=a.key,to=b.key;
    if (root(from)===root(to)) {
      // Gabriel graph: keep local loops on land, skip shortcuts whose
      // diameter circle already contains another town (including the rim).
      if (overSea || points.some(p=>p!==a && p!==b &&
        (p.x-a.x)*(p.x-b.x)+(p.z-a.z)*(p.z-b.z)<=1e-10)) continue;
    } else parent.set(root(from),root(to));
    roads[from].push(to);
    roads[to].push(from);
    added.push({from,to,overSea});
  }
  return added;
}
