// The legacy export remains a reference for tools, old records and the original opening.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import { withBaseMap } from '../../engine/core/entity/pack.js';
import { readScenario } from '../../engine/core/entity/scenario.js';

import {read} from '../../tools/database/read_base.mjs';
const legacy = () => withBaseMap(read('tools/legacy/game-data.json'), read('maps/vanilla-30/base-map.json'));

test('default opening matches the legacy export for every ruler and level', async t => {
  G.setData(legacy());
  const openings = [];
  for (const { id } of G.data().factions) for (const level of [0, 1, 2]) {
    openings.push(G.newGame(id, level, 0x189));
  }
  t.mock.method(globalThis, 'fetch', async path => ({ json: () => JSON.parse(readFileSync(path)) }));
  await G.loadData();
  for (const old of openings) {
    assert.deepEqual(G.newGame(old.player, old.level, 0x189), old);
    assert.equal(old.version, 2);
    assert.equal(old.year, 189);
    assert.equal(old.month, 0);
    const restored = G.upgrade(JSON.parse(JSON.stringify(old)));
    assert.deepEqual(restored.officers, old.officers);
    assert.deepEqual(restored.cities, old.cities);
    assert.deepEqual(restored.factions, old.factions);
  }
});

test('split database and opening reproduce both legacy files, independent of row order', async () => {
  const { data, map, start } = await readScenario(path => {
    const value = read(path);
    if (/\/(officers|cities)(\/index)?\.json$/.test(path)) value.reverse();
    return value;
  });
  assert.deepEqual(start, { year: 189, month: 0 });
  assert.deepEqual(map, read('maps/vanilla-30/base-map.json'));
  assert.deepEqual(data, read('tools/legacy/game-data.json'));
  assert.equal(JSON.stringify(data), readFileSync(new URL('../../tools/legacy/game-data.json', import.meta.url), 'utf8'));
});

test('game loads split sources, respects opening state and reloads cleanly', async t => {
  let edit = true;
  t.mock.method(globalThis, 'fetch', async path => ({ json() {
    assert.match(path, /^(database|mods)\//);
    const value = JSON.parse(readFileSync(path));
    if (edit && path.endsWith('/scenario.json')) value.start.month = 3;
    if (edit && path === 'mods/vanilla/scenarios/vanilla-189/cities.json') value[0].gold = 987;
    return value;
  } }));
  await G.loadWithPack('?pack=none');
  const g = G.newGame(4, 1, 7);
  assert.equal(g.month, 3);
  assert.equal(g.cities[0].gold, 987);
  edit = false;
  const { start, ...base } = await G.loadData();
  assert.deepEqual(start, { year: 189, month: 0 });
  assert.deepEqual(base, legacy());
});

test('explicit legacy data URLs still load the original pair', async t => {
  t.mock.method(globalThis, 'fetch', async path => ({ json: () => JSON.parse(readFileSync(path)) }));
  assert.deepEqual(await G.loadData('data/game-data.json'), legacy());
});
