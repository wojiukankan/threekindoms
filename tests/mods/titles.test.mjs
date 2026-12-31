import test from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
const context = (game,key='court') => mods.context(mods.plugins.get(key),game);
const card = (g,id) => mods.provide('officer.fields',g,{officer:g.officers[id]});
async function setup(t) {
  t.after(()=>{ mods.dispose(); assert.deepEqual(mods.errors,[]); });
  const changes = [], traitChanges = [];
  await mods.install({id:'court',version:'1'},{register(m){
    m.titles.register({id:'captain',name:'Captain',unique:true,maxLevel:3,
      traits:['army/guard',{id:'army/rider',level:2}],bonus:{war:2},
      modifiers:{'duel.damage':(n,{title})=>n+title.level}});
    m.titles.register({id:'commander',name:'Commander',traits:['army/guard'],
      display:({title})=>({label:'Command',value:title.level})});
    m.on('officer.titleChanged',e=>changes.push([e.officerId,e.key,e.action,e.before,e.level]));
    m.on('officer.traitChanged',e=>traitChanges.push([e.key,e.source,e.action,e.level]));
  }});
  await mods.install({id:'army',version:'2'},{register(m){
    m.traits.register({id:'guard',personal:true,maxLevel:3,
      when:ctx=>ctx.key==='int',modifiers:{'officer.stat':(n,{trait})=>n+trait.level}});
    m.traits.register({id:'rider',personal:true});
  }});
  const g = G.newGame(4,1,42);
  mods.start(g,false);
  return {g,changes,traitChanges,...context(g)};
}

test('unique and ordinary titles coexist, level up once and apply only to their holder',async t=>{
  const {g,titles,changes} = await setup(t);
  const external = context(g,'army').titles, officer = g.officers[0];
  assert.equal(titles.grant(0,'missing'),false);
  assert.equal(external.grant(officer,'court/captain'),true);
  assert.equal(titles.grant(1,'captain'),false);
  assert.equal(titles.grant(0,'captain'),false);
  assert.equal(titles.levelUp(0,'captain',5),true);
  assert.equal(titles.levelUp(0,'captain'),false);
  assert.equal(titles.grant(0,'commander'),true);
  assert.equal(titles.grant(1,'commander'),true);
  assert.deepEqual(titles.listOf(0).map(row=>[row.key,row.level]),[['court/captain',3],['court/commander',1]]);
  assert.equal(G.officerStat(g,0,'war'),officer.war+6);
  assert.equal(G.officerStat(g,1,'war'),g.officers[1].war);
  assert.equal(mods.modify('duel.damage',g,10,{attacker:officer}),13);
  assert.equal(mods.modify('duel.damage',g,10,{attacker:g.officers[1]}),10);
  assert.deepEqual(card(g,0).map(row=>row.label),['Captain','Command']);
  assert.deepEqual(card(g,1),[{label:'Command',value:1}]);
  assert.equal(titles.revoke(0,'captain'),true);
  assert.equal(titles.revoke(0,'captain'),false);
  assert.equal(titles.grant(1,'captain'),true);
  assert.equal(G.officerStat(g,0,'war'),officer.war);
  assert.deepEqual(changes.filter(row=>row[1]==='court/captain'),[
    [0,'court/captain','grant',0,1],[0,'court/captain','upgrade',1,3],
    [0,'court/captain','revoke',3,0],[1,'court/captain','grant',0,1],
  ]);
});

test('title traits follow the title through saves and revocation preserves other sources',async t=>{
  const {g,titles,traits:api,traitChanges} = await setup(t);
  api.add(0,'army/guard');
  titles.grant(0,'captain',3);
  titles.grant(0,'commander',2);
  assert.equal(api.getLevel(0,'army/rider'),2);
  assert.equal(api.listOf(0).find(t=>t.key==='army/guard').sources.length,3);
  const loaded = JSON.parse(JSON.stringify(g));
  assert.deepEqual(loaded.mods,g.mods);
  mods.start(loaded,true);
  const live = context(loaded);
  assert.equal(live.titles.has(0,'captain'),true);
  assert.equal(live.titles.grant(1,'captain'),false);
  assert.equal(G.officerStat(loaded,0,'int'),loaded.officers[0].int+3);
  live.titles.revoke(0,'captain');
  assert.equal(live.traits.getLevel(0,'army/guard'),2);
  assert.equal(live.traits.getLevel(0,'army/rider'),0);
  assert.deepEqual(traitChanges.at(-1),['army/rider','title:court/captain','remove',0]);
  live.titles.revoke(0,'commander');
  assert.equal(live.traits.getLevel(0,'army/guard'),1);
  assert.deepEqual(card(loaded,0),[]);
  assert.equal(api.getLevel(0,'army/guard'),3);
  mods.plugins.delete('court');
  mods.reindex();
  assert.equal(api.has(0,'army/rider'),false);
  assert.equal(G.officerStat(g,0,'int'),g.officers[0].int);
});

test('conditions support stat notifications, explicit checks and a nested notification without repeated awards',async t=>{
  const {g,changes} = await setup(t);
  let calls = 0;
  const stats = {get:(id,key)=>id===0 && key==='duel.wins' ? 20 : 0};
  const notify = () => mods.emit('officer.statChanged',g,{officer:g.officers[0],key:'duel.wins',stats});
  await mods.install({id:'ranks',version:'1'},{register(m){
    m.titles.register({id:'duelist',display:false,condition:({stats,officerId})=>{
      calls++;
      return stats.get(officerId,'duel.wins') >= 20;
    }});
    m.on('officer.titleChanged',({key})=>{ if (key==='ranks/duelist') notify(); });
    m.titles.register({id:'record',events:['test.check'],actor:ctx=>ctx.winner,
      condition:({officer})=>officer.level});
  }});
  mods.start(g,true);
  const {titles} = context(g,'ranks');
  notify();
  assert.equal(calls,1);
  notify();
  assert.equal(titles.has(0,'duelist'),true);
  assert.deepEqual(card(g,0),[]);
  assert.equal(changes.length,1);
  assert.equal(titles.has(0,'record'),false);
  g.officers[0].level = 3;
  mods.emit('test.check',g,{winner:0});
  assert.equal(titles.getLevel(0,'record'),3);
  g.officers[0].level = 4;
  assert.equal(context(g).titles.check(0,'ranks/record'),true);
  assert.equal(titles.getLevel(0,'record'),4);
  assert.equal(titles.check(0,'record'),false);
});
