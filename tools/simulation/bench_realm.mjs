// Node only. Synthetic ring roads exercise city counts, ID widths and AI logic,
// not rendering or the cost of loading art. Run each shape with the same seeds.
import { scaleFixture } from './scale_fixture.mjs';
import * as G from '../../engine/core/game/game.js';
import { aiTurn } from '../../engine/core/turn/ai.js';
import { mods } from '../../engine/mod/runtime.js';
import assert from 'node:assert/strict';

const shapes=[[10,3,50],[30,7,237],[50,12,350],[83,26,519],[120,40,1000]];
for (const [cities,houses,people] of shapes) {
  const data=await scaleFixture(cities,houses,people);
  G.setData(data,{scenario:'bench-'+cities,version:'1',map:'ring',ruleset:'vanilla'});
  const samples=[];
  let bytes=0, turns=0, heap=0;
  for (let round=0;round<9;round++) {
    const g=G.newGame(-1,1,0xe001);
    const seen=new Set();
    let n=0;
    const io={
      event:async()=>{}, afterWar:async()=>G.checkFactions(g,io),
      aiTurn:async f=>{
        seen.add(f);
        await aiTurn(g,f,io);
        if(++n>=houses*24) g.over={type:'bench'};
      },
    };
    const begin=performance.now();
    await G.run(g,io);
    const ms=performance.now()-begin;
    assert.equal(seen.size,houses);
    assert.equal(g.over.type,'bench');
    assert.equal(mods.errors.length,0);
    if (round>=4) samples.push(ms*1000/n);
    turns=n;
    bytes=Buffer.byteLength(JSON.stringify(g));
    heap=Math.max(heap,process.memoryUsage().heapUsed);
  }
  console.log({cities,houses,people,turns,usPerTurn:+samples.sort((a,b)=>a-b)[2].toFixed(2),
    recordBytes:bytes,processHeapMiB:+(heap/1024/1024).toFixed(1)});
}
