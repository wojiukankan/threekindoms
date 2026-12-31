import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import {readBase} from '../../tools/database/read_base.mjs';
import {registerRuleset,selectRuleset,ruleProblem,restoreRules} from '../../engine/core/ruleset.js';
import {unavailableRecords} from '../../engine/core/save/source.js';
import {suspend,peekSuspend,takeSuspend} from '../../engine/core/save/suspend.js';

test('ruleset data follows numbered, quick, automatic and battle snapshots without touching mod data',async t=>{
  const store=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key),
  }});
  t.after(()=>{selectRuleset('vanilla');delete globalThis.localStorage;});
  const data=await readBase();
  G.setData(data);
  const base=G.newGame(4,1,42);
  assert.equal(base.ruleState,undefined);
  const source={scenario:'demo',version:1,map:'vanilla-30',ruleset:'short'};
  G.setData(data,source);
  const select=(version,state)=>{
    registerRuleset({id:'short',version}, {}, state);
    selectRuleset('short');
  };
  select('1.1',{version:1,create:()=>({points:6})});
  const game=G.newGame(4,1,42);
  game.mods={optional:{data:{reward:99}}};
  assert.ok(G.save(game,1) && G.saveQuick(game) && G.saveAuto(game));
  assert.ok(suspend(game,{},{snapshot:()=>({units:[]})},{side:'att',after:{kind:'att'}}));
  const original=[...store];
  const [orphan]=unavailableRecords([],[],{length:store.size,key:i=>original[i][0]},new Map());
  assert.equal(orphan.missing.ruleset,'short');
  const records=()=>[G.load(1),G.loadQuick(),G.loadAuto(),peekSuspend().g];
  selectRuleset('vanilla');
  for(const g of records()) assert.equal(ruleProblem(g).id,'short');
  assert.equal(restoreRules(base),null);
  select('1.2',{version:2});
  assert.equal(ruleProblem(G.load(1)).reason,'ruleSchema');
  select('1.2',{version:2,migrate:data=>{data.points=7;throw Error('failed');}});
  assert.equal(takeSuspend(undefined,g=>!restoreRules(g)),null);
  assert.equal(peekSuspend().g.ruleState.data.points,6);
  let calls=0;
  select('1.2',{version:2,migrate:({points},from,to)=>{calls++;return {score:points+to-from};}});
  for(const g of records()) {
    assert.equal(restoreRules(g),null);
    assert.equal(restoreRules(g),null);
    assert.deepEqual(g.ruleState,{id:'short',version:'1.2',schema:2,data:{score:7}});
    assert.deepEqual(g.mods,game.mods);
  }
  assert.equal(calls,4);
  assert.deepEqual([...store],original);
  assert.ok(takeSuspend(undefined,g=>!restoreRules(g)));
  assert.equal(peekSuspend(),null);
});
