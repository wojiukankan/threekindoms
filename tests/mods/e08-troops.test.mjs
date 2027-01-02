import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical, GW, GH } from '../../engine/core/battle/tactical.js';
import { squadLook, troopLookRequests } from '../../engine/renderer/tactical/troop-looks.js';
import { skirmish } from '../../engine/core/battle/skirmish.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => mods.dispose());

async function setup(register, soldiers = 100) {
  await mods.install({ id:'test', version:'1' }, { register });
  const game = G.newGame(4,1,42);
  mods.start(game,false);
  for (const id of [0,38]) Object.assign(game.officers[id], { soldiers, level:8, war:90, army:'plain' });
  return game;
}

function field(game, terrain = 2) {
  const b = new Tactical(game,0,38,terrain,G.rng(game),{ human:'a' });
  b.side.a.F = b.side.d.F = 20;
  b.map = Array.from({ length:GH }, () => Array(GW).fill(0));
  b.deploy();
  const a = b.units.find(u => u.side === 'a' && u.idx === 1);
  const d = b.units.find(u => u.side === 'd' && u.idx === 1);
  Object.assign(a,{ x:2, y:4 });
  Object.assign(d,{ x:7, y:4 });
  return { b,a,d };
}

test('troop registry supports variants in the same formation, action counts, castle deployment and fallback', async () => {
  const g = await setup(m => {
    const rider = m.troops.register({id:'rider',base:'cav',name:'Rider',appearance:'steppe',actions:3,
      upkeep:1.5,abilities:['test/charge']});
    const guard = m.troops.register({id:'guard',base:'cav',appearance:'inf'});
    const bad = m.troops.register({id:'ghost',base:'gen'});
    m.rules.register('battle.composition',({ side }) => side === 'a' ? [rider,guard,bad,'missing/key'] : [guard]);
    m.modify('unit.actionCount',(n,{ unit }) => unit.troop === guard ? n-1 : n);
  },400);
  assert.deepEqual(G.troopTypes().map(p => p.key), ['inf','arc','cav','test/rider','test/guard']);
  const info = G.troopInfo('test/rider');
  assert.deepEqual([info.key,info.name,info.appearance,info.upkeep,info.abilities],
    ['test/rider','Rider','steppe',1.5,['test/charge']]);
  assert.equal(G.troopInfo('test/guard').appearance,'soldier');
  assert.equal(G.troopInfo('test/guard').upkeep,1);
  assert.equal(G.troopInfo('test/ghost'),undefined);
  assert.ok(G.canDowngradeTroop('test/rider','arc'));
  assert.ok(!G.canDowngradeTroop('inf','test/rider'));
  const { b } = field(g,5);
  for (const side of ['a','d']) {
    const line = b.units.filter(u => u.side === side);
    assert.equal(line[0].troop,'gen');
    assert.deepEqual(line.slice(1).map(u => u.troop),G.troopComposition(g,b.side[side].id,{ side,terrain:5 }));
    assert.equal(line[1].kind,'cav');
    assert.equal(b.queue.filter(u => u === line[1]).length,side === 'a' ? 3 : 1);
  }
  assert.deepEqual(b.units.filter(u => u.side === 'a').map(u => u.troop),['gen','test/rider','test/guard','arc','arc']);
  assert.equal(new Set(b.units.map(u => u.x + ',' + u.y)).size,b.units.length);
  assert.deepEqual(mods.errors,[]);
  mods.dispose();
  assert.equal(G.troopInfo('test/rider'),undefined);
  assert.deepEqual(G.troopTypes().map(p => p.key),['inf','arc','cav']);
});

test('custom range, strong crossbows, obstructions and unit.attackRange agree for player and computer', async () => {
  const g = await setup(m => {
    const long = m.troops.register({id:'long',base:'arc',range:5});
    const sling = m.troops.register({id:'sling',base:'inf',range:4});
    m.rules.register('battle.composition',({ side }) => [side === 'a' ? long : sling]);
    m.modify('unit.attackRange',(n,{ unit }) => n + (unit.troop === sling ? 1 : 0));
  });
  const { b,a,d } = field(g);
  const seed = g.seed;
  const both = (u, foe, ranged) => {
    const manual = b.getAvailableTargets(u).find(p => p.unit === foe);
    assert.equal(manual?.ranged,ranged);
    assert.equal(b.pickTarget(u,'advance')?.ranged,ranged);
  };
  both(a,d,true);
  both(d,a,true);
  assert.equal(g.seed,seed);
  d.x = 9;
  both(a,d,undefined);
  b.side.a.fx.xbow = 1;
  both(a,d,true);
  b.side.d.fx.xbow = 1;
  both(d,a,undefined);
  b.map[4][3] = 1;
  both(a,d,undefined);
  b.map[4][3] = 0;
  d.x = 3;
  both(a,d,false);
  assert.deepEqual(mods.errors,[]);
});

