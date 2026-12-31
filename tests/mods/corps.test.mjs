import test from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import * as battle from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';
import * as corps from '../../mods/wojiukankan/gameplay/corps/main.js';
import * as exp from '../../mods/wojiukankan/gameplay/domestic-exp/main.js';
import { create, reconcile } from '../../mods/wojiukankan/gameplay/corps/manager.js';
import { deliver } from '../../mods/wojiukankan/gameplay/corps/logistics.js';
G.setData((await readOpening()).data);
Object.assign(mods.services,{G,battle});
await mods.install({id:'corps',version:'1'},corps);
await mods.install({id:'domestic-exp',version:'1'},exp);
function start() {
  const g = G.newGame(1,1,7);
  mods.start(g,true);
  const data=g.mods.corps.data, a=create(data.groups=[]);
  a.ids=[1];
  a.leader=g.cities[1].officers[0];
  a.policy='civil';
  return {g,a,ctx:{...mods.context(mods.plugins.get('corps'),g),t:k=>k}};
}
const begin = g => mods.sequence('faction.turnStart',g,{faction:1});
const end = g => mods.sequence('faction.turnEnd',g,{faction:1,io:{event:async()=>{}}});

test('corps providers expose current ownership without changing orders or repairing the save',()=>{
  const {g,a,ctx}=start();
  a.ids.push(1,g.factions[1].city,2);
  a.orders.push({kind:'gold',amount:12});
  a.leader=null;
  const before=structuredClone(g.mods);
  const groups=mods.provide('office.corps',g,{}).flat();
  assert.deepEqual(groups,[{id:a.id,ids:[1],leader:g.cities[1].officers[0],policy:'civil'}]);
  assert.deepEqual(mods.provide('office.corpsLeaders',g,{}).flat(),[]);
  groups[0].ids.push(3);
  assert.deepEqual(g.mods,before);
  ctx.secrets.autonomy=false;
  assert.deepEqual(mods.provide('office.corps',g,{}).flat(),[]);
});

test('direct books, one monthly budget, save/load and city losses',async () => {
  const {g,a,ctx}=start();
  for (const id of [0,5,6]) g.cities[id].faction=1;
  a.ids.push(0,5,4,2,1);
  assert.equal(G.books(g,1),3);
  assert.deepEqual(a.ids,[1,0,5]);
  await begin(g);
  assert.equal(a.books,2);
  a.books--;
  mods.start(g,true);
  await begin(g);
  assert.equal(a.books,1);
  const lost=g.cities[1];
  lost.faction=4;
  reconcile(ctx);
  assert.deepEqual(g.mods.corps.data.groups,[]);
  assert.equal(G.books(g,1),5);
});

test('delegated development gets governor multiplier and half experience, no double turns',async () => {
  const {g,a}=start();
  const city=g.cities[1], id=city.officers[0], o=g.officers[id];
  Object.assign(city,{gov:80,disaster:10});
  Object.assign(o,{int:30,exp:0});
  assert.equal(mods.modify('city.developmentGain',g,20,{source:'corps',city}),12);
  assert.equal(mods.modify('city.developmentGain',g,20,{source:'player',city}),20);
  const total=()=>city.officers.reduce((n,id)=>n+g.officers[id].exp,0);
  const before=total();
  await begin(g); await end(g); await end(g);
  assert.equal(a.books,0);
  assert.ok(city.disaster>10);
  assert.equal(total()-before,150);
  assert.ok(g.mods.corps.data.report.rows[0].notes.length>=3);
  assert.deepEqual(mods.errors,[]);
});

test('one road per order and no removal of last officer',async () => {
  const {g,a,ctx}=start();
  const src=g.cities[1], mid=g.cities[4], dst=g.cities[12];
  dst.faction=g.player;
  const amount=dst.gold;
  const order={kind:'gold',amount:75,to:12};
  deliver(ctx,a,order);
  assert.equal(order.via,mid.id);
  assert.equal(dst.gold,amount);
  deliver(ctx,a,order);
  assert.equal(dst.gold,amount+75);
  assert.ok(order.done);
  src.officers.length=1;
  assert.equal(deliver(ctx,a,{kind:'recall',officer:a.leader,to:4}),undefined);
});

test('siege captures an empty neighbor, reverts to defense and respects allies',async () => {
  const {g,a}=start();
  a.policy='attack'; a.goal={kind:'siege',to:0};
  for (const id of g.cities[1].officers) Object.assign(g.officers[id],{hp:80,soldiers:900});
  await begin(g); await end(g);
  assert.deepEqual(a.ids,[1,0]);
  assert.equal(a.policy,'defend');
  g.month++;
  g.factions[1].alliance[4]=8;
  a.goal={kind:'siege',to:2}; a.policy='attack';
  await begin(g); await end(g);
  assert.equal(g.cities[2].faction,4);
  assert.deepEqual(mods.errors,[]);
});

for (const mode of ['auto','ask','manual']) test('occupied target, control mode and saved spending: '+mode,async () => {
  const {g,a,ctx}=start();
  ctx.state.set('war',mode);
  a.policy='attack'; a.goal={kind:'siege',to:2};
  for (const id of g.cities[1].officers) Object.assign(g.officers[id],{hp:80,soldiers:900});
  for (const id of g.cities[2].officers) g.officers[id].soldiers=5;
  g.cities[2].rice=0;
  let calls=0;
  mods.services.ui={choice:async()=>0,toast:()=>{}};
  mods.services.battle={...battle,command:async w=>{
    calls++;
    assert.equal(a.books,0);
    assert.equal(w.corpsId,1);
    battle.autoBattle(g,w);
  }};
  await begin(g); await end(g);
  assert.deepEqual(mods.errors,[]);
  assert.equal(calls,mode === 'auto'?0:1);
  assert.equal(a.books,0);
  assert.ok(g.cities[1].officers.length);
  assert.equal(a.ids.includes(2),g.cities[2].faction===1);
});
