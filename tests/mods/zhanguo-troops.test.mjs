import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {studyNeed} from '../../engine/core/game/batch.js';
import {DO,housekeeping} from '../../engine/core/turn/ai.js';
import {Tactical,GW,GH} from '../../engine/core/battle/tactical.js';
import {Field} from '../../engine/core/battle/field.js';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {autoStrengths} from '../../engine/core/battle/armies.js';
import {mods} from '../../engine/mod/runtime.js';
import {successRate} from '../../mods/vanilla/rulesets/vanilla/command-hooks.js';
import * as troops from '../../mods/wojiukankan/gameplay/zhanguo-troops/main.js';
import * as elite from '../../mods/wojiukankan/gameplay/elite-troops/main.js';
import * as titles from '../../mods/wojiukankan/gameplay/officer-titles/main.js';

const id='zhanguo-troops', campaign={scenario:'zhanguo-260',map:{id:'china-zhanguo'}};
const labels=JSON.parse(readFileSync(new URL('../../mods/wojiukankan/gameplay/zhanguo-troops/locales/strings.json',import.meta.url)));
// Assign national keys independently of the real roster, keeping deployment,
// matching types, city sizes and random state fixed for comparison.
const base=(await readOpening()).data;
const states=['wei','qi','qin','chu','han','zhao','yan'];
const keys=['guard','striker','raider','longbow','crossbow','horse_archer','lancer'].map(k=>id+'/zg_'+k);
const [guard,striker,raider,longbow,bow,horse,lancer]=keys;
const people=[12,3,11,15,2,25,6].map(cid=>base.cities[cid].officers[0]);
const [wei,qi,qin,chu,han,zhao,yan]=people;
base.factions.forEach((f,i)=>{f.key='zg_'+states[i];});
Object.assign(mods.services,{G,ui:{h:(_tag,_attrs,...kids)=>kids.filter(Boolean).join('')}});
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

async function install(lang='zh-Hans') { await mods.install({id,labels:labels[lang]},troops); }
function start(source=campaign,opening=base) {
  G.setData(opening,source);
  const game=G.newGame(1,1,37);
  game.year=-259;
  mods.start(game,false);
  return game;
}
const slots=(g,who)=>G.troopComposition(g,who);
const cards=(g,who)=>mods.provide('officer.tabs',g,{officer:g.officers[who]});
const squad=(b,side,key)=>b.units.find(u=>u.side===side && u.troop===key);
function board(g,left,right=qi) {
  for (const who of [left,right])
    Object.assign(g.officers[who],{level:3,soldiers:1000,war:97,hp:100,army:'plain'});
  const b=new Tactical(g,left,right,2,G.rng(g),{human:'a'});
  b.map=Array.from({length:GH},()=>Array(GW).fill(0));
  b.deploy({preview:true});
  const preview=b.units.map(u=>u.troop);
  b.deploy();
  assert.deepEqual(b.units.map(u=>u.troop),preview);
  for (const side of Object.values(b.side)) {
    side.F=40;
    side.eq.atk=side.eq.def=side.tp=0;
  }
  return b;
}
function isolate(b,key,dx) {
  const a=squad(b,'a',key),d=squad(b,'d','inf');
  b.units=[b.gen('a'),b.gen('d'),a,d];
  b.queue=b.queue.filter(u=>u===a);
  for (const [u,x,y] of [[b.gen('a'),0,0],[b.gen('d'),14,8],[a,3,4],[d,3+dx,4]]) Object.assign(u,{x,y});
  function act(choice) {
    assert.equal(b.step(true).u,a);
    return b.perform(choice);
  }
  return {a,d,act};
}

test('Seven armies only apply to their own map and six scenarios, with localized officer and city panels',async()=>{
  for (const lang of ['zh-Hans','en','ja']) {
    await install(lang);
    for (const source of [{scenario:'vanilla-189'},{...campaign,map:'japan-sengoku'},{...campaign,scenario:'zhanguo-other'}]) {
      const g=start(source);
      assert.deepEqual(slots(g,qin),G.baseTroopComposition(g,qin));
      assert.equal(G.troopCap(g,chu),1000);
      assert.deepEqual(cards(g,qin),[]);
    }
    for (const year of ['356','318','284','260','230','heroes']) {
      const g=start({scenario:'zhanguo-'+year,map:'china-zhanguo'});
      for (const [i,who] of people.entries()) {
        g.officers[who].soldiers=1000;
        const label='zg_'+states[i];
        const [panel]=cards(g,who),city=G.officerCity(g,who);
        assert.equal(panel.label,labels[lang].panel);
        assert.ok(panel.render().includes(labels[lang][label+'.effect']));
        assert.ok(mods.provide('city.tabs',g,{city})[0].render().includes(labels[lang][label]));
        assert.equal(G.troopInfo(keys[i]).name,labels[lang][label]);
        assert.equal(slots(g,who).filter(key=>key===keys[i]).length,1);
      }
    }
    assert.deepEqual(mods.errors,[]);
    mods.dispose();
  }
});