test('custom terrain and unit.canMove govern both manual and AI steps while occupied cells remain occupied', async () => {
  const g = await setup(m => {
    const walker = m.troops.register({id:'walker',base:'inf',terrain:[0,2]});
    m.rules.register('battle.composition',({ side }) => side === 'a' ? [walker] : undefined);
    m.rules.register('unit.canMove',({ terrain, unit, previous }) => unit.troop === walker && terrain === 3 || previous);
  });
  const { b,a,d } = field(g);
  b.map[4][3] = 2;
  b.map[4][4] = 3;
  b.map[4][6] = 2;
  assert.ok(!b.passable(d,6,4));
  assert.ok(!b.passable(a,-1,4));
  assert.ok(b.getAvailableMoves(a).some(([x,y]) => x === 3 && y === 4));
  b.queue = [a]; b.step(true);
  assert.equal(b.perform({ type:'move', x:3, y:4 }).type,'move');
  assert.equal(b.act(a).type,'move');
  assert.deepEqual([a.x,a.y],[4,4]);
  assert.ok(!b.passable(d,4,4));
});

test('attack, defense and exact counters are multipliers before battle.damage, with base counters as fallback', async () => {
  const seen = [];
  const g = await setup(m => {
    const guard = m.troops.register({id:'guard',base:'inf',defense:2});
    const rider = m.troops.register({id:'rider',base:'cav',attack:1.5,counter:{inf:1.2,[guard]:2}});
    m.rules.register('battle.composition',({ side }) => [side === 'a' ? rider : guard]);
    for (const key of ['attackPower','defensePower','counterBonus']) {
      m.modify('unit.'+key,(v,{ unit }) => { seen.push([key,v,unit.troop]); return key === 'attackPower' ? v+0.5 : v; });
    }
    m.modify('battle.damage',v => { seen.push(v); return v+1; });
  });
  const { b,a,d } = field(g);
  assert.equal(b.attack(a,d,false).dmg,41);
  assert.deepEqual(seen,[['attackPower',1.5,a.troop],['defensePower',2,d.troop],['counterBonus',2,a.troop],40]);
  d.troop = 'inf';
  assert.equal(b.attack(a,d,false).dmg,49);
  assert.deepEqual(mods.errors,[]);
});

test('invalid defense cannot produce infinite damage and absent definitions do not erase saved slots', async () => {
  const g = await setup(m => {
    m.troops.register({id:'broken',base:'inf',defense:0});
    m.modify('unit.defensePower',() => -1);
  });
  assert.equal(G.troopInfo('test/broken').defense,1);
  G.setTroopComposition(g,0,['test/broken'],'test');
  G.setTroopComposition(g,38,['test/broken'],'test');
  const { b,a,d } = field(g);
  assert.equal(b.attack(a,d,false).dmg,20);
  mods.dispose();
  await mods.install({id:'test',version:'1'},{register() {}});
  mods.start(g,true);
  assert.deepEqual(G.troopComposition(g,0),['arc']);
  assert.deepEqual(g.mods.test.troopCompositions[0],['test/broken']);
});

test('auto tactical and abstract skirmish keep registered troops in the action order', async () => {
  const g = await setup(m => {
    const unit = m.troops.register({id:'heavy',base:'cav',attack:2});
    m.rules.register('battle.composition',() => [unit]);
  });
  const { b } = field(g);
  const result = b.runAuto();
  assert.ok(result.rounds > 0);
  assert.equal(b.side.a.start, result.a.soldiers + result.lossA);
  const simple = skirmish(g,0,38,2,G.rng(g));
  assert.equal(simple.side.a.sq[0].troop, 'test/heavy');
  assert.equal(simple.side.a.sq[0].type, 'cav');
  assert.ok(simple.lossA + simple.lossD > 0);
  assert.deepEqual(mods.errors,[]);
});

test('per-slot appearances override pack looks and fall back to the base if optional strips are absent', async () => {
  const g = await setup(m => {
    const elephant = m.troops.register({id:'elephant',base:'cav',appearance:'elephant'});
    m.rules.register('battle.composition',() => [elephant,'cav']);
  },200);
  const { b } = field(g);
  const wear = { a:{ cavalry:'steppe' } }, looks = { a:'attacker', d:'defender' };
  const requests = troopLookRequests(looks,wear,{});
  assert.deepEqual(requests,['attacker-steppe','attacker-elephant','defender-elephant']);
  const uniforms = sprites => b.units.filter(u => u.kind !== 'gen').map(u => squadLook(u,looks[u.side],wear,sprites));
  const all = Object.fromEntries(requests.map(key => ['troop-'+key,{}]));
  assert.deepEqual(uniforms(all),['elephant','steppe','elephant','cavalry']);
  assert.deepEqual(troopLookRequests(looks,wear,all),[]);
  assert.deepEqual(uniforms({'troop-attacker-steppe':{}}),['steppe','steppe','cavalry','cavalry']);
  assert.deepEqual(uniforms({}),Array(4).fill('cavalry'));
});
