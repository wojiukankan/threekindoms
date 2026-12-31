// Run from the repository root. --browser needs the same Playwright setup as tests/shared/game.mjs.
import {createHash} from 'node:crypto';
import {readOpening} from '../database/read_base.mjs';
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
