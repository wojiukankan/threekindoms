import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical} from '../../engine/core/battle/tactical.js';
import {mods} from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(()=>mods.dispose());
function board(human = 'a') {
  const game=G.newGame(4,1,7);
  for (const id of [38,51]) Object.assign(game.officers[id],{soldiers:500,hp:80});
  return new Tactical(game,38,51,2,G.rng(game),{human});
}

test('E05: formation previews are silent, genuine deployment precedes opening tactics and the first queue',async()=>{
  const log=[];
  await mods.install({id:'opening'},{register(m) {
    m.on('battle.start',({battle})=>log.push(['start',battle.units.length]));
    m.on('battle.deployed',({battle})=>log.push(['ready',battle.units.length,battle.queue.length]));
    m.on('battle.tacticUsed',({side,id,cost,success,round})=>log.push([id,side.key,cost,success,round]));
    m.on('battle.roundStart',({round})=>log.push(['round',round]));
    m.on('battle.roundEnd',({round,partial})=>log.push(['close',round,partial]));
    m.on('battle.end',({result,round})=>log.push(['end',round,result.why]));
  }});
  const b=board(), seed=b.g.seed;
  for (let i=0;i<4;i++) { b.side.a.formation=i; b.deploy({preview:true}); b.result(); }
  assert.deepEqual(log,[]);
  assert.equal(b.g.seed,seed);
  b.deploy();
  b.side.a.tp=10;
  b.tactic('a','fire');
  b.result();
  assert.deepEqual(log,[['start',0],['ready',12,0],['fire','a',10,true,1]]);
  b.queue=[b.gen('a')];
  const e=b.step(true);
  assert.equal(e.type,'control');
  b.perform({type:'wait'});
  b.side.d.tp=0;
  b.step();
  b.step();
  b.over={why:'retreat',side:'a'};
  b.result(); b.result();
  assert.deepEqual(log.slice(3),[['round',1],['close',1,false],['round',2],['close',2,true],['end',2,'retreat']]);
});

test('E05: auto deployment, timeout and repeated settlement each report once without additional draws',async()=>{
  const play=()=>{
    const b=board(null);
    b.deploy({preview:true});
    const result=b.runAuto();
    assert.deepEqual(b.result(),result);
    return {result,seed:b.g.seed};
  };
  const baseline=play(), order=[];
  await mods.install({id:'events'},{register(m){
    for(const id of ['start','deployed','roundStart','roundEnd','end']) m.on('battle.'+id,({round})=>order.push([id,round]));
  }});
  assert.deepEqual(play(),baseline);
  assert.deepEqual(order.slice(0,2),[['start',1],['deployed',1]]);
  assert.equal(order.filter(([id])=>id==='end').length,1);
  assert.deepEqual(order.filter(([id])=>id==='roundStart').map(x=>x[1]),order.filter(([id])=>id==='roundEnd').map(x=>x[1]));
  const b=board();
  b.deploy(); b.round=30; b.queue=[]; b.step(); b.result(); b.result();
  assert.deepEqual(order.slice(-3),[['roundStart',30],['roundEnd',30],['end',30]]);
});

test('E05: costs and durations agree with the preview, failures are distinct from unpaid attempts',async()=>{
  const casts=[];
  await mods.install({id:'cost'},{register(m){
    m.modify('battle.tacticCost',(n,{id,officerId})=>officerId===38 && id==='fire'?n/4:n);
    m.modify('battle.tacticDuration',(n,{id})=>id==='morale'?0:n+2);
    m.on('battle.tacticUsed',({id,cost,duration,success,officerId})=>casts.push([id,cost,duration,success,officerId]));
  }});
  const b=board(); b.deploy();
  const A=b.side.a, seed=b.g.seed;
  assert.equal(b.tacticCost('a','fire'),2);
  assert.equal(b.tacticDuration('a','fire'),5);
  assert.equal(b.tacticDuration('a','blast'),0);
  assert.equal(b.g.seed,seed);
  A.tp=1; b.tactic('a','fire');
  assert.deepEqual(casts,[]);
  A.tp=18; b.r=()=>0;
  b.tactic('a','bind');
  const base=A.F;
  b.tactic('a','morale');
  assert.equal(A.F,base);
  b.tactic('a','fire');
  assert.equal(A.fx.fire,5);
  assert.equal(A.tp,5);
  assert.deepEqual(casts,[['bind',3,0,false,38],['morale',8,0,true,38],['fire',2,5,true,38]]);
});

test('E05: AI uses modified affordability and duration, including a pending taunt',async()=>{
  const used=[];
  await mods.install({id:'ai'},{register(m){
    m.modify('battle.tacticCost',(n,{ai,id})=>ai && id==='morale' ? 2 : ai && id==='taunt' ? 1 : n);
    m.modify('battle.tacticDuration',(n,{ai})=>ai?n+1:n);
    m.on('battle.tacticUsed',({id,ai,side,officerId,cost,duration})=>used.push([id,ai,side.key,officerId,cost,duration]));
  }});
  for (const tp of [2,1]) {
    const b=board(); b.deploy(); b.r=()=>0;
    const D=b.side.d; D.tp=tp; D.eq.atk=b.side.a.eq.atk;
    b.aiTactic('d');
    assert.equal(D.tp,0);
    if (tp===2) assert.equal(D.fx.morale,5);
    else {
      assert.equal(b.step().ask,true);
      assert.equal(b.awaitTaunt,'d');
      b.answerTaunt(false);
    }
  }
  assert.deepEqual(used,[['morale',true,'d',51,2,5],['taunt',true,'d',51,1,0]]);
});
