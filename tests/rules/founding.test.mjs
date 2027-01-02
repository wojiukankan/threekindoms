import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import { foundingChoices, startFaction } from '../../mods/wojiukankan/gameplay/founding/opening.js';
import { readContent } from '../../tools/database/read_base.mjs';

test('founding lists only vacant cities and free officers available by the start year', async () => {
  const { data } = await readContent({});
  const { cities, officers } = foundingChoices(data, G);
  assert.equal(cities.length, 11);
  assert.equal(officers.length, 23);
  assert.ok(cities.every(c => c.faction === G.NONE && !c.officers.length));
  assert.ok(officers.every(o => o.year <= 189 && data.search_table[o.city].includes(o.id)));
  const later = foundingChoices({ ...data, start: {year: 200} }, G);
  assert.ok(later.officers.length > officers.length);
  assert.ok(later.officers.every(o => o.appear === 'search_city' && o.death >= 200));
});

for (const scenario of [undefined, 'japan-sengoku-1600']) {
  test('founding preserves other houses and restores a custom retainer on a cold load ' + (scenario ?? 'vanilla'), async () => {
    const { data, source } = await readContent({scenario});
    G.setData(data, source);
    const { cities, officers } = foundingChoices(data, G);
    const city = cities[0].id, ruler = officers[0].id;
    const extra = { name:'秋水', war:82, int:68, virtue:74, hp:56, art:39 };
    const base = G.newGame(1, 1, 123);
    let g;
    startFaction(G, data, (player, configure) => {
      g = G.newGame(player, 1, 123, undefined, configure);
    }, {city, ruler, officers:[extra]});
    const id = base.officers.length;
    assert.deepEqual(g.cities[city].officers, [ruler, id]);
    assert.equal(g.officers[ruler].status, G.SERVING);
    assert.equal(g.officers[ruler].loc, city);
    assert.equal(g.factions[g.player].ai, false);
    assert.deepEqual(g.cities.filter(c => c.id !== city), base.cities.filter(c => c.id !== city));
    assert.deepEqual(g.realm.turnOrder, [g.player, ...(base.realm?.turnOrder ?? data.rules.turn_orders[base.order])]);
    assert.deepEqual(G.newGame(1, 1, 123), base);
    const fresh = await readContent({scenario});
    G.setData(fresh.data, fresh.source);
    const loaded = G.loadSnapshot(JSON.parse(JSON.stringify(g)), { quick:true });
    assert.equal(G.name(id), extra.name);
    assert.equal(G.artOf(id), extra.art);
    assert.equal(loaded.officers[id].war, extra.war);
    assert.equal(G.factionOf(loaded,id), loaded.player);
    assert.equal(G.factionName(loaded,loaded.player), G.name(ruler));
  });
}

test('library stores same-name officers independently and never saves campaign progress', async () => {
  const { readLibrary, saveOfficer, deleteOfficer } = await import('../../mods/wojiukankan/gameplay/founding/library.js');
  const values = new Map([['other-setting', 'untouched']]);
  const storage = {
    get length() { return values.size; },
    key: index => [...values.keys()][index],
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const initial = { name:'云起', art:12, war:67, int:88, virtue:75 };
  const a = saveOfficer({ ...initial, soldiers:100 }, storage);
  const b = saveOfficer({ ...initial, art:20 }, storage);
  assert.notEqual(a.key, b.key);
  assert.equal(readLibrary(storage).length, 2);
  assert.ok(!('soldiers' in readLibrary(storage)[0]));
  const edited = saveOfficer({ ...a, name:'云舒', int:90 }, storage);
  deleteOfficer(b, storage);
  assert.deepEqual(readLibrary(storage), [edited]);
  assert.equal(values.get('other-setting'), 'untouched');
});

test('custom traits follow the officer even when founding is off on reload', async t => {
  const { mods } = await import('../../engine/mod/runtime.js');
  const peerless = await import('../../mods/wojiukankan/gameplay/peerless-officers/main.js');
  const { data, source } = await readContent({});
  G.setData(data, source);
  mods.services.G = G;
  t.after(() => mods.dispose());
  await mods.install({id:'peerless-officers'}, peerless);
  const traits = mods.provide('peerless-officers.choices', null).flat();
  assert.equal(new Set(traits.map(x => x.id)).size, 26);
  const { cities, officers } = foundingChoices(data, G);
  const follower = officers[0].id;
  const template = { name:'云起', art:12, artKey:data.officers[12].key, hp:99, war:1, int:99, virtue:81 };
  let game;
  startFaction(G, data, (player, configure) => {
    game = G.newGame(player, 1, 123, undefined, configure);
  }, {city:cities[0].id, ruler:{...template, peerlessTrait:'benevolence'},
    officers:[{...template, name:'秋水', peerlessTrait:'command'}, follower]});
  mods.start(game, false);
  const [ruler, general] = game.clones;
  assert.equal(G.maxHp(game.officers[ruler]), 99);
  assert.equal(G.troopCap(game, general), 1300);
  assert.equal(G.troopCap(game, ruler), 1000);
  assert.equal(G.books(game, game.player), 4);
  game.officers[follower].loyalty = 55;
  await mods.sequence('month.start', game, {});
  assert.equal(game.officers[follower].loyalty, 58);
  const loaded = G.loadSnapshot(JSON.parse(JSON.stringify(game)), {quick:true});
  mods.start(loaded, true);
  assert.equal(G.troopCap(loaded, general), 1300);
  assert.equal(G.data().officers[general].artKey, template.artKey);
  assert.deepEqual(mods.errors, []);
});

test('legacy officers fit the new 280 budget without rewriting the library', async () => {
  const { readLibrary } = await import('../../mods/wojiukankan/gameplay/founding/library.js');
  const raw = JSON.stringify({name:'旧将', art:0, war:100, int:100, virtue:100, hp:100});
  const [o] = readLibrary({ length:1, key:() => 'hd2d-founding-officer-v1:old', getItem:() => raw });
  assert.deepEqual([o.war,o.int,o.virtue,o.hp,o.adjusted], [70,70,70,70,true]);
});