test('Automatic promotions prefer a matching type, fall back to unassigned regulars and never overwrite explicit orders',async()=>{
  await mods.install({id:'elite-troops'},elite);
  await install();
  const g=start(),o=g.officers[qin];
  Object.assign(o,{level:3,soldiers:1000,war:97});
  assert.deepEqual(slots(g,qin).slice(0,4),[raider,'elite-troops/heavy','inf','inf']);
  Object.assign(g.officers[han],{level:3,soldiers:1000,war:97});
  assert.equal(slots(g,han)[4],bow);
  assert.equal(slots(g,han)[5],'elite-troops/crossbow');
  o.level=8;
  assert.equal(G.baseTroopComposition(g,qin).includes('inf'),false);
  assert.equal(slots(g,qin)[0],raider);
  o.soldiers=300;
  const saved=['arc','elite-troops/crossbow',null];
  G.setTroopComposition(g,qin,saved,'elite-troops');
  assert.deepEqual(slots(g,qin),[...saved.slice(0,2),raider]);
  o.soldiers=200;
  assert.deepEqual(slots(g,qin),saved.slice(0,2));
  o.soldiers=0;
  assert.deepEqual(slots(g,qin),[]);
  G.setTroopComposition(g,qin,null,'elite-troops');
  assert.deepEqual(G.troopComposition(g,qin,{soldiers:100,terrain:5,side:'d'}),[raider]);
});

test('Qin infantry gets a fresh action after each real squad kill and never after a nonlethal attack',async()=>{
  await install();
  const b=board(start(),qin),{a,d,act}=isolate(b,raider,2);
  assert.equal(b.actionState(a).attacksLeft,1);
  assert.equal(act({type:'move',x:4,y:4}).type,'move');
  const second={...d,x:4,y:3,hp:60},third={...d,x:4,y:5,hp:100};
  b.units.push(second,third);
  d.hp=60;
  for (const target of [d,second,third]) {
    const event=act({type:'attack',target});
    assert.equal(event.dmg,target===third ? 69 : 60);
    assert.equal(b.queue.length,target===third ? 0 : 1);
    if (target!==third) assert.equal(b.queue[0],a);
  }
});

test('Qin infantry bonuses include ordinary squads and reduce only ranged hits',async()=>{
  await install();
  const b=board(start(),qin),inf=squad(b,'a','inf'),archer=squad(b,'d','arc');
  assert.equal(b.attack(inf,squad(b,'d','inf'),false).dmg,46);
  assert.equal(b.attack(archer,inf,true).dmg,22);
  assert.equal(b.attack(archer,squad(b,'a',raider),true).dmg,17);
  assert.equal(b.attack(archer,squad(b,'a','arc'),true).dmg,28);
  assert.equal(b.attack(archer,inf,false).dmg,24);
});

test('Wei Guards combine personal and army-wide attack and halve incoming normal damage',async()=>{
  await install();
  const b=board(start(),wei);
  const u=squad(b,'a',guard),target=squad(b,'d','inf');
  assert.equal(b.attack(u,target,false).dmg,57);
  target.hp=100;
  assert.equal(b.attack(b.gen('a'),target,false).dmg,44);
  target.hp=100;
  assert.equal(b.attack(target,u,false).dmg,20);
  assert.equal(b.attack(target,squad(b,'a','inf'),false).dmg,40);
});

test('Zhao cavalry may shoot once and use the other two actions for movement and melee',async()=>{
  await install();
  const b=board(start(),zhao),{a,d,act}=isolate(b,horse,3);
  assert.equal(b.actionState(a).actionsLeft,3);
  assert.equal(b.attackRange(a),3);
  assert.equal(act({type:'attack',target:d}).dmg,48);
  assert.equal(b.actionState(a).rangedLeft,0);
  assert.equal(act({type:'move',x:4,y:4}).type,'move');
  assert.deepEqual(b.getAvailableTargets(a),[]);
  d.x=5;
  assert.equal(act({type:'attack',target:d}).dmg,48);
  assert.equal(b.queue.length,0);
});

