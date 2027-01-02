import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import * as battle from '../../engine/core/battle/warcore.js';
import {Field,FOREST} from '../../engine/core/battle/field.js';
import {suspend,takeSuspend} from '../../engine/core/save/suspend.js';
import {mods} from '../../engine/mod/runtime.js';
import {campaign} from '../../mods/wojiukankan/gameplay/corps/military.js';

G.setData((await readOpening()).data);
mods.services.G=G;
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});
const install=register=>mods.install({id:'loss-probe'},{register});

function start(player=1) {
  const g=G.newGame(player,1,7);
  mods.start(g,false);
  const from=g.cities[1],to=g.cities[2],ids=from.officers.slice(0,2);
  for (const id of ids) Object.assign(g.officers[id],{soldiers:1000,hp:90,int:90,level:3});
  for (const id of to.officers) Object.assign(g.officers[id],{soldiers:501,hp:50});
  from.rice=to.rice=900;
  const march=()=>battle.setupWar(g,{from:1,to:2,ids,commander:ids[0],gold:0,rice:200});
  return {g,from,to,ids,march};
}

test('N05: opt-in battle summaries do not change the RNG, armies, resources or ordinary results',async()=>{
  function run() {
    const {g,march}=start(0);
    const war=march(),result=battle.autoBattle(g,war);
    return {war,result,seed:g.seed,cities:g.cities,officers:g.officers};
  }
  const plain=run();
  assert.ok(!('losses' in plain.war) && !('losses' in plain.result));
  let report;
  await install(m=>m.on('war.end',({settlement})=>{report=settlement;}));
  const watched=run();
  assert.deepEqual(report.losses,{att:200,def:753});
  assert.deepEqual(watched.result.losses,report.losses);
  delete watched.result.losses;
  delete watched.war.losses;
  assert.deepEqual(watched,plain);
});

test('N05: automatic attacker win credits the held city once, after rounding and storage limits',async()=>{
  const calls=[];
  await install(m=>{
    m.rules.register('war.autoResolve',()=>true);
    m.modify('city.statCap',()=>120,{keys:['reserve']});
    m.modify('war.victoryReward',(n,{resource,settlement})=>{
      calls.push([resource,settlement.losses.def]);return n;
    });
    m.modify('war.reserveReward',(n,{side,faction,cityId,city,officerId,ownLosses,enemyLosses,losses})=>{
      calls.push([n,side,faction,cityId,city.faction,officerId,ownLosses,enemyLosses,losses.att]);
      return n+enemyLosses/6;
    });
    m.modify('war.reserveReward',n=>n+1.6);
    m.on('war.end',({settlement,result})=>calls.push([settlement.reserveReward.gain,result.reserveReward.gain]));
  });
  const {g,from,to,ids,march}=start(0);
  to.reserve=100;
  const previous=from.reserve,war=march();
  const result=battle.autoBattle(g,war);
  assert.deepEqual(calls,[['gold',753],['rice',753],[0,'att',1,2,1,ids[0],200,753,200],[20,20]]);
  assert.deepEqual(result.reserveReward,{requested:127,before:100,after:120,gain:20,cap:120});
  assert.equal(from.reserve,previous);
  assert.equal(to.reserve,120);
});

test('N05: the war report alone opts in, excludes overkill and can be viewed repeatedly',async()=>{
  await install(m=>{
    m.ui.war.results(({settlement})=>settlement.losses.def);
    m.modify('war.strategyEffect',()=>300,{keys:['soldiers']});
    m.modify('war.strategyRepeatChance',()=>100);
  });
  const {g,to,march}=start(),war=march(),f=new Field(g,war,'att');
  const u=f.side('att')[0],v=f.side('def')[0];
  Object.assign(u,{x:2,y:3});
  Object.assign(v,{x:3,y:3});
  f.r=()=>0;
  f.terr=()=>FOREST;
  assert.deepEqual(f.cast(u,0,v).hits.map(hit=>hit.soldiers),[-300,-201]);
  f.end('def','castle');
  const before=to.reserve,settlement=f.result(),result=battle.resolveWar(g,war,settlement);
  for (let i=0;i<2;i++)
    assert.deepEqual(mods.provide('war.results',g,{war,result,settlement}),[501]);
  assert.equal(to.reserve,before);
  assert.equal(result.reserveReward,undefined);
});

