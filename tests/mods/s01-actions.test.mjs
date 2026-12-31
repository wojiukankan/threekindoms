import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical, GW, GH } from '../../engine/core/battle/tactical.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => {
  assert.deepEqual(mods.errors,[]);
  mods.dispose();
});

async function board(fields, register = () => {}) {
  await mods.install({id:'slots',version:'1'},{register(m) {
    const kind = m.troops.register({id:'test',base:'arc',actions:3,range:4,...fields});
    m.rules.register('battle.composition',({side}) => side === 'a' ? [kind] : ['inf','inf']);
    register(m);
  }});
  const g = G.newGame(4,1,42);
  mods.start(g,false);
  for (const id of [0,38]) Object.assign(g.officers[id],{soldiers:id ? 200 : 100,army:'plain'});
  const b = new Tactical(g,0,38,2,G.rng(g),{ human:'a' });
  b.map = Array.from({ length:GH }, () => Array(GW).fill(0));
  b.deploy();
  const a = b.units[1], d = b.units[3], other = b.units[4];
  Object.assign(a,{x:2,y:4});
  Object.assign(d,{x:5,y:4});
  Object.assign(other,{x:8,y:7});
  Object.assign(b.gen('a'),{x:1,y:1});
  Object.assign(b.gen('d'),{x:14,y:7});
  b.side.a.F = 20;
  b.queue = b.queue.filter(u=>u===a);
  return {b,a,d,other};
}

const attack = target => ({type:'attack',target});
const move = x => ({type:'move',x,y:4});
function manual(b,action) {
  assert.equal(b.step(true).type,'control');
  return b.perform(action);
}

test('manual and AI share move and attack limits, misses spend a shot, viewing costs nothing', async () => {
  const {b,a,d} = await board({maxAttacks:2,maxMoves:1}, m=>m.modify('unit.hitChance',()=>0));
  const seed = b.g.seed;
  assert.equal(b.actionState(a).movesLeft,1);
  assert.ok(b.getAvailableMoves(a).length);
  assert.equal(b.getAvailableTargets(a)[0].unit,d);
  assert.equal(b.g.seed,seed);
  assert.equal(manual(b,attack(d)).miss,true);
  assert.equal(manual(b,move(3)).type,'move');
  assert.deepEqual(b.getAvailableMoves(a),[]);
  assert.equal(b.step().miss,true);
  assert.deepEqual(b.getAvailableTargets(a),[]);
  assert.equal(b.actionState(a).ranged,2);
  b.endRound();
  assert.equal(b.actionState(a).movesLeft,1);
  assert.equal(b.actionState(a).attacks,0);
});

test('separate melee and ranged limits apply to normal AI, including manual revalidation', async () => {
  const {b,a,d,other} = await board({maxMeleeAttacks:1,maxRangedAttacks:0});
  assert.deepEqual(b.getAvailableTargets(a),[]);
  other.x = 3; other.y = 4;
  assert.equal(b.step().t,other);
  assert.equal(b.pickTarget(a,'advance'),null);
  assert.equal(manual(b,attack(other)).type,'idle');
  assert.equal(b.actionState(a).melee,1);
  assert.equal(d.hp,100);
});

test('AI movement and targeting can be selected for each slot with remaining counts', async () => {
  const counts = [];
  const {b,a} = await board({maxAttacks:1,maxMoves:2},m=>{
    m.rules.register('ai.battleAction',({remaining:r,attacks})=>{
      counts.push([r.movesLeft,r.attacksLeft,attacks.length]);
      return r.actionsLeft === 3 ? move(3) : r.attacksLeft ? attack(attacks[0].unit) : move(2);
    });
  });
  assert.deepEqual([b.step().type,b.step().type,b.step().type],['move','attack','move']);
  assert.deepEqual(counts,[[2,1,1],[1,1,1],[1,0,0]]);
  assert.equal(a.x,2);
});

