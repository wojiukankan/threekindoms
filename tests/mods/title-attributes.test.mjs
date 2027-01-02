import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {studyNeed} from '../../engine/core/game/batch.js';
import {DO} from '../../engine/core/turn/ai.js';
import {autoStrengths} from '../../engine/core/battle/armies.js';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {Field} from '../../engine/core/battle/field.js';
import {mods} from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
mods.services.G=G;
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

async function install(id) {
  const root=new URL('../../mods/wojiukankan/gameplay/'+id+'/',import.meta.url);
  const meta=JSON.parse(readFileSync(new URL('mod.json',root),'utf8'));
  await mods.install(meta,await import(new URL(meta.entry,root)));
}

const keys=['war','int','virtue'];
const base=(g,id)=>keys.map(key=>g.officers[id][key]);
const effective=(g,id)=>keys.map(key=>G.officerStat(g,id,key));

async function start() {
  await install('growth-stats');
  await install('officer-titles');
  const g=G.newGame(1,2,37);
  mods.start(g,false);
  const {titles}=mods.context(mods.plugins.get('officer-titles'),g);
  function promote(id) {
    for (const key of ['champion','advisor','envoy']) titles.grant(id,key,3);
  }
  return {g,promote};
}

test('title bonuses do not block the last study or level gain, or count as permanent growth',async()=>{
  const {g,promote}=await start();
  const c=g.cities[3],id=c.officers[0],o=g.officers[id];
  Object.assign(o,{war:89,int:79,virtue:74,maxHp:84,level:1,exp:0});
  promote(id);
  assert.deepEqual(effective(g,id),[95,85,80]);
  assert.deepEqual(studyNeed(g,id,true,c),{n:1,gold:10});
  g.seed=4; // The original last study may add the full 6+4 even at 79.
  const result=G.study(g,c.id,id);
  assert.deepEqual([result.gain,result.virtueGain,result.cost],[10,1,10]);
  assert.equal(G.study(g,c.id,id).code,'full');
  assert.equal(G.addExp(g,id,G.data().rules.level_exp[0]),true);
  assert.equal(o.maxHp,85);
  assert.deepEqual(base(g,id),[91,89,75]);
  assert.deepEqual(effective(g,id),[97,95,81]);
  assert.equal(G.addExp(g,id,G.data().rules.level_exp[1]),true);
  assert.deepEqual(base(g,id),[91,89,75]);
  assert.deepEqual(G.takeLevelUps(g),[{id,from:1,to:3,warFrom:89,war:91}]);
});

test('AI study checks base intelligence and the growth mod caps only permanent virtue',async()=>{
  const {g,promote}=await start();
  const c=g.cities[6],id=c.officers[0],o=g.officers[id];
  for (const who of c.officers) g.officers[who].int=80;
  Object.assign(o,{int:79,virtue:74});
  promote(id);
  const last=n=>n-1;
  assert.equal(DO.study(g,c,last),true);
  assert.deepEqual([o.int,o.virtue],[90,75]);
  assert.deepEqual([G.officerStat(g,id,'int'),G.officerStat(g,id,'virtue')],[96,81]);
  assert.equal(DO.study(g,c,last),false);
});

test('field and automatic battle formulas retain effective combat attributes above 100',async()=>{
  const {g,promote}=await start();
  const [id,second]=g.cities[1].officers;
  Object.assign(g.officers[id],{war:99,int:99,virtue:99,exp:0,soldiers:500,level:1});
  Object.assign(g.officers[second],{war:95,soldiers:500});
  const war=setupWar(g,{from:1,to:2,ids:[id,second],commander:id,gold:0,rice:100});
  const field=new Field(g,war,'att'),u=field.side('att').find(v=>v.id===id),target=field.side('def')[0];
  Object.assign(u,{x:2,y:2});
  Object.assign(target,{x:3,y:2});
  Object.assign(g.officers[target.id],{int:90,loyalty:30,level:1});
  const calculate=()=>[field.hitChance(u,target),field.lureChance(u,target),autoStrengths(g,war).att];
  assert.deepEqual(calculate(),[29,79,29]);
  promote(id);
  assert.deepEqual(effective(g,id),[105,105,105]);
  assert.deepEqual(calculate(),[35,81,30]);
  assert.deepEqual(base(g,id),[99,99,99]);
});

test('old achievements restore once, and saving with titles disabled keeps permanent stats and awards separate',async t=>{
  const store=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
  }});
  t.after(()=>delete globalThis.localStorage);
  const old=G.newGame(1,1,9),id=old.cities[3].officers[0];
  Object.assign(old.officers[id],{war:99,int:100,virtue:98});
  old.officerStats={[id]:{'duel.wins':6,'strategy.hits':40,'mission.hire':6}};
  assert.ok(G.save(old,1));
  for (const enabled of [true,true,false,true]) {
    mods.dispose();
    if (enabled) await install('officer-titles');
    const g=G.load(1);
    mods.start(g,true);
    assert.deepEqual(base(g,id),[99,100,98]);
    assert.deepEqual(effective(g,id),enabled?[105,106,104]:[99,100,98]);
    assert.equal(g.mods['officer-titles'].titles['officer-titles/advisor'][id],3);
    assert.ok(G.save(g,1));
  }
});
