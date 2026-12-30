import test from 'node:test';
import assert from 'node:assert/strict';
import { Runtime } from '../src/mod/runtime.js';
import { discover, loadPlugins } from '../src/mod/loader.js';

test('load only enabled modules, dispose on reload and avoid duplicate registrations', async () => {
  const r = new Runtime(), log = [];
  const catalog = await discover(r, url => url.pathname.endsWith('plugins.json') ? ['a','b'] : { entry: 'main.js' });
  const load = () => ({ register(mod) {
    mod.register('example', mod.id);
    mod.lifecycle({ new: () => log.push(mod.id), dispose: () => log.push('-' + mod.id) });
  } });
  await loadPlugins(catalog, { a: { enabled: true } }, r, load);
  r.notify('new', {});
  await loadPlugins(catalog, { a: { enabled: true }, b: { enabled: true } }, r, load);
  r.notify('new', {});
  assert.deepEqual(log, ['a','-a','a','b']);
  assert.equal(r.entries('example').length, 2);
});
