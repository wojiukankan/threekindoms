import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as rules from '../../engine/core/rules.js';
import * as G from '../../engine/core/game/game.js';
import { mods } from '../../engine/mod/runtime.js';
import { discover, loadPlugins } from '../../engine/mod/loader.js';
import { readBase } from '../../tools/database/read_base.mjs';

const read = url => JSON.parse(readFileSync(url));

test('vanilla supplies every rule through the existing engine entry points', async () => {
  const file = new URL('../../mods/vanilla/rulesets/vanilla/mod.json', import.meta.url);
  const meta = read(file);
  assert.equal(meta.type, 'ruleset');
  const vanilla = await import(new URL(meta.entry, file));
  assert.deepEqual(Object.keys(rules), Object.keys(vanilla));
  const api = { ...G };
  for (const path of ['game/batch', 'battle/field', 'battle/warcore', 'battle/skirmish',
    'battle/tactical', 'turn/ai', 'turn/ahuinan', 'random/origrng']) {
    Object.assign(api, await import('../../engine/core/' + path + '.js'));
  }
  for (const [key, value] of Object.entries(vanilla)) assert.equal(api[key], value, key);
  for (const key of ['setData', 'loadData', 'save', 'load', 'upgrade']) assert.ok(!(key in vanilla));
});

test('reloading optional plugins preserves vanilla and the original record layout', async t => {
  t.after(() => mods.dispose());
  G.setData(await readBase());
  const g = G.newGame(4, 1, 7);
  const catalog = await discover(mods, read);
  assert.ok(!catalog.some(p => p.id === 'vanilla'));
  const record = { ...g, noStudy: true };
  const saved = JSON.stringify(record);
  assert.equal(G.studyAllowed(record), true);
  await loadPlugins(catalog.filter(p => p.official));
  mods.start(record, true);
  assert.equal(G.studyAllowed(record), false);
  assert.equal(JSON.stringify(record), saved);
  await loadPlugins([]);
  assert.equal(G.studyAllowed(record), true);
  assert.deepEqual(G.newGame(4, 1, 7), g);
});
