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

test('H04: draft preview and payment agree, loss is charged once per hop, no stock exceeds the cap',async()=>{
  const {g,city,id}=await setup(m=>{
    m.modify('city.conscriptCost',()=>10);
    m.modify('city.conscriptGain',()=>150);
    m.modify('city.transportLoss',(_,ctx)=>ctx.resource==='rice'?7:0);
    m.modify('city.statCap',(n,ctx)=>ctx.key==='pop'?400:n);
    m.modify('city.populationGain',()=>100);
  });
  Object.assign(city,{gold:100,rice:200,reserve:0,pop:365});
  assert.equal(G.conscriptMax(city),10);
  assert.equal(G.conscript(g,1,3).ok,true);
  assert.equal(city.gold,70); assert.equal(city.reserve,450);
  const before=g.cities[3].rice;
  G.transport(g,1,3,0,50,0);
  assert.equal(city.rice,150);assert.equal(g.cities[3].rice,before+43);
  assert.equal(G.develop(g,1,id,'pop',10).gain,35);
  assert.equal(G.statFull(city,'pop'),true);
});

test('H04: resource modifiers, riot chance and disaster damage',async()=>{
  const {g,city}=await setup(m=>{
    m.modify('city.goldGain',()=>17);
    m.modify('city.riceGain',()=>19);
    m.modify('city.riotChance',()=>100);
    m.modify('city.disasterChance',()=>100);
    m.modify('city.disasterDamage',()=>0);
  });
  const {gold,rice}=city;
  G.income(g,'gold'); G.income(g,'rice');
  assert.equal(city.gold,gold+17);assert.equal(city.rice,rice+19);
  g.year=190;city.gov=88;
  G.riots(g);
  assert.equal(city.riot,6);
  const pop=g.cities.map(c=>c.pop);
  assert.ok(G.disaster(g,'flood').length);
  assert.deepEqual(g.cities.map(c=>c.pop),pop);
});

test('H05: diplomacy, relationship queries, one expiration after both timers advance',async()=>{
  const log=[];
  const {g,id}=await setup(m=>{
    m.modify('command.successRate',()=>100);
    m.modify('alliance.duration',()=>1);
    m.modify('faction.relationship',(v,{target})=>target===4?8:v);
    m.modify('faction.bookCount',n=>n+2);
    for (const key of ['diplomacy.before','diplomacy.after','alliance.created','alliance.broken','alliance.expired'])
      m.on(key,ctx=>log.push([key,ctx.action,ctx.faction,ctx.target]));
  });
  const {ageTreaties}=await import('../../mods/vanilla/rulesets/vanilla/relations.js');
  assert.equal(G.books(g,1),5);
  assert.equal(G.relationship(g,1,4),8);
  assert.equal(g.factions[1].alliance[4],0);
  assert.ok(G.allianceOffer(g,1,id,2).quote!=null);
  assert.equal(G.payAlliance(g,1,2,'gold',5,id).ok,true);
  assert.equal(g.factions[1].alliance[2],1);
  assert.equal(g.factions[2].alliance[1],1);
  ageTreaties(g);
  ageTreaties(g);
  assert.equal(g.factions[1].alliance[2]+g.factions[2].alliance[1],0);
  assert.deepEqual(log.map(l=>l[0]),['diplomacy.before','diplomacy.after','diplomacy.before','alliance.created','diplomacy.after','alliance.expired']);
  G.payAlliance(g,1,2,'gold',5,id);
  G.breakAlliance(g,1,2);
  assert.equal(log.filter(([k])=>k==='alliance.broken').length,1);
});

test('H05: no reset when loading saved books, one monthly city pass, succession and fall',async()=>{
  const counts = {};
  await setup(m=>{
    for (const key of ['faction.created','faction.destroyed','faction.rulerChanged','city.turnStart','city.turnEnd'])
      m.on(key,()=>counts[key]=(counts[key]??0)+1);
    m.modify('faction.bookCount',()=>8);
  });
  const g=G.newGame(1,1,10);
  assert.equal(counts['faction.created'],7);
  Object.assign(g,{current:1,books:2,turnBooks:6,monthDone:true,turnIdx:G.data().rules.turn_orders[g.order].indexOf(1)});
  mods.start(g,true);
  assert.equal(G.bookAllowance(g,1),6);
  assert.equal(g.books,2);
  g.endTurn=true;
  await G.run(g,{event:async()=>{},aiTurn:async()=>{},playerTurn:async()=>{g.over={};}});
  assert.equal(g.books,8);
  assert.equal(counts['city.turnStart'],30);
  assert.equal(counts['city.turnEnd'],30);
  G.crown(g,1,g.cities[1].officers[0],g.factions[1].ruler);
  G.destroyFaction(g,1);
  assert.equal(counts['faction.rulerChanged'],1);
  assert.equal(counts['faction.destroyed'],1);
  assert.deepEqual(mods.errors,[]);
});

test('H05: a diplomacy rule can decline payment before gold or treaty changes',async()=>{
  const events=[];
  const {g,city,id}=await setup(m=>{
    m.rules.register('diplomacy.before',({action})=>action==='payAlliance'?false:undefined);
    m.on('diplomacy.after',({faction,target,success})=>events.push([faction,target,success]));
  });
  const gold=city.gold;
  assert.equal(G.payAlliance(g,1,2,'gold',5,id).ok,false);
  assert.equal(city.gold,gold);
  assert.equal(g.factions[1].alliance[2],0);
  assert.deepEqual(events,[[city.faction,2,false]]);
  assert.deepEqual(mods.errors,[]);
});