test('N05: a skirmish counts deducted soldiers once, excluding troops retained by prisoners or retreating officers',async()=>{
  await install(m=>m.modify('war.reserveReward',(n,{enemyLosses})=>n+enemyLosses));
  const {g,to,march}=start();
  const war=march(),f=new Field(g,war,'att');
  const [commander,other]=f.side('att'),guard=f.side('def')[0];
  const before=to.reserve;
  f.retreat(other,1);
  // The defender initiates the skirmish, so tactical a is strategic def.
  const res=f.attack(guard,commander),b=res.pending;
  b.deploy();
  b.units.find(u=>u.side==='a' && u.idx===1).hp-=7;
  const squad=b.units.find(u=>u.side==='d' && u.idx===1);
  squad.hp-=40;
  assert.equal(b.recoverTroops(squad,14,'test'),14);
  b.side.d.fate='captured';
  b.over={side:'d',why:'capture'};
  res.settle();res.settle();
  assert.deepEqual(war.losses,{att:26,def:7});
  const settlement=f.result();
  assert.deepEqual(settlement.captured.byDef,[commander.id]);
  const result=battle.resolveWar(g,war,settlement);
  assert.equal(result.winner,war.defender);
  assert.equal(result.reserveReward.gain,26);
  assert.equal(to.reserve,before+26);
  assert.equal(g.officers[commander.id].soldiers,974);
  assert.equal(g.officers[other.id].soldiers,1000);
});

test('N05: ambush, direct and daily losses follow the current side across a suspended battle',async t=>{
  const store=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
  }});
  t.after(()=>delete globalThis.localStorage);
  await install(m=>{
    m.warEffects.register({id:'bleed',days:1,onDay:({loss})=>loss(9)});
    m.modify('war.strategyEffect',()=>13,{keys:['soldiers']});
    m.modify('war.strategyTickDamage',(n,{id})=>id===11?5:id===15?7:n);
    m.modify('war.reserveReward',(n,{enemyLosses})=>n+enemyLosses);
  });
  const {g,march}=start();
  const war=march(),f=new Field(g,war,'att'),u=f.side('att')[0],v=f.side('def')[1];
  f.terr=()=>FOREST;
  f.r=()=>0;
  Object.assign(u,{x:5,y:5});
  Object.assign(v,{x:6,y:5});
  assert.ok(f.cast(u,11,null,true).ok);
  assert.equal(f.O(u.id).soldiers,900);
  assert.deepEqual(war.losses,{att:0,def:0});
  assert.equal(f.ambushCheck(v).damage,5);
  assert.equal(f.cast(u,0,v,true).hits[0].soldiers,-13);
  f.addWarEffect('loss-probe/bleed',{target:v,caster:u});
  f.defect(v,'att');
  v.qimenCaster=f.side('def')[0].id;
  v.qimen=1;
  assert.ok(suspend(g,war,f,{side:'att',start:{},after:{kind:'att'}}));
  const saved=takeSuspend();
  mods.start(saved.g,true);
  const restored=Field.restore(saved.g,saved.war,saved.field);
  restored.endTurn();restored.endTurn();
  assert.deepEqual(saved.war.losses,{att:16,def:18});
  restored.end('def','castle');
  const result=battle.resolveWar(saved.g,saved.war,restored.result());
  assert.equal(result.reserveReward.gain,18);
});

test('N05: corps use the same accounting, and taking an empty city pays nothing',async()=>{
  const seen=[];
  await install(m=>{
    m.rules.register('war.autoResolve',()=>true);
    m.modify('war.reserveReward',(n,{war,enemyLosses})=>{seen.push([war.corpsId,enemyLosses]);return n+25;});
  });
  for (const to of [0,2]) {
    const {g,ids}=start(),city=g.cities[to],before=city.reserve;
    const group={id:3,leader:ids[0],ids:[1],stance:2,books:1};
    const ctx={game:g,G,battle,state:new Map([['war','auto']]),io:{event:async()=>{}},note:()=>{},t:k=>k};
    const siege=await campaign(ctx,group,{kind:'siege',to});
    assert.ok(siege.paid && !siege.failed);
    assert.deepEqual(seen,to===0 ? [] : [[3,753]]);
    assert.equal(city.reserve,before+(to===0 ? 0 : 25));
  }
});

test('N05: old suspensions have unknown losses, and rewards never remove existing reserves',async()=>{
  let calls=0;
  await install(m=>m.modify('war.reserveReward',()=>++calls===1 ? -5 : 500));
  const {g,march}=start(),war=march();
  delete war.losses;
  const f=Field.restore(g,war,new Field(g,war,'att').snapshot());
  f.end('att','timeout');
  const old=battle.resolveWar(g,war,f.result());
  assert.equal(old.losses,undefined);
  assert.equal(old.reserveReward,undefined);
  assert.equal(calls,0);
  for (const [stock,gain] of [[90,0],[10001,0],[9998,2]]) {
    const {g,to,march}=start();
    to.reserve=stock;
    const result=battle.autoBattle(g,march());
    assert.equal(result.reserveReward.gain,gain);
    assert.equal(to.reserve,stock+gain);
  }
});
