import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
async function setup(register) {
  mods.dispose();
  const g = G.newGame(1,1,13), city = g.cities[1], id = city.officers[0];
  await mods.install({id:'fixture',version:'1'},{register});
  mods.start(g,false);
  return {g,city,id,o:g.officers[id]};
}

test('H02: command lifecycle, disabled actions, discounts and effects',async () => {
  const log=[];
  const {g,city,id}=await setup(m=>{
    for (const key of ['before','after','failed']) m.on('command.'+key,ctx=>log.push([key,ctx.action,ctx.executor,ctx.governor]));
    m.rules.register('command.available',ctx => ctx.action==='prevent' ? false : undefined);
    m.modify('command.cost',n=>n/2);
    m.modify('command.effect',()=>12);
    m.modify('command.bookCost',(n,ctx)=>ctx.action==='develop'?2:0);
  });
  const gold = city.gold, land=city.land;
  assert.equal(G.develop(g,1,id,'land',20).ok,true);
  assert.equal(city.gold,gold-10);
  assert.equal(city.land,land+12);
  assert.equal(G.commandBookCost(g,city,'develop'),2);
  assert.equal(G.commandBookCost(g,city,'school'),0);
  const before=structuredClone(g);
  assert.equal(G.prevent(g,1,id,20).ok,false);
  assert.deepEqual(g,before);
  assert.deepEqual(log,[['before','develop',id,id],['after','develop',id,id],['failed','prevent',id,id],['after','prevent',id,id]]);
});
