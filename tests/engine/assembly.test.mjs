import test from 'node:test';
import assert from 'node:assert/strict';
import { readContent } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { readFileSync } from 'node:fs';

test('browser, editor and Node agree across base → pack → base',async t=>{
  t.mock.method(globalThis,'fetch',async path=>({json:()=>JSON.parse(readFileSync(path))}));
  await G.loadData();
  const data=structuredClone(G.data());
  const fetchJson=async path=>{
    try{return JSON.parse(readFileSync(path));}catch(e){if(e.code!=='ENOENT')throw e;}
  };
  assert.deepEqual(await G.usePack('sample-cities',{fetchJson}),[]);
  const node=await readContent({pack:'sample-cities'});
  assert.deepEqual(G.data(),node.data);
  assert.equal(G.data().cities.length,32);
  assert.deepEqual(G.contentSource(),node.source);
  G.data().officers.push({clone:true});
  await G.usePack('none');
  assert.deepEqual(G.data(),data);
  assert.equal(G.contentSource().pack,null);
});
