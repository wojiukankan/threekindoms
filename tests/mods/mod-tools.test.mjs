import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Runtime } from '../../engine/mod/runtime.js';
import { discover, loadPlugins } from '../../engine/mod/loader.js';

test('create, check, index and play a mod without touching the project catalog', async t => {
  const root = mkdtempSync(join(tmpdir(),'hd2d-'));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const file = path => join(root,'mods',path);
  mkdirSync(file(''));
  for (const path of ['tools/mods/create_mod.mjs','tools/mods/check_mod.mjs','engine/mod/vendor/zip.js']) {
    const dest = join(root,path);
    mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(new URL('../../'+path,import.meta.url),dest);
  }
  const run = (tool,...args) => spawnSync(process.execPath,['tools/mods/'+tool+'_mod.mjs',...args],{cwd:root,encoding:'utf8'});
  const ok = result => assert.equal(result.status,0,result.stderr);
  const json = path => JSON.parse(readFileSync(file(path)));
  const write = (path,data) => writeFileSync(file(path),JSON.stringify(data));
  ok(run('create','z-mod','次数'));
  assert.notEqual(run('create','z-mod').status,0);
  assert.notEqual(run('create','../oops').status,0);
  assert.equal(json('z-mod/locales/strings.json')['zh-Hans'].name,'次数');
  ok(run('check','z-mod'));
  ok(run('check','--all','--index'));
  ok(run('create','a-mod'));
  ok(run('check','--all','--index'));
  assert.deepEqual(json('plugins.json'),['z-mod','a-mod']);

  const runtime = new Runtime(), catalog = await discover(runtime,url => json(url.pathname.split('/mods/').pop()));
  await loadPlugins(catalog,{'z-mod':{enabled:true}},runtime,url => import(pathToFileURL(file(url.pathname.split('/mods/').pop()))));
  const g = {};
  runtime.start(g,false);
  const [{plugin,value}] = runtime.entries('menu:faction');
  const open = () => value.onClick({...runtime.context(plugin,g),ui:{dialog:({text})=>text}});
  assert.match(open(),/1/);
  runtime.start(g,true);
  assert.match(open(),/2/);

  const meta = json('a-mod/mod.json');
  write('a-mod/mod.json',{...meta,dependencies:['missing']});
  assert.match(run('check','a-mod').stderr,/missing/);
  write('a-mod/mod.json',{...meta,dependencies:['z-mod']});
  write('z-mod/mod.json',{...json('z-mod/mod.json'),dependencies:['a-mod']});
  assert.match(run('check','--all').stderr,/循环/);
  ok(run('create','next'));
  write('a-mod/mod.json',meta);
  writeFileSync(file('a-mod/main.js'),'export function register(');
  assert.notEqual(run('check','--all','--index').status,0);
  assert.deepEqual(json('plugins.json'),['z-mod','a-mod']);
});
