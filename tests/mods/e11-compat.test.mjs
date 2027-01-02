import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical } from '../../engine/core/battle/tactical.js';
import { Field } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { peekSuspend, suspend } from '../../engine/core/save/suspend.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(()=>{ mods.dispose(); assert.deepEqual(mods.errors,[]); });

function storage(t) {
  const data=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k),
  }});
  t.after(()=>delete globalThis.localStorage);
}

const context=game=>mods.context(mods.plugins.get('records'),game);
async function install(reverse=false) {
  const plugins=[
    ['records',m=>{
      m.titles.register({id:'rank',traits:['roster/bonus'],
        condition:({stats,officerId})=>stats.get(officerId,'battle.wins')});
    }],
    ['roster',m=>{
      m.stats.track();
      m.traits.register({id:'bonus',personal:true,modifiers:{'officer.troopCap':n=>n+100}});
      m.troops.register({id:'custom',base:'arc',abilities:['xbow'],upkeep:2});
    }],
  ];
  for(const [id,register] of reverse ? plugins.reverse() : plugins)
    await mods.install({id,version:'1'},{register});
}

test('a field win across two mods survives saving, switching off and restoring in reverse order',async t=>{
  storage(t);
  const game=G.newGame(4,1,371);
  assert.ok(G.save(game,1));
  await install();
  const g=G.load(1);
  mods.start(g,true);
  const [a,b]=g.cities.filter(c=>c.officers.length), id=a.officers[0];
  assert.equal(g.officerStats,undefined);
  g.officers[id].soldiers=1000;
  assert.equal(G.setTroopComposition(g,id,['roster/custom'],'roster'),true);
  const war=setupWar(g,{from:a.id,to:b.id,ids:[id],commander:id,gold:10,rice:400});
  const field=new Field(g,war,'att');
  const engagement=field.attack(field.side('att')[0],field.side('def')[0]);
  const battle=engagement.battle;
  battle.deploy({preview:true});
  assert.equal(battle.hasEffect('xbow'),false);
  battle.deploy();
  const first=battle.units.find(u=>u.side==='a' && u.idx===1);
  assert.equal(battle.attackRange(first),6);
  battle.over={why:'retreat',side:'d'};
  battle.result();
  engagement.settle(); engagement.settle();
  const verify=game=>{
    const {stats,traits,titles}=context(game);
    assert.equal(stats.get(id,'battle.wins'),1);
    assert.equal(titles.getLevel(id,'rank'),1);
    assert.ok(traits.has(id,'roster/bonus'));
    assert.equal(G.troopCap(game,id),1100);
    assert.equal(G.troopComposition(game,id)[0],'roster/custom');
  };
  verify(g);
  assert.ok(G.save(g,1) && G.saveQuick(g) && G.saveAuto(g));
  assert.ok(suspend(g,war,field,{side:'att',after:{kind:'att'}}));
  mods.dispose();
  const suspended=peekSuspend().g;
  for (const record of [G.load(1),G.loadQuick(),G.loadAuto(),suspended]) {
    mods.start(record,true);
    assert.equal(G.troopCap(record,id),1000);
    assert.deepEqual(G.troopComposition(record,id),G.baseTroopComposition(record,id));
    assert.equal(record.officerStats[id]['battle.wins'],1);
  }
  assert.ok(G.save(suspended,2));
  await install(true);
  for (const record of [G.load(1),G.loadQuick(),G.loadAuto(),G.load(2)]) {
    mods.start(record,true);
    verify(record);
  }
});

test('a passive observer sees attacks without changing targets, completion or random draws',async()=>{
  const simulate=()=>{
    const game=G.newGame(4,1,314);
    mods.start(game,false);
    const battle=new Tactical(game,38,51,2,G.rng(game));
    const result=battle.runAuto();
    return {result,seed:game.seed,officers:[game.officers[38],game.officers[51]]};
  };
  const expected=simulate();
  let seen=0;
  await mods.install({id:'observer',version:'1'},{register(m){
    m.on('unit.afterAttack',()=>seen++);
    for(const hook of ['unit.actionCount','unit.attackRange','battle.damage','unit.hitChance','unit.criticalChance'])
      m.modify(hook,n=>n);
    m.rules.register('unit.canMove',({previous})=>previous);
  }});
  assert.deepEqual(simulate(),expected);
  assert.ok(seen>0);
});

test('surround skips a general without shooting through them, and ignores departed units',()=>{
  const g=G.newGame(4,1,314);
  const battle=new Tactical(g,38,51,2,G.rng(g));
  battle.map=battle.map.map(row=>Array.from(row,()=>0));
  const shooter={kind:'arc',side:'a',x:7,y:4};
  const guard={kind:'gen',side:'d',x:7,y:2};
  const behind={kind:'inf',side:'d',x:7,y:1};
  const other={kind:'inf',side:'d',x:7,y:6};
  battle.units=[shooter,guard,behind,other];
  assert.deepEqual(battle.getAvailableTargets(shooter).map(row=>row.unit),[guard,other]);
  assert.equal(battle.pickTarget(shooter,'advance').unit,guard);
  assert.equal(battle.pickTarget(shooter,'surround').unit,other);
  guard.out=true;
  assert.equal(battle.pickTarget(shooter,'surround').unit,behind);
  behind.dead=true;
  assert.equal(battle.at(7,1),undefined);
  assert.equal(battle.pickTarget(shooter,'advance').unit,other);
});
