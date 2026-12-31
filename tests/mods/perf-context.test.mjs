import test from 'node:test';
import assert from 'node:assert/strict';
import { Runtime } from '../../engine/mod/runtime.js';

test('reusable bindings are local to a game and plugin, payloads remain independent',async()=>{
  const r=new Runtime(), g={}, calls=[], keys=['state','stats','titles','traits','actions','random'];
  let factories=0;
  r.services.actions=game=>({game,n:++factories});
  r.services.rng=game=>n=>game.draws=(game.draws??0)+n;
  for (const id of ['first','other']) await r.install({id,version:'1'},{register(m){
    m.on('test',ctx=>{
      calls.push(ctx);
      if (id==='first' && ctx.tag==='outer') {
        ctx.state.set('value',7);
        r.emit('test',g,{tag:'inner'});
        assert.equal(ctx.tag,'outer');
      }
    });
  }});
  r.start(g,false);
  r.emit('test',g,{tag:'outer'});
  const [a,b,c,d]=calls;
  assert.equal(factories,2);
  assert.notEqual(a,b);
  for(const key of keys) assert.equal(a[key],b[key],key);
  assert.equal(b.state.get('value'),7);
  assert.equal(c.state.get('value'),undefined);
  assert.equal(d.tag,'outer');
  assert.deepEqual([a.random(1),b.random(2)],[1,3]);
  r.services.ui={name:'new'};
  g.mods.first.settings={rate:19};
  assert.equal(r.context(r.plugins.get('first'),g).settings.rate,19);
  assert.equal(r.context(r.plugins.get('first'),g).ui.name,'new');
  const save=structuredClone(g);
  r.start(save,true);
  r.emit('test',save,{tag:'loaded'});
  const loaded=calls[4];
  assert.equal(loaded.actions.game,save);
  for(const key of keys) assert.notEqual(a[key],loaded[key],key);
  loaded.state.set('value',9);
  assert.equal(a.state.get('value'),7);
  assert.equal(loaded.random(5),8);
  assert.equal(g.draws,3);
  assert.deepEqual(r.errors,[]);
});

test('a preview before start, replacement slots and reinstallation do not keep stale bindings',async()=>{
  const r=new Runtime(), g={};
  const install=()=>r.install({id:'a',version:'1'},{register(){}});
  const get=()=>r.context(r.plugins.get('a'),g);
  await install();
  const preview=get();
  r.start(g,false);
  get().state.set('count',1);
  assert.equal(preview.state.get('count'),undefined);
  const before=get();
  g.mods.a={...g.mods.a,data:{count:2}};
  assert.equal(get().state.get('count'),2);
  assert.equal(before.state.get('count'),1);
  const current=get();
  await install();
  assert.notEqual(get().traits,current.traits);
  r.services.actions=()=>7;
  assert.equal(get().actions,7);
  r.start(g,true);
  assert.notEqual(current.state,get().state);
});
