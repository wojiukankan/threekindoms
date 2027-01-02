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
    const turn = b.step(true);
    assert.equal(turn.type,'control');
    assert.equal(turn.u,a);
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

test('crossbows move one step or attack twice, with a fresh choice next round',async () => {
  const {b,a,d,play} = await board(crossbow);
  assert.equal(b.actionState(a).actionsLeft,1);
  assert.equal(b.attackRange(a),3);
  b.side.a.fx.xbow = 2;
  assert.equal(b.attackRange(a),5);
  assert.equal(play({type:'move',x:3,y:4}).type,'move');
  assert.deepEqual(b.getAvailableMoves(a),[]);
  assert.deepEqual(b.getAvailableTargets(a),[]);
  assert.equal(b.actionState(a).actionsLeft,0);
  b.side.d.tp = 0;
  assert.equal(b.step(true).type,'round');
  b.queue = b.queue.filter(u => u === a);
  assert.equal(play({type:'attack',target:d}).dmg,18);
  assert.deepEqual(b.getAvailableMoves(a),[]);
  assert.equal(b.step(true).dmg,18);
  assert.equal(b.actionState(a).ranged,2);
  assert.equal(b.queue.length,0);
});

test('waiting with a crossbow spends the turn without creating a second action',async () => {
  const {b,a,play} = await board(crossbow);
  assert.equal(play({type:'wait'}).type,'idle');
  assert.equal(b.actionState(a).actionsLeft,0);
  assert.equal(b.actionState(a).attacks,0);
});

test('the second shot stays on the original target even on a miss or change of controller',async () => {
  let choices = 0;
  const hits = [];
  await mods.install({id:'aim'}, {register(m) {
    m.modify('unit.hitChance',()=>hits.length ? 100 : 0);
    m.on('unit.attack',({target}) => hits.push(target));
    m.rules.register('ai.battleAction',({attacks}) => {
      choices++;
      return {type:'attack',target:attacks[0].unit};
    });
  }});
  const {b,a,d,play} = await board(crossbow);
  const other = {...d,x:2,y:2,idx:2};
  b.units.push(other);
  assert.equal(play({type:'attack',target:d}).miss,true);
  assert.deepEqual(b.getAvailableTargets(a).map(t=>t.unit),[d]);
  assert.equal(b.step().t,d);
  assert.equal(choices,0);
  assert.deepEqual(hits,[d,d]);
  assert.equal(d.hp,82);
  assert.equal(other.hp,100);
});

test('auto crossbows make one target decision while the target survives',async () => {
  let choices = 0;
  await mods.install({id:'aim'}, {register(m) {
    m.rules.register('ai.battleAction',({attacks}) => ({type:'attack',target:attacks[choices++].unit}));
  }});
  const {b,a,d} = await board(crossbow);
  b.units.push({...d,x:2,y:2,idx:2});
  const first = b.step();
  assert.equal(first.type,'attack');
  assert.equal(b.step().t,first.t);
  assert.equal(choices,1);
  assert.equal(b.actionState(a).attacks,2);
});

for (const manual of [true,false]) test('crossbows may retarget after a kill (manual='+manual+')',async () => {
  const {b,a,d,play} = await board(crossbow);
  d.hp = 1;
  // The first target screens a second squad on the same ray.
  d.x = 4;
  const other = {...d,x:5,idx:2,hp:100};
  b.units.push(other);
  assert.equal((manual ? play({type:'attack',target:d}) : b.step()).kill,true);
  assert.deepEqual(b.getAvailableMoves(a),[]);
  assert.deepEqual(b.getAvailableTargets(a),[{unit:other,ranged:true}]);
  if (manual) {
    assert.equal(b.step(true).type,'control');
    b.cancelChoice();
    assert.equal(b.actionState(a).actionsLeft,1);
  }
  assert.equal((manual ? play({type:'attack',target:other}) : b.step()).t,other);
  assert.equal(b.queue.length,0);
});

test('a crossbow that defeats the enemy commander cannot fire after battle ends',async () => {
  const {b,a,play} = await board(crossbow);
  const general = b.gen('d');
  Object.assign(general,{x:2,y:2,hp:1});
  b.side.d.hp = 1;
  b.side.d.eq.def = 0;
  assert.equal(play({type:'attack',target:general}).dmg,1);
  assert.ok(b.over);
  assert.equal(b.step(true),null);
  assert.equal(b.actionState(a).attacks,1);
});