test('Han crossbows select once, repeat on the same target and only retarget a kill under both controls',async()=>{
  await install();
  for (const manual of [true,false]) for (const kill of [true,false]) {
    const b=board(start(),han),{a,d,act}=isolate(b,bow,4);
    const behind={...d,x:8};
    b.units.push(behind);
    if (kill) d.hp=1;
    assert.equal(b.attackRange(a),5);
    const first=manual ? act({type:'attack',target:d}) : b.step();
    assert.equal(first.t,d);
    assert.equal(first.dmg,kill ? 1 : 25);
    assert.deepEqual(b.getAvailableMoves(a),[]);
    const second=manual && kill ? act({type:'attack',target:behind}) : b.step(manual);
    assert.equal(second.t,kill ? behind : d);
    assert.equal(second.dmg,25);
    assert.equal(b.queue.length,0);
  }
  const b=board(start(),han),{a,act}=isolate(b,bow,5);
  assert.equal(act({type:'move',x:4,y:4}).type,'move');
  assert.equal(b.queue.length,0);
  assert.deepEqual(b.getAvailableTargets(a),[]);
});

test('Qi infantry attacks twice. Chu longbows only gain extra damage at range',async()=>{
  await install();
  const g=start(),b=board(g,qi,yan),c=board(g,chu);
  const u=squad(b,'a',striker),t=squad(b,'d','inf');
  assert.equal(b.actionState(u).attacksLeft,2);
  assert.equal(b.attack(u,t,false).dmg,46);
  const a=squad(c,'a',longbow),d=squad(c,'d','inf');
  assert.equal(c.attackRange(a),7);
  assert.equal(c.attack(a,d,true).dmg,35);
  assert.equal(c.attack(a,d,false).dmg,24);
});

test('Yan charge survives the round change and counters, then expires after one active melee strike',async()=>{
  await install();
  const b=board(start(),yan),{a,d,act}=isolate(b,lancer,2);
  assert.equal(act({type:'move',x:4,y:4}).type,'move');
  b.endRound();
  assert.equal(b.attack(a,d,false,true).dmg,52);
  d.hp=100;
  assert.equal(b.attack(a,d,false).dmg,93);
  d.hp=100;
  assert.equal(b.attack(a,d,false).dmg,52);
});

test('Seasonal receipts, conscription, capacity and study match the preview on player, corps and AI paths',async()=>{
  await install();
  const g=start(),c=g.cities[3],capital=g.cities[11];
  const income=kind=>G.previewCityIncome(g,c,kind).amount;
  c.faction=0;
  const gold=income('gold'),rice=income('rice');
  for (const [house,coin,grain] of [[1,130,100],[2,100,125],[3,115,115]]) {
    c.faction=house;
    assert.equal(income('gold'),Math.floor(gold*coin/100));
    assert.equal(income('rice'),Math.floor(rice*grain/100));
    const before=c.rice;
    G.income(g,'rice');
    assert.equal(c.rice-before,income('rice'));
  }
  assert.equal(G.troopCap(g,chu),1100);
  c.faction=1;
  const o=g.officers[qi];
  for (const source of ['player','corps','ai']) {
    assert.deepEqual(G.draftRate(g,capital,source),{cost:16,gain:100});
    Object.assign(capital,{gold:500,reserve:0});
    G.conscript(g,capital.id,2,source);
    assert.deepEqual([capital.gold,capital.reserve],[468,200]);
    o.int=61;
    c.gold=1000;
    if (source==='ai') {
      assert.ok(DO.study(g,c,()=>0));
      assert.equal(o.int,68);
      continue;
    }
    assert.deepEqual(studyNeed(g,qi,true,c),{n:3,gold:30});
    const seed=g.seed,expected=Math.floor((6+G.rng(g)(5))*3/2);
    g.seed=seed;
    const result=G.study(g,c.id,qi,source);
    assert.equal(result.gain,expected);
    assert.equal(o.int,61+expected);
    o.int=80;
    assert.equal(G.study(g,c.id,qi,source).code,'full');
  }
});

test('Yan raises only valid persuasion rolls and preserves high starting loyalty',async()=>{
  await install();
  const g=start(),city=g.cities[6],officer=g.officers[qi];
  for (const source of ['player','corps','ai']) {
    const rate=action=>successRate(g,20,action,city,yan,qi,source);
    officer.loyalty=source==='ai' ? 69 : 75;
    assert.equal(rate('hire'),35);
    assert.equal(rate('lure'),35);
    assert.equal(rate('sow'),20);
    officer.loyalty++;
    assert.equal(rate('lure'),20);
  }
  for (const loyalty of [75,98]) {
    officer.loyalty=loyalty;
    mods.emit('officer.recruited',g,{officer,city});
    assert.equal(officer.loyalty,Math.max(loyalty,85));
  }
});

