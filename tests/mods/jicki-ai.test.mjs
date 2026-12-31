import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readOpening, readContent } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { aiTurn } from '../../engine/core/turn/ai.js';
import { autoStrengths } from '../../engine/core/battle/armies.js';
import { Field, FOREST } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

const opening = await readOpening();
mods.services.G = G;
afterEach(() => { mods.dispose(); assert.deepEqual(mods.errors,[]); });

async function install(id, bundle = 'jicki') {
  const root = new URL('../../mods/' + bundle + '/gameplay/' + id + '/',import.meta.url);
  const json = path => JSON.parse(readFileSync(new URL(path,root),'utf8'));
  const meta = json('mod.json');
  if (meta.labels) meta.labels = json(meta.labels)['zh-Hans'];
  await mods.install(meta,await import(new URL(meta.entry,root)));
}

function start(player,level=2,settings={}) {
  G.setData(opening.data);
  const g = G.newGame(player,level,3);
  mods.start(g,false,settings);
  return g;
}

function encounter(game) {
  const id = game.cities[1].officers[1];
  const war = setupWar(game,{from:1,to:2,ids:[id],commander:id,gold:10,rice:100});
  const field = new Field(game,war,'att'), player = field.side('att')[0], cpu = field.side('def')[0];
  Object.assign(player,{x:1,y:3});
  Object.assign(cpu,{x:2,y:3});
  field.terr = () => FOREST;
  for (const u of [cpu,player]) Object.assign(field.O(u.id),{war:60,int:80,hp:80,level:1,soldiers:200});
  // The defending faction strikes first, so skirmish side a is the computer.
  const battle = field.attack(cpu,player).pending;
  battle.deploy();
  battle.side.a.F = battle.side.d.F = 20;
  return {battle,field,player,cpu};
}

test('jicki combat uses the actual faction on each hit, strategy and ordinary duel attack',async()=>{
  await install('ai-combat');
  for (const level of [0,1,2]) {
    const g = start(1,level);
    const {battle:b,field:f,player,cpu} = encounter(g);
    const bonus = 2*(level+1);
    assert.equal(b.side.a.tp,10+bonus/2);
    assert.equal(b.side.d.tp,10);
    assert.equal(f.strategyChance(cpu,0,player),f.hitChance(cpu,player)+bonus);
    assert.equal(f.strategyChance(player,0,cpu),f.hitChance(player,cpu));
    f.O(player.id).loyalty = 100;
    assert.equal(f.strategyChance(cpu,8,player),0);
    const a = b.units.filter(u=>u.side==='a' && u.kind==='inf');
    const d = b.units.filter(u=>u.side==='d' && u.kind==='inf');
    assert.equal(b.attack(a[0],d[0],false).dmg,20+bonus);
    b.human = null; // Delegate orders. This does not change faction ownership.
    assert.equal(b.attack(d[1],a[1],false).dmg,20);
    const {duel} = b.startDuel('d');
    assert.equal(duel.threshold('a','attack'),duel.hitChance('a')+bonus);
    assert.equal(duel.threshold('d','attack'),duel.hitChance('d'));
    assert.equal(duel.threshold('a','desperate'),30);
    assert.equal(duel.threshold('a','feint'),100);
    assert.equal(g.officers[cpu.id].war,60);
    assert.equal(G.officerStat(g,cpu.id,'int'),80);
  }
});

test('jicki aim picks a vulnerable enemy, respects troop counters, previous orders and player control',async()=>{
  await install('ai-combat');
  await mods.install({id:'sample'},{register(m) {
    m.troops.register({id:'spear',base:'inf',counter:{cav:1.5}});
  }});
  const g = start(1,2,{'ai-combat':{settings:{strength:'off'}}});
  const {battle:b} = encounter(g);
  assert.equal(b.side.a.tp,10);
  const [a,d,e] = [b.units[1],b.units[4],b.units[5]];
  Object.assign(a,{x:6,y:5,troop:'sample/spear'});
  Object.assign(d,{x:7,y:5,hp:90});
  Object.assign(e,{x:5,y:5,hp:90,kind:'cav',troop:'cav'});
  const pick = (actor,previous) => mods.rule('ai.battleAction',g,previous,{
    battle:b,unit:actor,cmd:'advance',attacks:[{unit:d},{unit:e}],
  });
  assert.equal(pick(a).target,e);
  assert.equal(pick(d),undefined);
  const order = {type:'wait'};
  assert.equal(pick(a,order),order);
  d.hp = 10;
  const event = b.act(a);
  assert.equal(event.t,d);
  assert.equal(event.kill,true);
  g.mods['ai-combat'].settings.aim = false;
  assert.equal(pick(a),undefined);
});

