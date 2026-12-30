// The legacy export remains a reference for tools, old records and the original opening.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../engine/core/game/game.js';
import { withBaseMap } from '../engine/core/entity/pack.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const legacy = () => withBaseMap(read('data/game-data.json'), read('data/base-map.json'));

test('default opening matches the legacy export for every ruler and level', async t => {
  G.setData(legacy());
  const openings = [];
  for (const { id } of G.data().factions) for (const level of [0, 1, 2]) {
    openings.push(G.newGame(id, level, 0x189));
  }
  t.mock.method(globalThis, 'fetch', async path => ({ json: () => read(path) }));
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