test('Yan recruits receive a real 15-point adjustment in contested searches and AI candidate rolls',async()=>{
  await install();
  const seen=[];
  await mods.install({id:'trace'},{register(m){
    m.modify('command.successRate',(n,{source})=>{seen.push([source,n]);},{actions:['hire']});
  }});
  const data=structuredClone(base);
  const candidate=86;
  data.search_table[6]=[candidate];
  data.officers[candidate].year=-270;
  for (const row of Object.values(data.search_outcomes)) row.fill(5);
  for (const source of ['player','corps']) {
    const g=start(campaign,data);
    g.seed=1;
    G.search(g,6,yan,source);
    assert.deepEqual(seen.at(-1),[source,33.75]);
  }
  const g=start(campaign,data);
  housekeeping(g,6,()=>0,()=>true);
  assert.ok(seen.some(([source,rate])=>source==='ai' && rate===25));
  assert.equal(G.factionOf(g,candidate),6);
  assert.ok(g.officers[candidate].loyalty>=85);
});

test('A minor state loses income and defense boosts upon taking its fourth city. A major power never gets them',async()=>{
  await install();
  const data=structuredClone(base);
  data.factions[6].key='zg_wei_minor';
  const g=start(campaign,data),city=g.cities[6];
  const income=kind=>mods.modify('city.income',g,100,{city,kind});
  assert.equal(G.citiesOf(g,6).length,3);
  assert.equal(income('gold'),130);
  assert.equal(income('rice'),130);
  assert.equal(slots(g,yan).some(k=>k.startsWith(id+'/')),false);
  const hit=()=>{
    const b=board(g,han,yan);
    return b.attack(squad(b,'a','inf'),squad(b,'d','inf'),false).dmg;
  };
  assert.equal(hit(),34);
  g.cities[0].faction=6;
  assert.equal(income('rice'),100);
  assert.equal(hit(),40);
  assert.equal(mods.modify('city.income',g,100,{city:g.cities[2],kind:'gold'}),100);
});

test('Military affiliation survives both removal from cities and a battlefield defection across a save',async()=>{
  await install();
  const g=start(),who=g.cities[15].officers[1];
  g.officers[who].soldiers=400;
  const war=setupWar(g,{from:14,to:15,ids:[g.cities[14].officers[0]],commander:g.cities[14].officers[0],gold:0,rice:100});
  const f=new Field(g,war,'att');
  assert.equal(G.factionOf(g,who),G.NONE);
  assert.equal(G.troopCap(g,who),1100);
  assert.ok(slots(g,who).includes(longbow));
  f.defect(f.units.find(u=>u.id===who),'att');
  const saved=JSON.parse(JSON.stringify(g));
  mods.start(saved,true);
  assert.equal(G.troopCap(saved,who),1000);
  assert.ok(slots(saved,who).includes(raider));
  assert.ok(cards(saved,who)[0].render().includes('秦锐士'));
  mods.emit('war.end',saved,{war});
  assert.deepEqual(slots(saved,who),G.baseTroopComposition(saved,who));
});

test('Whole-war estimates include base attack and defense only once, plus conditional and nation-wide perks',async()=>{
  await install();
  const g=start();
  const factors=[1.3*2*1.1,1.15*1.25*2,1.5*1.25*1.2*1.15,1.25,0.75*2*1.2,1.5*1.2,1.3*1.25*1.4];
  for (const [f,who] of people.entries()) {
    Object.assign(g.officers[who],{war:90,soldiers:1000,level:3,exp:0});
    const detail={faction:f,officer:g.officers[who],troop:keys[f],kind:G.troopInfo(keys[f]).base,side:'att'};
    const spec=G.troopInfo(keys[f]);
    const amount=mods.modify('war.autoTroopStrength',g,100*Math.sqrt(spec.attack*spec.defense),detail);
    assert.ok(Math.abs(amount-100*Math.sqrt(factors[f]))<1e-6);
  }
  const strengths=autoStrengths(g,{attacker:0,defender:3,att:{ids:[wei]},def:{ids:[chu]}});
  assert.deepEqual(strengths,{att:20,def:19});
});

test('Chu capacity and Yan recruitment bonuses stack with titles in either installation order',async()=>{
  for (const first of [true,false]) {
    if (first) await install();
    await mods.install({id:'officer-titles'},titles);
    if (!first) await install();
    const g=start();
    g.officerStats={[chu]:{'war.victories':10},[yan]:{'mission.hire':6}};
    mods.start(g,true);
    assert.equal(G.troopCap(g,chu),1400);
    g.officers[qi].loyalty=70;
    assert.equal(successRate(g,10,'lure',g.cities[6],yan,qi),34);
    assert.deepEqual(mods.errors,[]);
    mods.dispose();
  }
});