test('auto-resolve bonuses are optional and count AI officers once on either side',async()=>{
  await install('ai-combat');
  for (const player of [0,1,4]) {
    const g = start(player,0,{'ai-combat':{settings:{strength:'medium'}}});
    const ids = g.cities[1].officers.slice(1);
    const w = setupWar(g,{from:1,to:2,ids,commander:ids[0],gold:10,rice:100});
    const before = autoStrengths(g,w);
    const seed = g.seed;
    g.mods['ai-combat'].settings.autoBattle = true;
    const after = autoStrengths(g,w);
    assert.equal(after.att,before.att+(player===1 ? 0 : 4*ids.length/10));
    assert.equal(after.def,before.def+(player===4 ? 0 : 4*w.def.ids.length/10));
    assert.equal(g.seed,seed);
  }
});

test('actual Warlike AI turn can change course to a slightly larger garrison short of rice',async()=>{
  await install('warlike-ai','vanilla');
  async function invade(food=true) {
    const g = start(0,2,{'ai-targeting':{settings:{food}}});
    g.warlike = true;
    const source = g.cities[2], small = g.cities[1], hungry = g.cities[4];
    source.officers.push(...small.officers.splice(1),...hungry.officers.splice(2));
    Object.assign(source,{gold:7000,rice:7000,reserve:3000});
    for (const id of [...source.officers,...small.officers]) g.officers[id].soldiers = 1000;
    for (const id of hungry.officers) g.officers[id].soldiers = 150;
    hungry.rice = 0;
    const selected = [];
    await aiTurn(g,4,{
      async event(e) { if (e.type==='autobattle') selected.push(e.war.city); },
      async war(w) { selected.push(w.city); },
      async afterWar() {},
    });
    return selected;
  }
  assert.deepEqual(await invade(),[1]);
  await install('ai-targeting');
  assert.deepEqual(await invade(),[4]);
  assert.deepEqual(await invade(false),[1]);
});

test('route exposure uses live treaties, respects the scoring options and leaves the campaign untouched',async()=>{
  await install('ai-targeting');
  const g = start(0);
  const config = g.mods['ai-targeting'].settings;
  const route = {city:g.cities[2],target:1,baseScore:100,preferred:true};
  const score = () => mods.modify('ai.targetScore',g,100,route);
  const initial = score();
  // City 2 has two other hostile neighbors. A truce protects one flank.
  g.factions[4].alliance[0] = 12;
  assert.equal(score(),initial+3);
  // A previously independent part of the same faction becomes an ally.
  g.cities[3].faction = 2;
  g.factions[1].alliance[2] = 12;
  assert.equal(score(),initial+3-1-5);
  config.flanks = false;
  assert.equal(score(),initial+6-1);
  config.pressure = false;
  const unweighted = score();
  config.preference = 0;
  const snapshot = structuredClone(g);
  assert.equal(score(),unweighted-5);
  assert.deepEqual(g,snapshot);
});

test('coalition keeps its full target bonus in either load order, with no additional income or attack weight',async()=>{
  const {data,source} = await readContent({scenario:'hanzhong-219'});
  G.setData(data,source);
  for (const first of [true,false]) {
    await install('warlike-ai','vanilla');
    if (first) await install('ai-targeting');
    await install('coalition','wojiukankan');
    if (!first) await install('ai-targeting');
    await install('ai-combat');
    const g = G.newGame(0,2,42);
    g.warlike = true;
    mods.start(g,false);
    const route = {faction:1,city:g.cities[25],target:8,baseScore:-3,preferred:false};
    const score = () => mods.modify('ai.targetScore',g,route.baseScore,route);
    // Keep the comparison independent of the treaties created by the coalition.
    g.mods['ai-targeting'].settings.flanks = false;
    const before = score();
    await mods.sequence('month.start',g,{year:g.year,month:g.month+1});
    assert.equal(score(),before+200);
    assert.equal(mods.modify('ai.targetScore',g,100,{...route,city:g.cities[8],target:25,faction:0}),100);
    const plan = mods.rule('ai.policy',g,{},{faction:1});
    const weight = plan.weights(g,[4,3,2])[0];
    assert.equal(mods.modify('ai.commandScore',g,weight,{faction:1,action:'attack'}),24);
    const income = {city:g.cities[25],kind:'gold'};
    assert.equal(mods.modify('city.income',g,mods.modify('ai.income',g,100,income),income),500);
    mods.dispose();
  }
});

test('target selection prices defending troops with the same food modifier as the city overview',async()=>{
  await install('ai-targeting');
  let days=0;
  await mods.install({id:'probe'},{register(m){
    m.modify('war.foodCost',(n,{side,preview,war})=>side==='def' && preview && war.city===2 ? days : n);
  }});
  const g=start(4);
  g.cities[2].rice=100;
  const route={city:g.cities[1],target:2,faction:g.cities[1].faction,baseScore:0};
  const score=()=>mods.modify('ai.targetScore',g,0,route);
  const base=score();
  days=10;
  assert.equal(score(),base+4);
  assert.equal(g.cities[2].rice,100);
});
