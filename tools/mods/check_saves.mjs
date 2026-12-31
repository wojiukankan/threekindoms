// Compare records against an extracted baseline without touching a browser profile.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as current from '../../engine/core/game/game.js';
import { readBase } from '../database/read_base.mjs';
import { mergePack,readPack } from '../../engine/core/entity/pack.js';

const previous = await import(pathToFileURL(resolve(process.argv[2],'engine/core/game/game.js')));
const store = new Map();
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:key=>store.get(key)??null,
  setItem:(key,value)=>store.set(key,String(value)),
  removeItem:key=>store.delete(key),
}});
const base = await readBase();
const {pack,errors} = await readPack('sample-cities',async path=>{
  try { return JSON.parse(readFileSync(path)); }
  catch (error) { if (error.code!=="ENOENT") throw error; }
});
assert.deepEqual(errors,[]);
const extra = mergePack(base,pack);
assert.deepEqual(extra.errors,[]);
for (const opening of [base,extra.data]) {
  previous.setData(structuredClone(opening));
  current.setData(structuredClone(opening));
  for (let id=0;id<7;id++) for (let level=0;level<3;level++) {
    const old = previous.newGame(id,level,190);
    assert.deepEqual(old,current.newGame(id,level,190));
    Object.assign(old,{year:196,month:5,noStudy:true,warlike:true,visits:{7:2},warlikeFought:[1,2],preferLost:[3]});
    old.cities[2].gold=657;
    old.officers[23].hp=18;
    assert.ok(previous.save(old,1));
    const loaded = current.load(1);
    assert.ok(loaded);
    assert.deepEqual(loaded,previous.load(1));
    assert.ok(current.save(loaded,2));
    assert.deepEqual(previous.load(2),current.load(2));
    for (const version of [previous,current]) {
      version.saveAuto(loaded);
      assert.ok(previous.loadAuto());
      assert.deepEqual(current.loadAuto(),previous.loadAuto());
    }
  }
  console.log(opening.pack?.id??'vanilla', '21 campaigns, manual and automatic save round trips passed');
}
