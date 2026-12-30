import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Runtime } from '../src/mod/runtime.js';
import { discover, loadPlugins } from '../src/mod/loader.js';

const runtime = new Runtime();
const catalog = await discover(runtime, url => JSON.parse(readFileSync(url)));
const flags = ['ageless','noWarDeath','sangu','warlike','noStudy','freeSave'];

test('default catalog registers original switches, preserves legacy fields and never enables them implicitly', async () => {
  await loadPlugins(catalog, {}, runtime);
  assert.deepEqual(runtime.errors, []);
  assert.deepEqual(runtime.entries('secret').map(e => e.value.id), flags);
  const old = { visits:{ 7:2 }, warlikeFought:[1,2], preferLost:[3], noStudy:true };
  const before = structuredClone(old);
  runtime.start(old, true);
  assert.deepEqual(old, before);
  const game = {};
  runtime.start(game, false);
  assert.deepEqual(game, {});
});

test('disabling one module suppresses only its rule, without deleting a saved switch', async () => {
  const game = { ageless:true, noStudy:true };
  await loadPlugins(catalog, { ageless:{ enabled:false } }, runtime);
  assert.equal(runtime.rule('officer.aging', game, true), true);
  assert.equal(runtime.rule('officer.study', game, true), false);
  await loadPlugins(catalog, { 'no-study':{ enabled:false } }, runtime);
  assert.equal(runtime.rule('officer.aging', game, true), false);
  assert.equal(runtime.rule('officer.study', game, true), true);
  assert.deepEqual(game, { ageless:true, noStudy:true });
});

test('hidden sequence and free recording are independent, setup only touches the capital', async () => {
  await loadPlugins(catalog, {}, runtime);
  const [{ value:bonus }] = runtime.entries('setup:level');
  assert.equal(bonus.level, 0);
  assert.deepEqual(bonus.sequence, Array(3).fill(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']).flat());
  const game = { player:0, factions:[{ city:1 }], cities:[{gold:12},{}], freeSave:true };
  bonus.apply(game);
  assert.equal(game.cities[0].gold, 12);
  assert.equal(game.cities[1].land, 9999);
  assert.equal(runtime.rule('save.consumesBook', game, true), false);
  await loadPlugins(catalog, { 'max-ruler-city':{enabled:false}, 'free-save':{enabled:false} }, runtime);
  assert.equal(runtime.entries('setup:level').length, 0);
  assert.equal(runtime.rule('save.consumesBook', game, true), true);
});