test('bonus movement works on either side of ordinary actions for generals and troops',async()=>{
  const {b,a,d}=await board({actions:1},m=>{
    m.modify('unit.actionCount',n=>n+1,{kinds:['gen']});
    m.rules.register('unit.actionLimits',({previous})=>({...previous,extraMoves:1}));
  });
  assert.equal(b.queue.length,2);
  assert.equal(manual(b,move(3)).type,'move');
  assert.equal(manual(b,attack(d)).type,'attack');
  const u=b.gen('a');
  Object.assign(u,{x:4,y:4});
  b.buildQueue();
  b.queue=b.queue.filter(x=>x===u);
  assert.equal(b.queue.length,4);
  b.side.a.F=5;
  for(let i=0;i<3;i++) assert.equal(manual(b,attack(d)).type,'attack');
  assert.deepEqual(b.getAvailableTargets(u),[]);
  assert.ok(b.getAvailableMoves(u).length);
});

test('kill awards are unique and pause-safe, new kills may chain, spent limits then resume', async () => {
  const sources=[];
  const {b,a,d,other}=await board({maxAttacks:1},m=>{
    m.on('unit.killed',({battle,attacker,target})=>{
      const opts={source:'test',defeated:target,ignoreLimits:true};
      assert.ok(battle.grantAction(attacker,opts));
      assert.ok(!battle.grantAction(attacker,opts));
    });
    m.on('unit.attack',({battle,attacker})=>sources.push(battle.actionState(attacker).source));
  });
  Object.assign(other,{x:6,y:4});
  d.hp=other.hp=1;
  manual(b,attack(d));
  assert.equal(b.step(true).u,a);
  const left = b.actionState(a).actionsLeft;
  b.cancelChoice();
  assert.equal(b.actionState(a).actionsLeft,left);
  assert.equal(b.actionState(a).extra,false);
  assert.equal(manual(b,attack(other)).kill,true);
  assert.deepEqual(sources,[undefined,'test']);
  assert.equal(b.step(true).u,a);
  assert.equal(b.actionState(a).ignoreLimits,true);
  b.perform({type:'wait'});
  assert.equal(b.actionState(a).attacksLeft,0);
  assert.ok(b.grantAction(a));
  assert.ok(!b.grantAction(a));
  assert.equal(b.step(true).u,a);
  assert.deepEqual(b.getAvailableTargets(a),[]);
});

test('deployment and a kill from a new round opening tactic keep their bonus ahead of normal actions',async()=>{
  const {b,a} = await board({},m=>{
    m.on('battle.deployed',({battle})=>battle.grantAction(battle.units[1],{source:'deploy'}));
    m.on('unit.killed',({battle,attacker,target,source})=>battle.grantAction(attacker,{defeated:target,source}));
  });
  assert.equal(b.queue.length,4);
  assert.equal(b.step(true).u,a);
  assert.equal(b.actionState(a).source,'deploy');
  b.perform({type:'wait'});
  assert.equal(b.grantAction(a),false);
  b.queue.length = 0;
  const enemy = b.gen('d');
  Object.assign(enemy,{x:4,y:4,face:[-1,0]});
  b.side.d.tp = 100;
  a.hp = 1;
  b.aiTactic = s=>b.tactic(s,'blast',true);
  b.endRound();
  assert.equal(a.dead,true);
  assert.equal(b.queue[0],enemy);
  assert.equal(b.queue.filter(x=>x===enemy).length,3);
  assert.equal(b.pendingActions.at(-1).source,'blast');
});

test('a general shooting a general consumes a ranged attack and never starts a duel',async()=>{
  const {b} = await board({},m=>{
    m.modify('unit.attackRange',()=>4,{kinds:['gen']});
    m.rules.register('unit.actionLimits',()=>({maxMeleeAttacks:0}));
    m.rules.register('ai.battleAction',({attacks})=>attack(attacks[0].unit));
  });
  const u = b.gen('a'), foe = b.gen('d');
  Object.assign(foe,{x:4,y:1});
  b.queue = [u,u];
  assert.equal(manual(b,attack(foe)).ranged,true);
  assert.equal(b.step().ranged,true);
  assert.equal(b.duel,null);
  assert.equal(b.actionState(u).ranged,2);
  assert.equal(b.actionState(u).melee,0);
});
