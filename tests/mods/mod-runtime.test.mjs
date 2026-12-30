import test from 'node:test';
import assert from 'node:assert/strict';
import { Runtime } from '../../engine/mod/runtime.js';
import { discover, loadPlugins } from '../../engine/mod/loader.js';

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

import { plan } from '../../engine/mod/order.js';
test('dependencies precede priority, async handlers run in order, modifiers compose', async () => {
  const r = new Runtime(), log = [];
  const { ordered, unresolved } = plan([
    { id:'b', dependencies:['a'], priority:1 }, { id:'a' }, { id:'c', dependencies:['c'] },
  ].map(p => ({ ...p, enabledByDefault:true })), {});
  assert.equal(unresolved[0].id, 'c');
  for (const p of ordered) await r.install(p, { register(m) {
    m.modify('x', v => m.id === 'a' ? v + 1 : v * 2);
    m.on('tick', async () => { await Promise.resolve(); log.push(m.id); });
    m.on('done', () => log.push('!' + m.id));
  } });
  assert.equal(r.modify('x', {}, 2), 6);
  await r.sequence('tick', {});
  r.emit('done', {});
  assert.deepEqual(log, ['a','b','!a','!b']);
});

test('nested official paths preserve catalog order and short preference keys', async () => {
  const r = new Runtime();
  const list = await discover(r, async url => {
    if (url.pathname.endsWith('plugins.json')) return ['official/example','regular'];
    if (url.pathname.includes('/official/')) await new Promise(resolve => setTimeout(resolve, 5));
    return { entry:'main.js' };
  });
  assert.deepEqual(list.map(m => [m.id,m.official]), [['example',true],['regular',false]]);
  assert.match(list[0].base.pathname, /mods\/official\/example\/$/);
});

test('rule chains preserve false/null, accept replacements and read legacy snapshots without rewriting', async () => {
  const r = new Runtime(), game = { optional:true };
  await r.install({ id:'one', storage:'record' }, { register(m) {
    m.rules.toggle('enabled', ({secrets}) => !secrets.optional);
    m.rules.register('strategy', () => null);
  } });
  await r.install({ id:'two', storage:'record' }, { register(m) {
    m.rules.register('strategy', ({previous}) => previous === null ? 'custom' : undefined);
  } });
  r.start(game, true);
  assert.equal(r.rule('enabled', game, true), false);
  assert.equal(r.rule('strategy', game, 'base'), 'custom');
  assert.deepEqual(game, { optional:true });
  r.dispose();
  assert.equal(r.rule('enabled', game, true), true);
});
