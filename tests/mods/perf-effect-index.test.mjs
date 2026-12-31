import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical} from '../../engine/core/battle/tactical.js';
import {mods} from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => { assert.deepEqual(mods.errors,[]); mods.dispose(); });

async function board(register) {
  await mods.install({id:'sample'},{register});
  const g = G.newGame(4,1,1);
  for (const id of [38,51]) Object.assign(g.officers[id],{level:8,war:95,soldiers:1000,hp:100});
  const b = new Tactical(g,38,51,2,G.rng(g),{human:'a'});
  b.deploy();
  b.side.a.tp = b.side.d.tp = 0;
  return b;
}

test('P05: stack, strength, range, cooldown and lookup by source skip unrelated records',async()=>{
  const b = await board(m => m.effects.register({id:'other'}));
  const arc = b.units.find(u => u.kind === 'arc');
  assert.equal(b.modEffects,undefined);
  assert.equal(b.getEffectStacks('xbow',arc),0);
  assert.equal(b.effectCooldowns,undefined);
  const other = b.addEffect('sample/other',{duration:2,cooldown:3});
  let reads = 0;
  // A full scan would have to inspect this id. No clock or timing threshold.
  for (const row of [other,b.effectCooldowns[0]]) {
    Object.defineProperty(row,'id',{get(){ reads++; return 'sample/other'; }});
  }
  const args = {unit:arc,source:'item',cooldown:2};
  b.addEffect('xbow',args);
  assert.equal(b.addEffect('xbow',args),undefined);
  b.addEffect('xbow',{source:'banner',strength:3});
  assert.equal(b.getEffectCooldown('xbow',args),2);
  assert.equal(b.getEffectStrength('xbow',arc),5);
  assert.equal(b.getEffectStacks('xbow',arc),2);
  assert.equal(b.xbowBonus(arc),5);
  assert.equal(b.removeEffect('xbow',args),1);
  assert.equal(b.removeEffect('xbow'),1);
  assert.equal(b.getEffectStacks('xbow',arc),0);
  assert.equal(b.modEffects.byId.has('xbow'),false);
  assert.equal(b.effectCooldowns.byId.has('xbow'),true);
  assert.equal(reads,0);
});

test('P05: stack updates share the indexed row, preserve badge order and recover from plain arrays',async()=>{
  const b = await board(m => m.effects.register({id:'focus'}));
  const key = 'sample/focus';
  const first = b.addEffect(key,{source:'one',stacking:'stack',duration:3,strength:2,cooldown:1});
  b.addEffect('fire',{source:'two',permanent:true});
  b.endRound();
  assert.equal(b.effectCooldowns.byId.has(key),false);
  assert.equal(b.addEffect(key,{source:'one',stacking:'stack',strength:3}),first);
  const independent = b.addEffect(key,{source:'one',stacking:'independent',strength:4,cooldown:3});
  assert.equal(b.modEffects.byId.get(key)[0],first);
  assert.equal(b.modEffects.byId.get(key)[1],independent);
  assert.equal(b.getEffectStrength(key),9);
  assert.deepEqual(b.effects('a').map(e => e.id),[key,'fire',key]);
  assert.deepEqual(Object.keys(b.modEffects),['0','1','2']);
  b.modEffects = b.modEffects.slice();
  b.effectCooldowns = b.effectCooldowns.slice();
  assert.equal(b.modEffects.byId,undefined);
  assert.equal(b.getEffectStacks(key),3);
  assert.equal(b.getEffectCooldown(key),3);
  assert.deepEqual(b.modEffects.byId.get(key),[first,independent]);
  b.endRound();
  assert.deepEqual(b.modEffects.byId.get(key),[first]);
  assert.equal(b.getEffectStrength(key),5);
  assert.equal(b.getEffectCooldown(key),2);
  b.endRound();
  assert.equal(b.modEffects.byId.has(key),false);
  assert.equal(b.getEffectCooldown(key),1);
  assert.deepEqual(b.effects('a').map(e => e.id),['fire']);
});

test('P05: expiry detaches a complete batch before nested removal and renewal callbacks',async()=>{
  const events = [];
  const b = await board(m => {
    m.on('battle.effectExpired',({battle,id,reason}) => {
      events.push([id,reason,battle.hasEffect('fire'),battle.hasEffect('xbow'),battle.getEffectCooldown('xbow')]);
      if (id === 'fire') {
        battle.removeEffect('morale');
        battle.addEffect('xbow',{duration:4,cooldown:2,strength:5});
      }
    });
  });
  b.addEffect('fire',{duration:1});
  b.addEffect('xbow',{duration:1,cooldown:1});
  b.addEffect('morale',{duration:2});
  b.endRound();
  assert.deepEqual(events,[
    ['fire','expired',false,false,0],
    ['morale','removed',false,false,0],
    ['xbow','expired',false,true,2],
  ]);
  assert.deepEqual([...b.modEffects.byId.keys()],['xbow']);
  assert.equal(b.modEffects.byId.get('xbow')[0].remaining,4);
  assert.equal(b.getEffectStrength('xbow'),5);
  assert.equal(b.getEffectCooldown('xbow'),2);
});

test('P05: later subscriptions see a replacement key even when the effect count stays the same',async()=>{
  const seen = [];
  const b = await board(m => {
    m.modify('unit.attackRange',(n,{battle,unit}) => {
      battle.removeEffect('sample/old');
      battle.addEffect('sample/new',{unit,strength:3});
      return n;
    });
    for (const id of ['old','new']) m.effects.register({id,modifiers:{
      'unit.attackRange':(n,{effectStrength}) => { seen.push(id); return n+effectStrength; },
    }});
  });
  const arc = b.units.find(u => u.kind === 'arc');
  b.addEffect('sample/old',{unit:arc});
  const previous = b.modEffects.revision;
  assert.equal(b.attackRange(arc),7);
  assert.ok(b.modEffects.revision > previous);
  assert.deepEqual(seen,['new']);
  assert.deepEqual([...b.modEffects.byId.keys()],['sample/new']);
});

test('inactive effects skip dispatch and never leak between two battles using the same officers',async()=>{
  mods.debug=true;
  try {
    const b=await board(m=>{
      for (let n=0;n<100;n++) m.effects.register({id:'a'+n,modifiers:{'unit.actionCount':v=>v+1}});
    });
    const c=new Tactical(b.g,38,51,2,()=>0,{human:'a'});
    c.deploy();
    const total=()=>mods.entries('modify:unit.actionCount').reduce((n,row)=>n+row.stats.count,0);
    assert.equal(total(),0);
    b.addEffect('sample/a5',{side:'a'});
    assert.equal(b.actionCount(b.gen('a')),3);
    assert.equal(c.actionCount(c.gen('a')),2);
    assert.equal(total(),1);
    b.removeEffect('sample/a5');
    assert.equal(b.actionCount(b.gen('a')),2);
    assert.equal(total(),1);
  } finally { mods.debug=false; }
});
