import test from 'node:test';
import assert from 'node:assert/strict';
import {readBase} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {suspend,peekSuspend,takeSuspend} from '../../engine/core/save/suspend.js';

const d=await readBase(),store=new Map();
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
}});
const source=scenario=>({scenario,version:'1.0',map:{id:'main',version:'2.2'},ruleset:{id:'vanilla',version:'1.1'}});
test('legacy and H10 slots keep their original keys',()=>{
  G.setData(d);
  const g=G.newGame(1,1,10);
  g.scenario='old/demo';
  assert.ok(G.save(g,1));
  assert.ok(store.has('haou-hd2d-save:1'));
  assert.equal(G.recordSource(G.load(1)).scenario,g.scenario);
  assert.equal(G.storageKeys({pack:{id:'sample-cities'}}).suspend,'haou-hd2d-suspend@sample-cities');
});

test('independent openings keep slots, backups, quick, auto and wars apart',()=>{
  for (const id of ['a/b','a:b']) {
    G.setData(d,source(id));
    const g=G.newGame(1,1,11);
    assert.equal(G.load(1),null);
    assert.equal(g.content.mapping.officers.zhuge_liang,109);
    assert.ok(G.save(g,1));
    assert.ok(G.save(g,1));
    assert.ok(G.saveQuick(g));
    assert.ok(G.saveQuick(g));
    assert.ok(G.saveAuto(g));
    assert.ok(suspend(g,{id},{snapshot:()=>({units:[]})},{side:'att',after:{kind:'att'}}));
    assert.ok(store.has(G.storageKeys().backup(1)));
    assert.ok(store.has(G.storageKeys().quick+':bak'));
  }
  for(const id of ['a/b','a:b']) {
    G.setData(d,{...source(id),version:'1.2'});
    for(const rec of [G.load(1),G.loadAuto(),G.loadQuick(),peekSuspend().g,takeSuspend().g])
      assert.equal(rec.content.scenario,id);
    assert.equal(peekSuspend(),null);
    const imported=G.loadSnapshot(JSON.parse(JSON.stringify(G.load(1))));
    G.setData(d,{...source(id),version:'2.0'});
    assert.equal(G.load(1),null);
    assert.ok(G.save(imported,2));
    assert.equal(G.load(2),null);
    assert.equal(G.load(2,imported).scenario,id);
  }
  G.setData(d);
  assert.equal(G.load(1).scenario,'old/demo');
});
