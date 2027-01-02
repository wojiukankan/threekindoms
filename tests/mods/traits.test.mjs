import test from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
const context = (g,owner='catalog') => mods.context(mods.plugins.get(owner),g);
async function setup(t) {
  t.after(() => { mods.dispose(); assert.deepEqual(mods.errors,[]); });
  const events = [];
  await mods.install({id:'story',version:'1'}, {register(m) {
    m.traits.assign('guan_yu','catalog/guard',2);
    m.traits.assign('guan_yu','catalog/guard',1);
    m.on('officer.traitChanged', ({officerId,key,before,level,action,source}) =>
      events.push({officerId,key,before,level,action,source}));
  }});
  await mods.install({id:'catalog',version:'1'}, {register(m) {
    m.traits.register({id:'guard',name:'Guard',maxLevel:4,
      when:ctx=>ctx.key==='war',
      modifiers:{'officer.stat':(value,{trait})=>value+trait.level}});
    m.traits.register({id:'archer',personal:true,
      modifiers:{'battle.damage':(d,ctx)=>d*ctx.trait.level},
      on:{'unit.attack':({trait,state})=>state.set('archer',trait.officerId)}});
    m.traits.register({id:'shield',actor:ctx=>ctx.target,
      modifiers:{'battle.damage':(d,ctx)=>d-ctx.trait.level}});
    m.traits.register({id:'city',when:ctx=>ctx.cityId===0,
      modifiers:{'city.income':n=>n+1}});
  }});
  const g = G.newGame(4,1,7);
  mods.start(g,false);
  return {g,events,traits:context(g).traits,story:context(g,'story').traits};
}

test('static grants are namespaced, deduplicated and apply to one holder without changing old global traits',async t=>{
  const {g,traits,story} = await setup(t);
  const id = G.entityId('officers','guan_yu'), o = g.officers[id];
  assert.equal(story.getLevel(o,'catalog/guard'),2);
  assert.equal(story.has(o,'guard'),false);
  assert.equal(traits.has('guan_yu','guard'),true);
  assert.equal(G.officerStat(g,id,'war'),o.war+2);
  assert.equal(G.officerStat(g,id,'int'),o.int);
  assert.equal(G.officerStat(g,0,'war'),g.officers[0].war);
  assert.equal(mods.modify('city.income',g,10,{city:g.cities[0]}),11);
  assert.equal(mods.modify('city.income',g,10,{city:g.cities[1]}),10);
  assert.equal(g.mods.catalog.traits,undefined);
  assert.equal(traits.remove(id,'guard'),true);
  assert.equal(traits.has(id,'guard'),false);
  const other = G.newGame(4,1,9);
  mods.start(other,false);
  assert.equal(context(other).traits.getLevel(id,'guard'),2);
  assert.equal(traits.getLevel(id,'guard'),0);
});

test('trait changes survive JSON, honor levels, and expire by source without erasing permanent grants',async t=>{
  const {g,events,story,traits} = await setup(t);
  const id = 0, key = 'catalog/guard';
  assert.equal(story.add(id,key,{level:2}),true);
  assert.equal(story.add(id,key,{level:2}),false);
  assert.equal(story.levelUp(id,key),true);
  assert.equal(traits.add(id,'guard',{source:'battle',level:4,temporary:true}),true);
  assert.equal(traits.levelUp(id,'guard',1,'battle'),false);
  assert.equal(traits.remove(id,'guard','battle'),true);
  assert.equal(story.getLevel(id,key),3);
  assert.equal(story.remove(id,key,'battle'),false);
  assert.equal(story.add(id,key,{source:'edict',level:15,months:2}),true);
  assert.equal(traits.getLevel(id,'guard'),4);
  const list = traits.listOf(id);
  assert.deepEqual(list.map(t=>[t.key,t.name,t.level]),[[key,'Guard',4]]);
  list[0].sources[0].level = 99;
  assert.equal(traits.getLevel(id,'guard'),4);

  const loaded = JSON.parse(JSON.stringify(g));
  assert.deepEqual(loaded.mods,g.mods);
  mods.start(loaded,true);
  const restored = context(loaded).traits;
  for (const month of [1,2,2]) {
    loaded.month = month;
    await mods.sequence('month.start',loaded,{year:loaded.year,month:month+1});
    assert.equal(restored.getLevel(id,'guard'),month===1 ? 4 : 3);
  }
  assert.deepEqual(events.map(e=>e.action),['add','update','add','remove','add','expire']);
  assert.deepEqual(events.at(-1),{officerId:0,key,before:4,level:3,action:'expire',source:'edict'});
  assert.equal(story.getLevel(id,key),4);
  mods.plugins.delete('story');
  mods.reindex();
  assert.equal(restored.has(id,'guard'),false);
});

test('tactical squads use the officer of their side, custom actors can use the defender',async t=>{
  const {g,traits} = await setup(t);
  const battle = {side:{a:{id:0},d:{id:1}}}, attacker={side:'a'}, target=g.officers[1];
  const hit = () => mods.modify('battle.damage',g,10,{battle,attacker,target});
  assert.equal(hit(),10);
  traits.add(0,'archer',2);
  traits.add(1,'shield',3);
  assert.equal(hit(),17);
  mods.emit('unit.attack',g,{battle,event:{u:attacker}});
  assert.equal(context(g).state.get('archer'),0);
  assert.equal(traits.remove(0,'archer'),true);
  assert.equal(hit(),7);
  assert.equal(traits.add(0,'missing'),false);
  assert.equal(traits.remove(0,'missing'),false);
});
