import test from 'node:test';
import assert from 'node:assert/strict';
import {readBase} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
G.setData(await readBase());

test('victory follows this map and precedes rotation on the last order',async()=>{
  for(const size of [10,30,32]) {
    const g=G.newGame(1,1,6);
    g.cities=Array.from({length:size},(_,id)=>({id,faction:id<30?1:G.NONE,gov:90,officers:[]}));
    assert.equal(G.unified(g),size<=30);
    for(const c of g.cities) c.faction=1;
    g.turnIdx=6; g.current=1; g.books=0;
    await G.run(g,{event:async()=>{}});
    assert.equal(g.over.type,'unify');
    assert.equal(g.month,0);
  }
});
test('no vacant factions in roster or unassigned officers in service',()=>{
  const g=G.newGame(1,1,6);
  g.factions.push({id:7,ruler:0},{id:8,ruler:null});
  assert.equal(G.playableFactions(g).length,7);
  assert.equal(G.activeCities(g).length,30);
  assert.equal(G.servingOfficers(g).length,g.cities.flatMap(c=>c.officers).length);
});
