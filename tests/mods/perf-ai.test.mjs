import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import { mods } from '../../engine/mod/runtime.js';
import * as G from '../../engine/core/game/game.js';
import { housekeeping, equipPick, informant } from '../../engine/core/turn/ai.js';

G.setData((await readOpening()).data);
afterEach(()=>mods.dispose());

async function fixture(stable) {
  const calls=[];
  await mods.install({id:'sample'}, {register(m){
    m.modify('officer.stat',(n,{officerId,key})=>{ calls.push([key,officerId]); return n; },{stable});
  }});
  const g=G.newGame(4,1,1), c=g.cities[1];
  for (const city of g.cities) Object.assign(city,{officers:[],faction:G.NONE});
  Object.assign(c,{faction:4,officers:[0,1,2,3],gold:1000});
  Object.assign(g.factions[4],{city:1,ruler:0});
  for (const id of c.officers)
    Object.assign(g.officers[id],{loyalty:60,war:80,int:80,virtue:80,weapon:0,hp:100});
  mods.start(g,false);
  const take=key=>calls.splice(0).filter(x=>x[0]===key).map(x=>x[1]);
  return {g,c,take};
}

for (const stable of [true,undefined]) test('AI scores preserve later ties and callback order, stable='+stable,async()=>{
  const {g,c,take}=await fixture(stable);
  assert.equal(informant(g,4),3);
  assert.deepEqual(take('int'),stable?[1,2,3]:[1,1,2,2,3,3]);
  assert.equal(equipPick(g,c).id,3);
  assert.deepEqual(take('war'),stable?[1,0,2,3]:[1,0,2,1,3,2]);
  housekeeping(g,4,()=>99,()=>true);
  assert.equal(c.officers[0],3);
  assert.deepEqual(take('virtue'),stable?[0,1,2,3]:[1,0,2,1,3,2]);
  g.officers[2].virtue++;
  housekeeping(g,4,()=>99,()=>true);
  assert.equal(c.officers[0],2);
});

test('one dynamic modifier keeps the legacy repeated reads until unloaded',async()=>{
  const {g,c,take}=await fixture(true);
  let count=0;
  await mods.install({id:'dynamic'},{register(m){
    m.modify('officer.stat',n=>++count%2===0?n+1:n);
  }});
  assert.equal(equipPick(g,c).id,0);
  assert.deepEqual(take('war'),[1,0,2,0,3,0]);
  mods.plugins.delete('dynamic'); mods.reindex();
  assert.equal(equipPick(g,c).id,3);
  assert.deepEqual(take('war'),[1,0,2,3]);
});