test('no second prompt if the last target dies, or a living target is no longer in range',async () => {
  const {b,a,d,play} = await board(crossbow);
  const other = {...d,x:2,y:2,idx:2};
  b.units.push(other);
  play({type:'attack',target:d});
  d.x = 7;
  assert.deepEqual(b.getAvailableTargets(a),[]);
  assert.equal(b.step(true).type,'idle');
  assert.equal(other.hp,100);
  b.buildQueue();
  b.queue = [a];
  other.hp = 1;
  assert.equal(play({type:'attack',target:other}).kill,true);
  assert.equal(b.step(true).type,'idle');
  assert.equal(b.queue.length,0);
});

test('a lethal melee counter ends a crossbow volley',async () => {
  await mods.install({id:'counter'},{register(m) {
    m.rules.register('unit.counterAttack',()=>true);
  }});
  const {b,a,d,play} = await board(crossbow);
  d.x = 3;
  a.hp = 1;
  b.side.d.F = 40;
  b.side.d.tp = 0;
  assert.equal(play({type:'attack',target:d}).counter.kill,true);
  assert.equal(b.step(true).type,'round');
});

test('mounted archers have two actions and can move before or after shooting',async () => {
  const {b,a,d,play} = await board(horsebow);
  b.side.a.fx.xbow = 2;
  assert.equal(b.attackRange(a),3);
  assert.equal(b.queue.length,2);
  assert.equal(play({type:'move',x:3,y:4}).type,'move');
  assert.equal(b.step().dmg,24);
  assert.equal(b.queue.length,0);
  b.buildQueue();
  b.queue = b.queue.filter(u=>u===a);
  assert.equal(play({type:'attack',target:d}).dmg,24);
  assert.equal(b.actionState(a).rangedLeft,0);
  assert.equal(b.actionState(a).meleeLeft,1);
  assert.deepEqual(b.getAvailableTargets(a),[]);
  assert.equal(b.pickTarget(a,'advance'),null);
  assert.equal(play({type:'move',x:2,y:4}).type,'move');
  assert.equal(b.queue.length,0);
});

test('mounted archers can follow a shot with melee, or fight twice in melee',async () => {
  const {b,a,d,play} = await board(horsebow);
  const other = {...d,x:2,y:3,idx:2};
  b.units.push(other);
  assert.equal(play({type:'attack',target:d}).dmg,24);
  assert.deepEqual(b.getAvailableTargets(a),[{unit:other,ranged:false}]);
  assert.equal(b.step().dmg,40);
  assert.equal(b.queue.length,0);
  b.buildQueue();
  b.queue = b.queue.filter(u=>u===a);
  other.hp = 100;
  for (let i=0;i<2;i++) assert.equal(play({type:'attack',target:other}).dmg,40);
  assert.equal(b.actionState(a).melee,2);
  assert.equal(b.queue.length,0);
});

test('extra cavalry movement does not add a second ranged attack, even on a miss',async () => {
  await mods.install({id:'rider'}, {register(m) {
    m.rules.register('unit.actionLimits',({previous}) => ({...previous,extraMoves:1}),{kinds:['cav']});
    m.modify('unit.hitChance',()=>0);
  }});
  const {b,a,d,play} = await board(horsebow);
  assert.equal(b.actionState(a).movesLeft,3);
  assert.equal(b.step().miss,true);
  assert.equal(b.actionState(a).rangedLeft,0);
  assert.equal(b.actionState(a).meleeLeft,1);
  assert.equal(b.pickTarget(a,'advance'),null);
  assert.equal(play({type:'attack',target:d}).type,'idle');
  assert.equal(b.step().type,'move');
  assert.equal(b.queue.length,0);
});

test('fast resolution accounts for the second crossbow attack without playing tactical rounds',async () => {
  const {g} = await board(crossbow);
  const w = {att:{ids:[38]},def:{ids:[0]}};
  assert.deepEqual(autoStrengths(g,w),{att:10,def:10});
});
