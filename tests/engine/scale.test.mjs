import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import {ownerLayout} from '../../engine/core/entity/identity.js';
import {scaleFixture} from '../../tools/simulation/scale_fixture.mjs';

const store=new Map();
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:key=>store.get(key)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
}});
test('territory encoding grows only for maps that need more bits',()=>{
  assert.deepEqual([7,9,16,17,31,41].map(n=>ownerLayout(n).slots),[8,16,16,32,32,64]);
});
for (const n of [26,30,40]) test(n+' houses retain IDs across quick and manual saves',async()=>{
  const d=await scaleFixture(83,n,519);
  G.setData(d);
  const g=G.newGame(25,1,19);
  assert.equal(new Set([15,16,25].map(G.factionColor)).size,3);
  assert.equal(g.factions.length,n+1);
  g.factions[15].alliance[25]=g.factions[25].alliance[15]=11;
  assert.ok(G.save(g,1));
  G.saveQuick(g);
  for(const restored of [G.load(1),G.loadQuick()]) {
    assert.equal(restored.factions[25].alliance[15],11);
    assert.equal(restored.officers[518].id,518);
    assert.equal(G.officerCity(restored,518).id,518%83);
    assert.equal(restored.cities[15].faction,16);
  }
});
