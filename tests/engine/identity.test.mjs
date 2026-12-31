import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import { readBase } from '../../tools/database/read_base.mjs';

test('IDs survive input order, empty slots, appended heroes and temporary duplicates',async()=>{
  const d=await readBase();
  G.setData(d);
  assert.equal(G.entityId('officers','zhuge_liang'),109);
  assert.equal(G.entityKey('equipment',0),'short_sword');
  d.factions.push({id:7,placeholder:true},{id:8,key:'extra'});
  assert.equal(G.entity('factions',7),undefined);
  assert.equal(G.entityId('factions','extra'),8);
  d.officers.push({id:237,key:'new'},{id:238,key:'new',clone:true});
  assert.equal(G.entityId('officers','new'),237);
  assert.equal(G.entityKey('officers',238),undefined);
  d.officers.reverse();
  assert.equal(G.entityId('officers','zhuge_liang'),109);
  assert.equal(G.entity('officers',238).clone,true);
  assert.equal(G.entityId('cities','missing'),undefined);
});
