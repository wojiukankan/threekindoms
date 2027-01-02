import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical } from '../../engine/core/battle/tactical.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
mods.services.G = G;
afterEach(() => mods.dispose());

function game() {
  const g = G.newGame(4, 1, 42);
  for (const id of [0, 38]) Object.assign(g.officers[id], { level:8, war:80, soldiers:1000 });
  mods.start(g, false);
  return g;
}
const install = (id, register = () => {}) => mods.install({ id, version:'1' }, { register });
const squads = (b, side) => b.units.filter(u => u.side === side && u.kind !== 'gen');

test('base slots match all level and war rows for both sides, including castle archers and partial squads', () => {
  const g = game(), officer = g.officers[0];
  for (const row of G.data().composition) {
    Object.assign(officer, { level:row.level, war:Number(row.war.split('-')[0]) });
    const expected = ['inf','arc','cav'].flatMap(k => Array(row[k]).fill(k));
    const seed = g.seed;
    for (const side of ['a','d']) for (const soldiers of [0,1,99,100,101,501,999,1000]) {
      const base = expected.slice(0, Math.ceil(soldiers / 100));
      assert.deepEqual(G.baseTroopComposition(g, 0, { soldiers, side }), base);
      assert.deepEqual(G.troopComposition(g, officer, { soldiers, side, terrain:5 }),
        base.map(k => side === 'd' && k === 'inf' ? 'arc' : k));
    }
    assert.equal(g.seed, seed);
    assert.equal(officer.soldiers, 1000);
  }
  assert.equal(g.mods, undefined);
});

test('downgrading one slot is optional, preserves the input, and only follows adjacent steps', () => {
  const source = G.baseTroopComposition(game(), 0);
  assert.deepEqual(source, [...Array(4).fill('arc'), ...Array(6).fill('cav')]);
  const archers = G.downgradeTroop(source, 4, 'arc');
  const infantry = G.downgradeTroop(archers, 4, 'inf');
  assert.deepEqual([source[4], archers[4], infantry[4]], ['cav','arc','inf']);
  for (const to of ['inf','gen','unknown']) assert.deepEqual(G.downgradeTroop(source, 4, to), source);
  assert.deepEqual(G.downgradeTroop(archers, 4, 'cav'), archers);
  assert.deepEqual(G.downgradeTroop(infantry, 4, 'arc'), infantry);
});

test('one composition query drives preview, deployment, the queue and both sides without losing troops', async () => {
  const calls = [];
  await install('mix', m => m.rules.register('battle.composition', ctx => {
    const { side, officerId, base, previous, soldiers, formation, castle, terrain } = ctx;
    calls.push({ side, officerId, soldiers, formation, castle, terrain, base });
    previous[0] = side === 'a' ? 'cav' : 'inf';
    previous[1] = 'missing';
    previous.push('cav');
    return previous;
  }));
  const g = game();
  Object.assign(g.officers[38], { level:1, soldiers:201 });
  g.officers[0].soldiers = 1203;
  const b = new Tactical(g, 0, 38, 5, G.rng(g), { human:'a' });
  const seed = g.seed;
  b.deploy();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { side:'d', officerId:38, soldiers:201, formation:b.side.d.formation,
    castle:true, terrain:5, base:['arc','arc','arc'] });
  assert.deepEqual(squads(b,'d').map(u => u.kind), ['inf','arc','arc']);
  assert.deepEqual(squads(b,'a').map(u => u.hp), [121,121,121,120,120,120,120,120,120,120]);
  assert.deepEqual([b.troops('a'),b.result().d.soldiers], [1203,201]);
  assert.equal(b.queue.filter(u => u === squads(b,'a')[0]).length, 2);
  for (const side of ['a','d']) {
    const keys = G.troopComposition(g,b.side[side].id,{ side, terrain:5 });
    assert.deepEqual(squads(b,side).map(u => u.kind),keys);
  }
  b.units = [];
  b.deploy();
  assert.equal(b.troops('a'),1203);
  assert.equal(g.seed,seed);
  assert.deepEqual(mods.errors,[]);
});

test('officer provider writes isolated templates, fires once per change and survives save, disable and re-enable', async ctx => {
  const store = new Map(), events = [];
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    getItem:key => store.get(key) ?? null, setItem:(key,value) => store.set(key,value),
  } });
  ctx.after(() => delete globalThis.localStorage);
  await install('first', m => {
    m.ui.officer.composition(({ base, composition, setComposition }) => ({ base, composition, setComposition }));
    m.on('officer.compositionChanged', ({ officerId, modId, previous, composition }) => {
      events.push([officerId, modId, previous, composition.slice()]);
      composition[0] = 'cav';
    });
  });
  await install('last');
  const g = game(), officer = g.officers[0];
  const [panel] = mods.provide('officer.composition',g,{officer, live:{soldiers:101}});
  assert.deepEqual(panel.base,['arc','arc']);
  assert.deepEqual(panel.composition,panel.base);
  const slots = ['inf',null,'cav'];
  assert.equal(panel.setComposition(slots),true);
  assert.equal(panel.setComposition(slots),false);
  slots[0] = 'cav';
  assert.deepEqual(events,[[0,'first',[],['inf',null,'cav']]]);
  assert.deepEqual(G.troopComposition(g,0).slice(0,3),['inf','arc','cav']);
  assert.ok(G.setTroopComposition(g,0,[null,'inf'], 'last'));
  assert.deepEqual(G.troopComposition(g,0).slice(0,3),['inf','inf','cav']);
  assert.ok(G.save(g,1));
  mods.dispose();
  const saved = G.load(1);
  mods.start(saved,true);
  assert.deepEqual(G.troopComposition(saved,0),G.baseTroopComposition(saved,0));
  await install('first');
  mods.start(saved,true);
  assert.deepEqual(G.troopComposition(saved,0).slice(0,3),['inf','arc','cav']);
  assert.ok(G.setTroopComposition(saved,0,null,'first'));
  assert.deepEqual(G.troopComposition(saved,0),G.baseTroopComposition(saved,0));
  assert.deepEqual(mods.errors,[]);
});

test('composition distinguishes explicit defaults, precedence and inactive slots from the full editable template', async () => {
  let source;
  await install('first', m => {
    m.ui.officer.composition(({template}) => template);
    m.rules.register('battle.composition', ({saved,previous}) => {
      source = saved;
      return previous.map((key,i) => saved[i] ? key : 'cav');
    });
  });
  await install('last');
  const g = game(), officer = g.officers[0];
  officer.soldiers = 301;
  const slots = ['arc','inf',null,null,'absent/type','inf'];
  G.setTroopComposition(g,0,slots,'first');
  G.setTroopComposition(g,0,[null,'arc','unknown'],'last');
  assert.deepEqual(G.troopComposition(g,0), ['arc','arc','cav','cav']);
  assert.deepEqual(source,[{troop:'arc',modId:'first'},{troop:'arc',modId:'last'},null,null]);
  source[0].troop = 'cav';
  const [template] = mods.provide('officer.composition',g,{officer});
  assert.deepEqual(template, slots);
  template.pop();
  assert.deepEqual(G.savedTroopComposition(g,officer,'first'), slots);
  officer.soldiers = 600;
  assert.deepEqual(G.troopComposition(g,0).slice(4), ['cav','inf']);
  assert.deepEqual(source.slice(4), [null,{troop:'inf',modId:'first'}]);
  assert.deepEqual(mods.errors,[]);
});
