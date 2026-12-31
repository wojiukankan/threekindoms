import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unpack } from '../../engine/mod/archive.js';
import { overlay, packReader } from '../../engine/mod/library.js';
import { zipOf } from '../shared/zip.mjs';
import { readOpening } from '../../tools/database/read_base.mjs';
import { readPack, mergePack } from '../../engine/core/entity/pack.js';

test('a local data pack uses only its own JSON files and remains distinct from scripts', async () => {
  const base = (await readOpening()).data;
  const files = Object.fromEntries(['pack.json','cities.json','roads.json','locales/zh-Hans.json','locales/en.json']
    .map(path => ['packs/sample-cities/'+path,readFileSync('mods/sample-cities/packs/sample-cities/'+path)]));
  files['bundle.json']=Buffer.from(JSON.stringify({id:'demo',version:'1',packs:['sample-cities']}));
  const [pack] = unpack(zipOf(files)).items;
  assert.equal(pack.name,'加城样例');
  assert.equal(pack.load,undefined);
  const fetchJson = packReader([pack])(pack.id);
  const loaded = await readPack(pack.id,fetchJson);
  assert.deepEqual(loaded.errors,[]);
  const merged = mergePack(base,loaded.pack);
  assert.deepEqual(merged.errors,[]);
  assert.equal(merged.data.cities.length,32);
});

test('same id replaces one entry and bad archives do not create a plugin', () => {
  const id='demo', installed={id,version:'2'};
  assert.deepEqual(overlay([{id,version:'1'}],[installed]),[installed]);
  assert.throws(() => unpack(zipOf({'mod.json':Buffer.from('{}')})));
  assert.throws(() => unpack(Buffer.from('not a zip')));
});
