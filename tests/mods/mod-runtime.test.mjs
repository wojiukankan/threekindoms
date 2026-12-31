import test from 'node:test';
import assert from 'node:assert/strict';
import { Runtime } from '../../engine/mod/runtime.js';
import { discover, loadPlugins } from '../../engine/mod/loader.js';

test('load only enabled modules, dispose on reload and avoid duplicate registrations', async () => {
  const r = new Runtime(), log = [];
  const catalog = await discover(r, url => url.pathname.endsWith('index.json') ? ['examples'] :
    url.pathname.endsWith('bundle.json') ? {id:'examples',version:'1',gameplay:['a','b']} : { entry:'main.js' });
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
    if (url.pathname.endsWith('index.json')) return ['vanilla','other'];
    if (url.pathname.endsWith('bundle.json')) return {id:'demo',version:1,gameplay:[url.pathname.includes('/vanilla/')?'example':'regular']};
    if (url.pathname.includes('/vanilla/')) await new Promise(resolve => setTimeout(resolve, 5));
    return { entry:'main.js' };
  });
  assert.deepEqual(list.map(m => [m.id,m.official]), [['example',true],['regular',false]]);
  assert.match(list[0].base.pathname, /mods\/vanilla\/gameplay\/example\/$/);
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

test('priorities are stable per hook, providers use their own state and empty hooks build no context', async () => {
  const r = new Runtime(), g = {}, log = [];
  let calls = 0;
  r.services.actions = () => { calls++; };
  r.emit('missing',g);
  assert.equal(r.modify('missing',g,10),10);
  assert.equal(calls,0);
  for (const [id,priority] of [['last',20],['first',-1],['second',-1]]) {
    await r.install({id},{register(m) {
      m.on('city.work', ctx => log.push([id,ctx.cityId,ctx.governor,ctx.faction]), {priority});
      m.modify('x', v => id === 'last' ? v*2 : v+1, {priority});
      m.rules.register('pick', ctx => ctx.previous + id,{priority});
      m.providers.register('items',ctx => ctx.state.get('id'),{priority});
    }});
  }
  r.start(g,false);
  for (const id of r.plugins.keys()) g.mods[id].data.id = id;
  assert.equal(r.has('city.*'),true);
  r.emit('city.work',g,{city:{id:0,officers:[0],faction:1}});
  assert.deepEqual(log,['first','second','last'].map(id=>[id,0,0,1]));
  assert.equal(r.modify('x',g,3),10);
  assert.equal(r.rule('pick',g,''),'firstsecondlast');
  assert.deepEqual(r.provide('items',g),['first','second','last']);
  r.dispose();
  assert.equal(r.has('city.work'),false);
});
