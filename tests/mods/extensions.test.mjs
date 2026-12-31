import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Field } from '../../engine/core/battle/field.js';
import { canMarch, setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
async function game(register) {
  mods.dispose();
  await mods.install({id:'test'},{register});
  const g = G.newGame(1,1,42);
  mods.start(g,false);
  return g;
}

test('H06 war days, cost and restore',async()=>{
  const days=[];
  const g=await game(m=>{
    m.on('war.dayStart',ctx=>days.push(ctx.day));
    m.on('war.dayEnd',ctx=>days.push(-ctx.day));
    m.modify('war.strategyCost',()=>3);
    m.modify('war.foodCost',()=>9);
    m.rules.register('war.beforeStart',ctx=>ctx.source!=='ai');
  });
  const [a,b]=g.cities.filter(c=>c.officers.length);
  const args={from:a.id,to:b.id,ids:[a.officers[0]],commander:a.officers[0],gold:5,rice:200};
  assert.equal(canMarch(g,args,'ai'),false);
  const w=setupWar(g,args), f=new Field(g,w,'att');
  assert.equal(f.strategyCost(f.alive[0],0),3);
  const restored=Field.restore(g,w,f.snapshot());
  restored.endTurn(); restored.endTurn();
  assert.deepEqual(days,[1,-1,2]);
  assert.equal(w.att.rice,191);
  assert.deepEqual(mods.errors,[]);
});

test('H07 AI weights, turn lifecycle and original policy coexist',async()=>{
  const {aiTurn}=await import('../../engine/core/turn/ai.js');
  const trace=[];
  const g=await game(m=>{
    m.on('ai.turnStart',ctx=>trace.push(ctx.faction));
    m.modify('ai.commandScore',(v,{action})=>{trace.push(action);return 0;});
    m.on('ai.turnEnd',ctx=>trace.push(-ctx.faction));
  });
  await aiTurn(g,2,{event:async()=>{}});
  assert.deepEqual(trace,[2,'attack','other','domestic',-2]);
  assert.deepEqual(mods.errors,[]);
});

test('H08 UI slots reuse provider order and current game',async()=>{
  const g=await game(m=>{
    m.ui.city.fields(({cityId})=>cityId);
    m.ui.slot('city.fields',()=>42,{priority:-2});
    m.ui.map.markers(()=>({cityId:0,label:'X'}));
  });
  assert.deepEqual(mods.provide('city.fields',g,{city:g.cities[1]}),[42,1]);
  assert.equal(mods.provide('map.markers',g)[0].label,'X');
});

test('H09 namespaced definitions, conditional effects and unload',async()=>{
  let traits;
  const g=await game(m=>{
    traits=m.traits;
    m.traits.register({id:'farm',when:ctx=>ctx.executor===3,
      modifiers:{'city.developmentGain':n=>n+2},
      on:{'city.developed':({state})=>state.set('earned',true)}});
  });
  await mods.install({id:'other'},{register:m=>m.traits.register({id:'farm'})});
  assert.equal(traits.list().length,2);
  assert.equal(traits.get('farm').key,'test/farm');
  assert.equal(traits.get('other/farm').owner,'other');
  assert.equal(mods.modify('city.developmentGain',g,5,{executor:3}),7);
  assert.equal(mods.modify('city.developmentGain',g,5,{executor:4}),5);
  mods.emit('city.developed',g,{executor:3});
  assert.equal(g.mods.test.data.earned,true);
  mods.dispose();
  assert.equal(traits.get('farm'),undefined);
});

test('H10 scenario opening is isolated and reloads without its provider',async()=>{
  const store=new Map();
  Object.defineProperty(globalThis,'localStorage',{value:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
  }});
  const base=await game(m=>m.scenarios.register({id:'late',name:'Late',
    start:{year:200,month:2},cities:[{id:1,gold:788}],officers:[{id:8,war:87}]}));
  const next=G.newGame(1,1,42,'test/late');
  assert.deepEqual(G.newGame(1,1,42),Object.fromEntries(Object.entries(base).filter(([k])=>k!=='mods')));
  assert.equal(next.scenario,'test/late');
  assert.equal(next.year,200);
  assert.equal(next.cities[1].gold,788);
  assert.equal(next.officers[8].war,87);
  assert.deepEqual(next.officers.map(o=>o.status),base.officers.map(o=>o.status));
  mods.start(next,false);
  assert.ok(G.save(next,1));
  mods.dispose();
  assert.equal(G.load(1).year,200);
  assert.equal(G.load(1).scenario,'test/late');
  assert.equal(G.newGame(1,1,42).year,189);
});

test('H11 debug traces ordered values only when requested',async()=>{
  mods.debug=true;
  const g=await game(m=>{
    m.modify('test.n',n=>n+1);
    m.modify('test.n',n=>n*2,{priority:-1});
  });
  assert.equal(mods.modify('test.n',g,3),7);
  const rows=mods.entries('modify:test.n');
  assert.deepEqual(rows.map(({stats:s})=>[s.count,s.before,s.after]),[[1,3,6],[1,6,7]]);
  mods.debug=false;
  mods.reindex();
  assert.equal(mods.entries('modify:test.n')[0].stats,undefined);
});
