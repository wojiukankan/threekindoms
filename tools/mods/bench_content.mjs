// Run from the repository root. --browser needs the same Playwright setup as tests/shared/game.mjs.
import {createHash} from 'node:crypto';
import {readOpening} from '../database/read_base.mjs';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {Field} from '../../engine/core/battle/field.js';
import {discover} from '../../engine/mod/loader.js';
import {readFileSync} from 'node:fs';
import * as G from '../../engine/core/game/game.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const plugins=await discover(undefined,url=>JSON.parse(readFileSync(url)));
console.log('plugins',plugins.map(p=>p.id).join(','));
for(const id of ['vanilla-189','sample-10','sample-32']) {
  const {data}=await readOpening(id);
  G.setData(data);
  const g=G.newGame(0,1,42);
  console.log(id,data.cities.length,data.officers.length,hash(data),hash(g),Buffer.byteLength(JSON.stringify(g)));
}
function stats(key,values) {
  const v=values.sort((a,b)=>a-b);
  console.log(key,'median',v[Math.floor(v.length/2)].toFixed(2),'ms',v.map(n=>Math.round(n)).join(','));
}
const samples=[];
for(let i=0;i<120;i++) {
  const start=performance.now();
  await readOpening('vanilla-189');
  if(i>=19) samples.push(performance.now()-start);
}
stats('assemble',samples);

// Same map and roster, with a fresh seed per battle. Keep game setup and
// hashing outside the timer. Compare results as well as elapsed time.
G.setData((await readOpening('vanilla-189')).data);
const battles=[], outcomes=[];
for(let i=0;i<121;i++) {
  const g=G.newGame(4,1,42+i);
  const from=g.factions[g.player].city;
  const to=G.roads(from).find(n=>g.cities[n].faction!==g.player && g.cities[n].officers.length);
  const ids=g.cities[from].officers.slice(0,2);
  for(const id of [...ids,...g.cities[to].officers]) g.officers[id].soldiers=500;
  const w=setupWar(g,{from,to,ids,commander:ids[0],gold:10,rice:500});
  const start=performance.now();
  const f=new Field(g,w,null);
  while (!f.over) {
    for (const _action of f.aiActions(f.turn)) { /* advance all actions */ }
    f.endTurn();
  }
  if(i>=20) battles.push(performance.now()-start);
  outcomes.push(f.result());
}
console.log('battle results',hash(outcomes));
stats('field battle',battles);
if(process.argv.includes('--browser')) {
  const {startGame}=await import('../../tests/shared/game.mjs');
  const game=await startGame(),times=[],requests=[],heaps=[];
  try {
    for(let i=0;i<8;i++) {
      const p=await game.open('&flat&fixedseed',{setup:ctx=>ctx.addInitScript(()=>performance.setResourceTimingBufferSize(4000))});
      const {ms,count,heap}=await p.evaluate(()=>({ms:performance.now(),count:performance.getEntriesByType('resource')
        .filter(r=>/\/(mods|maps|scenarios)\//.test(r.name)&&r.name.endsWith('.json')&&!r.name.includes('/assets/')).length,
        heap:performance.memory?.usedJSHeapSize}));
      if(i) { times.push(ms); requests.push(count); heaps.push(heap); }
      await p.context().close();
    }
    stats('browser-ready',times);
    console.log('content JSON requests',requests.join(','),'heap bytes',heaps.join(','));
  } finally { await game.close(); }
}
