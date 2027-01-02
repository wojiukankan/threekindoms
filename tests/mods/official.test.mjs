import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Runtime } from '../../engine/mod/runtime.js';
import { discover, loadPlugins } from '../../engine/mod/loader.js';

const runtime = new Runtime();
const catalog = await discover(runtime, url => JSON.parse(readFileSync(url)));
const flags = ['ageless','noWarDeath','sangu','warlike','noStudy','freeSave'];

test('default catalog registers original switches, preserves legacy fields and never enables them implicitly', async () => {
  await loadPlugins(catalog, {}, runtime);
  assert.deepEqual(runtime.errors, []);
  const original = catalog.filter(p => p.official);
  assert.equal(original.length, 7);
  for (const p of original) assert.match(p.name, /^tianlin · .+/);
  for (const {value} of runtime.entries('secret')) assert.doesNotMatch(value.name, /^tianlin · /);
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

test('a disabled AI plugin leaves the base policy intact even for an old warlike save', async () => {
  const game = { level:2, warlike:true, warlikeFought:[7] };
  const base = { extraPoints:0 };
  await loadPlugins(catalog, { 'warlike-ai':{ enabled:false } }, runtime);
  assert.equal(runtime.rule('ai.policy', game, base), base);
  await loadPlugins(catalog, {}, runtime);
  assert.equal(runtime.rule('ai.policy', game, base).extraPoints, 10);
  const toggle = runtime.entries('secret').find(e => e.value.id === 'warlike').value;
  toggle.change(game, false);
  assert.equal(game.warlikeFought, undefined);
});

test('AI simulation matches the per-target strategy XP baseline for all rulers, difficulties and both switch values', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const script = fileURLToPath(new URL('../../tools/simulation/sim_warlike.mjs', import.meta.url));
  const actual = execFileSync(process.execPath, [script,'stats','1'], { encoding:'utf8' });
  assert.equal(actual, readFileSync(new URL('../fixtures/official-ai-baseline.txt', import.meta.url), 'utf8'));
});
