import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical, GW, GH } from '../../engine/core/battle/tactical.js';
import { autoStrengths } from '../../engine/core/battle/armies.js';
import { mods } from '../../engine/mod/runtime.js';
import * as elite from '../../mods/wojiukankan/gameplay/elite-troops/main.js';

G.setData((await readOpening()).data);
mods.services.G = G;
const id = 'elite-troops', heavy = id+'/heavy', crossbow = id+'/crossbow', horsebow = id+'/horsebow';
afterEach(() => {
  assert.deepEqual(mods.errors, []);
  mods.dispose();
});

async function start() {
  await mods.install({id,version:'1.0.0'},elite);
  const g = G.newGame(4,1,42);
  for (const who of [0,38]) Object.assign(g.officers[who], {war:90,level:2,army:'plain',soldiers:1000});
  mods.start(g,false);
  return g;
}

test('both sides promote one available squad per kind, respecting castle conversions and partial armies', async () => {
  const g = await start(), seed = g.seed;
  const line = [heavy,'inf','inf','inf',crossbow,'arc','arc','arc',horsebow,'cav'];
  for (const side of ['a','d']) assert.deepEqual(G.troopComposition(g,38,{side}),line);
  assert.deepEqual(G.troopComposition(g,0,{side:'d',terrain:5}),
    [crossbow,...Array(7).fill('arc'),horsebow,'cav']);
  assert.deepEqual(G.troopComposition(g,38,{soldiers:401}),line.slice(0,5));
  assert.deepEqual(G.troopComposition(g,38,{soldiers:0}),[]);
  assert.deepEqual(G.savedTroopComposition(g,38,id),[]);
  assert.equal(g.seed,seed);
});

test('manual orders survive casualties, other providers, temporary disable and reactivation', async () => {
  await mods.install({id:'other'}, {register(m) {
    const guard = m.troops.register({id:'guard',base:'inf'});
    m.rules.register('battle.composition',({previous}) => previous.map((v,i) => i === 1 ? guard : v));
  }});
  const g = await start();
  G.setTroopComposition(g,38,['inf'], 'other');
  G.setTroopComposition(g,38,[null,null,null,null,'arc',null,crossbow,null,'cav','cav'],id);
  const expected = ['inf','other/guard',heavy,'inf','arc','arc',crossbow,'arc','cav','cav'];
  assert.deepEqual(G.troopComposition(g,38),expected);
  g.officers[38].soldiers = 220;
  assert.deepEqual(G.troopComposition(g,38),expected.slice(0,3));
  mods.dispose();
  g.officers[38].soldiers = 1000;
  assert.deepEqual(G.troopComposition(g,38),G.baseTroopComposition(g,38));
  await mods.install({id,version:'1.0.0'},elite);
  mods.start(g,true);
  assert.equal(G.troopComposition(g,38)[6],crossbow);
  assert.equal(G.troopComposition(g,38)[9],'cav');
});

async function board(troop, target='inf') {
  const g = await start();
  for (const [who,key] of [[38,troop],[0,target]]) {
    g.officers[who].soldiers = 100;
    G.setTroopComposition(g,who,[key],id);
  }
  const b = new Tactical(g,38,0,2,G.rng(g),{human:'a'});
  b.map = Array.from({length:GH}, () => Array(GW).fill(0));
  b.deploy({preview:true});
  b.deploy();
  const a = b.units[1], d = b.units[3];
  Object.assign(a,{x:2,y:4});
  Object.assign(d,{x:5,y:4});
  Object.assign(b.gen('a'),{x:1,y:1});
  Object.assign(b.gen('d'),{x:14,y:4});
  b.side.a.F = 40;
  b.queue = b.queue.filter(u => u === a);
  const play = action => {
    assert.equal(b.step(true).u,a);
    return b.perform(action);
  };
  return {g,b,a,d,play};
}

test('heavy infantry trades 15% attack for 20% protection against normal blows',async () => {
  const {b,d} = await board(heavy);
  b.side.d.F = 40;
  d.x = 3;
  assert.equal(b.queue.length,1);
  assert.equal(b.step().dmg,34);
  d.hp = 100; // Compare the reverse blow at full squad strength too.
  b.queue = [d];
  assert.equal(b.step().dmg,32);
});

test('manual and AI crossbows share two attacks, one move and the additive strong-bow bonus',async () => {
  const {b,a,d,play} = await board(crossbow);
  assert.equal(b.attackRange(a),3);
  b.side.a.fx.xbow = 2;
  assert.equal(b.attackRange(a),5);
  assert.equal(play({type:'move',x:3,y:4}).type,'move');
  assert.deepEqual(b.getAvailableMoves(a),[]);
  assert.equal(play({type:'attack',target:d}).dmg,18);
  assert.equal(b.step().dmg,18);
  assert.equal(b.actionState(a).ranged,2);
  assert.equal(b.queue.length,0);
});

test('a mounted archer may move, shoot and move again, including when the computer takes over',async () => {
  const {b,a,d,play} = await board(horsebow);
  b.side.a.fx.xbow = 2;
  assert.equal(b.attackRange(a),3);
  assert.equal(play({type:'move',x:3,y:4}).type,'move');
  assert.equal(b.step().dmg,24);
  d.x = 4;
  assert.deepEqual(b.getAvailableTargets(a),[]);
  assert.equal(play({type:'move',x:2,y:4}).type,'move');
  assert.equal(b.queue.length,0);
  assert.equal(b.actionState(a).moves,2);
  assert.equal(b.actionState(a).attacks,1);
});

test('extra cavalry movement leaves the single mounted attack limit intact',async () => {
  await mods.install({id:'rider'}, {register(m) {
    m.rules.register('unit.actionLimits',({previous}) => ({...previous,extraMoves:1}),{kinds:['cav']});
  }});
  const {b,a,d} = await board(horsebow);
  d.x = 3;
  assert.equal(b.queue.length,4);
  assert.equal(b.actionState(a).movesLeft,3);
  assert.equal(b.step().dmg,40);
  assert.equal(b.actionState(a).attacksLeft,0);
  assert.equal(b.pickTarget(a,'advance'),null);
});

test('fast resolution accounts for the second crossbow attack without playing tactical rounds',async () => {
  const {g} = await board(crossbow);
  const w = {att:{ids:[38]},def:{ids:[0]}};
  assert.deepEqual(autoStrengths(g,w),{att:10,def:10});
});
