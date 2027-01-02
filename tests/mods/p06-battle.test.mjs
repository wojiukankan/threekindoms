import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import { registerRuleset, selectRuleset } from '../../engine/core/ruleset.js';
import * as G from '../../engine/core/game/game.js';
import * as battle from '../../engine/core/battle/warcore.js';
import { castRun } from '../../engine/core/game/batch.js';
import { Field, FOREST } from '../../engine/core/battle/field.js';
import { Tactical } from '../../engine/core/battle/tactical.js';
import { Duel } from '../../engine/core/battle/skirmish.js';
import { aiTurn } from '../../engine/core/turn/ai.js';
import { suspend, takeSuspend } from '../../engine/core/save/suspend.js';
import { mods } from '../../engine/mod/runtime.js';
import { campaign } from '../../mods/wojiukankan/gameplay/corps/military.js';

G.setData((await readOpening()).data);
const trace=[];
const track=key=>(base,...args)=>{ trace.push(key); return base(...args); };
registerRuleset({id:'test-battle',version:'1.0.0'},{
  canMarch:track('canMarch'),setupWar:track('setupWar'),autoBattle:track('autoBattle'),fight:track('fight'),
  resolveWar(base,...args) { trace.push('resolveWar'); return {...base(...args),custom:true}; },
  Field:Base=>class extends Base {
    snapshot() { return {...super.snapshot(),bonus:this.bonus}; }
    static restore(...args) { const f=super.restore(...args); f.bonus=args[2].bonus; return f; }
    strategyCost(...args) { return super.strategyCost(...args)+this.bonus; }
  },
  Tactical:Base=>class extends Base { startDuel(side) { trace.push('duel'); return super.startDuel(side); } },
  Duel:Base=>class extends Base { threshold() { return 81; } },
});
afterEach(()=>{ selectRuleset('vanilla'); mods.dispose(); trace.length=0; });

function start(g) {
  const ids=g.cities[1].officers.slice(0,2);
  return battle.setupWar(g,{from:1,to:2,ids,commander:ids[0],gold:10,rice:100});
}

test('P06: field subclasses survive a suspended player battle and dispatch tactical and duel rules',t=>{
  const storage=new Map(), previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key),
  }});
  t.after(()=>{ if (previous) Object.defineProperty(globalThis,'localStorage',previous); else delete globalThis.localStorage; });
  selectRuleset('test-battle');
  const g=G.newGame(1,1,7), war=start(g), field=new Field(g,war,'att');
  field.bonus=3;
  const seed=g.seed;
  assert.ok(suspend(g,war,field,{side:'att',after:{kind:'att'}}));
  const save=takeSuspend(g);
  const f=Field.restore(save.g,save.war,save.field);
  assert.equal(f.g.seed,seed);
  assert.ok(f instanceof Field && f.resumed);
  assert.equal(f.bonus,3);
  const attacker=f.side('att')[0], defender=f.side('def')[0];
  assert.equal(f.strategyCost(attacker,0),9);
  const encounter=f.attack(attacker,defender);
  const tactical=encounter.pending;
  assert.ok(tactical instanceof Tactical);
  tactical.deploy();
  const {duel}=tactical.startDuel('a');
  assert.ok(duel instanceof Duel);
  assert.equal(duel.threshold('a','attack'),81);
  tactical.autoDuel();
  encounter.auto();
  f.end('def','castle');
  assert.ok(battle.resolveWar(f.g,f.war,f.result()).custom);
  assert.deepEqual(trace,['setupWar','duel','resolveWar']);
});

test('P06: automatic combat delegates once without changing seed, state or MOD event order',async()=>{
  const events=[];
  await mods.install({id:'war-log',version:'1'},{register(mod) {
    for(const name of ['war.start','war.casualties','war.end']) mod.on(name,()=>events.push(name));
  }});
  const run=()=>{
    const g=G.newGame(1,1,7);
    mods.start(g,false);
    const result=battle.autoBattle(g,start(g));
    return {g,result,events:events.splice(0)};
  };
  const vanilla=run();
  assert.deepEqual(vanilla.events,['war.start','war.casualties','war.end']);
  selectRuleset('test-battle');
  const custom=run();
  const ruleState={id:'test-battle',version:'1.0.0',schema:1,data:{}};
  assert.deepEqual(custom,{...vanilla,g:{...vanilla.g,ruleState},result:{...vanilla.result,custom:true}});
  assert.deepEqual(trace,['setupWar','autoBattle','fight','resolveWar']);
  selectRuleset('vanilla');
  assert.deepEqual(run(),vanilla);
  assert.deepEqual(mods.errors,[]);
});

test('P06: AI and corps expeditions use the selected battle rules through cached services',async()=>{
  const service={...battle};
  selectRuleset('test-battle');
  const expected=['canMarch','setupWar','autoBattle','fight','resolveWar'];
  const ai=G.newGame(4,2,13);
  ai.current=0;
  for(const f of ai.factions) f.ai=true;
  for(const city of ai.cities) {
    city.gold=city.rice=3000;
    for(const id of city.officers) ai.officers[id].soldiers=1000;
  }
  const io={event:async()=>{},afterWar:async()=>{},allianceOffer:async()=>false};
  await aiTurn(ai,0,io);
  assert.deepEqual(trace.splice(0),expected);

  for(const mode of ['auto','manual']) {
    const game=G.newGame(1,1,7);
    const group={id:1,ids:[1],leader:game.cities[1].officers[0],books:1,stance:1};
    for(const id of game.cities[1].officers) Object.assign(game.officers[id],{hp:80,soldiers:900});
    for(const id of game.cities[2].officers) game.officers[id].soldiers=5;
    game.cities[2].rice=0;
    service.command=async war=>{
      assert.equal(group.books,0);
      const field=new Field(game,war,'att');
      field.bonus=2;
      assert.equal(field.strategyCost(field.side('att')[0],0),8);
      field.end('def','castle');
      assert.ok(service.resolveWar(game,war,field.result()).custom);
    };
    const state=new Map([['war',mode]]);
    const result=await campaign({game,G,battle:service,state,io,t:k=>k,note(){}},group,{kind:'siege',to:2});
    assert.ok(result.paid);
    assert.equal(group.books,0);
    assert.deepEqual(trace.splice(0),mode==='auto'?expected:['canMarch','setupWar','resolveWar']);
  }
});

test('P06: strategy menu, charge and batch stop use the same custom cost',async()=>{
  selectRuleset('test-battle');
  const g=G.newGame(1,1,7), field=new Field(g,start(g),'att');
  const u=field.side('att')[0], target=field.side('def')[0];
  field.bonus=3;
  field.turn='att'; field.pool.att=26;
  field.terr=()=>FOREST; field.hitChance=()=>0;
  Object.assign(u,{x:10,y:10});
  Object.assign(target,{x:12,y:10});
  assert.equal(field.strategies(u).find(s=>s.id===0).cost,9);
  let calls=0;
  await mods.install({id:'price',version:'1'},{register(m){
    m.modify('war.strategyCost',cost=>{calls++; return cost+1;});
  }});
  const run=castRun(field,u,0,target,3);
  assert.equal(field.pool.att,6);
  assert.equal(run.steps.length,2);
  assert.equal(run.stop.why,'pool');
  assert.equal(calls,3);
});
