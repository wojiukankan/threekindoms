import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import { Tactical, GW, GH } from '../../engine/core/battle/tactical.js';
import { mods } from '../../engine/mod/runtime.js';
G.setData(JSON.parse(readFileSync(new URL('../../data/game-data.json', import.meta.url))));

function board() {
  const g = G.newGame(4,1,1);
  const t = new Tactical(g, 51, 38, 2, G.rng(g), { human:'a' });
  t.map = Array.from({length:GH}, () => Array(GW).fill(0));
  t.deploy();
  t.units = [t.gen('a'), t.gen('d')];
  Object.assign(t.gen('a'), { x:1,y:1 });
  Object.assign(t.gen('d'), { x:14,y:8 });
  return t;
}

test('controller only handles human slots, cavalry gets two actions', () => {
  const t = board();
  const cav = { side:'a', kind:'cav', idx:1, x:2,y:2,hp:100 };
  t.units.push(cav, { side:'d', kind:'inf', idx:1, x:13,y:2,hp:100 });
  t.buildQueue();
  assert.equal(t.step(true).u.side, 'd');
  assert.equal(t.step(true).type, 'control');
  assert.equal(t.getCurrentUnit(), cav);
  assert.equal(t.perform({ type:'wait' }).type, 'idle');
  assert.equal(t.step(true).u, cav);
  assert.equal(t.perform({ type:'move',x:3,y:2 }).type, 'move');
  assert.equal(cav.x,3);
});

test('selection has no random draws, ranged attack uses damage hook and attack event', async () => {
  const t = board();
  const arc = { side:'a', kind:'arc', idx:1, x:2,y:2,hp:100 };
  const foe = { side:'d', kind:'inf', idx:1, x:7,y:2,hp:100 };
  t.units.push(arc,foe);
  t.queue = [arc]; t.step(true);
  const seed = t.g.seed;
  assert.deepEqual(t.getAvailableTargets(arc), []);
  t.side.a.fx.xbow = 1;
  assert.equal(t.getAvailableTargets(arc)[0].unit, foe);
  assert.equal(seed, t.g.seed);
  const log = [];
  await mods.install({ id:'test' }, { register(m) {
    m.modify('battle.damage', () => 17);
    m.on('unit.attack', ({event}) => log.push(event.dmg));
  } });
  assert.equal(t.perform({ type:'attack',target:foe }).ranged, true);
  assert.deepEqual(log,[17]);
  assert.equal(foe.hp,83);
  mods.dispose();
});

test('bound general cannot move; selecting enemy general starts a duel', () => {
  const t = board();
  t.gen('d').x = 2; t.gen('d').y = 1;
  t.side.d.fx.bind = 1;
  t.queue = [t.gen('a')]; t.step(true);
  assert.deepEqual(t.getAvailableMoves(t.gen('a')), []);
  assert.equal(t.perform({ type:'attack',target:t.gen('d') }).type,'duel');
});

test('formation previews do not emit extra live round events', async () => {
  const t = board(), rounds = [];
  await mods.install({id:'rounds'}, { register(m) {
    m.on('battle.roundStart', ({round}) => rounds.push(round));
  } });
  t.buildQueue(); t.buildQueue();
  assert.deepEqual(rounds, []);
  t.step(true); t.perform({ type:'wait' }); t.step(true);
  assert.deepEqual(rounds, [1]);
  mods.dispose();
});
