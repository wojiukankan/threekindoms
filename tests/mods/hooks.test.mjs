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

test('H03: temporary stats never replace stored values, growth modifiers apply before notifications',async () => {
  const events=[];
  const {g,id,o,city}=await setup(m=>{
    m.modify('officer.stat',(v,ctx)=>ctx.key==='int'?99:v);
    m.modify('officer.maxHp',()=>92);
    m.modify('officer.levelUpGain',()=>3);
    m.modify('officer.loyaltyGain',v=>v*2);
    for (const key of ['levelUp','loyaltyChange','appointed','moved','beforeDeath','death'])
      m.on('officer.'+key,ctx=>events.push([key,ctx.officerId]));
  });
  Object.assign(o,{int:21,war:50,level:1,exp:G.data().rules.level_exp[0],loyalty:50,maxHp:72});
  assert.deepEqual(G.devCostRange(g,id),[18,26]);
  assert.equal(G.maxHp(o),92);
  assert.equal(o.int,21);
  assert.equal(o.maxHp,72);
  G.addExp(g,id,0);
  assert.equal(o.war,53);
  G.changeLoyalty(g,id,-3);
  assert.equal(o.loyalty,44);
  const other=city.officers[1];
  G.appoint(g,1,other);
  G.moveOfficers(g,1,3,[id]);
  G.kill(g,id);
  assert.deepEqual(events,[['levelUp',id],['loyaltyChange',id],['appointed',other],['moved',id],['beforeDeath',id],['death',id]]);
});
