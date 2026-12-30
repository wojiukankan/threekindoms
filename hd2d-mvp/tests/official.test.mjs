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
