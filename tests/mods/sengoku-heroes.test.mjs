import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical,GW,GH} from '../../engine/core/battle/tactical.js';
import {autoStrengths} from '../../engine/core/battle/armies.js';
import {Field} from '../../engine/core/battle/field.js';
import {autoBattle,resolveWar,setupWar} from '../../engine/core/battle/warcore.js';
import {mods} from '../../engine/mod/runtime.js';
import {civilGain} from '../../mods/vanilla/rulesets/vanilla/city-hooks.js';
import {successRate} from '../../mods/vanilla/rulesets/vanilla/command-hooks.js';
import * as heroes from '../../mods/wojiukankan/gameplay/japan-sengoku-heroes/main.js';
import * as elite from '../../mods/wojiukankan/gameplay/elite-troops/main.js';
import * as peerless from '../../mods/wojiukankan/gameplay/peerless-officers/main.js';
import * as titles from '../../mods/wojiukankan/gameplay/officer-titles/main.js';

const labels=JSON.parse(readFileSync(new URL('../../mods/wojiukankan/gameplay/japan-sengoku-heroes/locales/strings.json',import.meta.url)));
const id='japan-sengoku-heroes', gun=id+'/teppo', crossbow='elite-troops/crossbow';
const campaign={scenario:'japan-sengoku-test',map:{id:'japan-sengoku',version:'1.0.0'}};
const original=(await readOpening()).data;
const base=structuredClone(original);
// Swap only the keys. Hold deployment, RNG and equipment constant and use
// the same opening for tests where just the map or the scenario changes.
const [oda,ieyasu,shingen]=base.cities[11].officers;
const [hideyoshi,kenshin,yukimura]=base.cities[2].officers;
const [plain,enemy]=base.cities[12].officers;
const officers=[
  [oda,'oda_nobunaga','demon'],[shingen,'takeda_shingen','banner'],[kenshin,'uesugi_kenshin','god'],
  [ieyasu,'tokugawa_ieyasu','patience'],[hideyoshi,'toyotomi_hideyoshi','unifier'],[yukimura,'sanada_yukimura','bravest'],
];
for (const [who,key] of officers) base.officers[who].key='sg_'+key;
mods.services.G=G;
mods.services.ui={h:(_tag,_attrs,...kids)=>kids.filter(Boolean).join('')};
afterEach(()=>{assert.deepEqual(mods.errors,[]); mods.dispose();});

async function install(lang='zh-Hans') {
  await mods.install({id,labels:labels[lang]},heroes);
}
function start(source=campaign,data=base,player=2) {
  G.setData(data,source);
  const g=G.newGame(player,1,37);
  mods.start(g,false);
  return g;
}
function board(g,left,right=plain) {
  for (const who of [left,right]) Object.assign(g.officers[who],{level:8,soldiers:1000,war:97,hp:100,army:'plain'});
  const b=new Tactical(g,left,right,2,G.rng(g),{human:'a'});
  b.map=Array.from({length:GH},()=>Array(GW).fill(0));
  b.deploy();
  for (const side of Object.values(b.side)) {
    side.F=40;
    side.eq.atk=side.eq.def=side.tp=0;
  }
  for (const u of b.units) Object.assign(u,{x:u.side==='a' ? 1 : 14,y:u.idx});
  return b;
}
const squad=(b,side,key)=>b.units.find(u=>u.side===side && u.troop===key);
const panel=(g,who)=>mods.provide('officer.tabs',g,{officer:g.officers[who]});

test('Sengoku requires both the independent campaign prefix and Japan map, including outside the card UI',async()=>{
  await install();
  for (const source of [{scenario:'vanilla-189'},{...campaign,scenario:'other-1550'},{...campaign,map:'other-map'}]) {
    const g=start(source),b=board(g,shingen,ieyasu);
    assert.deepEqual(G.troopComposition(g,oda),G.baseTroopComposition(g,oda));
    assert.equal(b.attack(squad(b,'a','cav'),squad(b,'d','arc'),false).dmg,40);
    assert.deepEqual(panel(g,oda),[]);
    assert.equal(civilGain(g,g.cities[2],'disaster',8,'player',hideyoshi),8);
  }
  const vanilla=start({scenario:'vanilla-189'},original);
  assert.deepEqual(panel(vanilla,oda),[]);
  assert.deepEqual(G.troopComposition(vanilla,oda),G.baseTroopComposition(vanilla,oda));
});

test('Officer cards present all six traits and generic matchlocks in each language',async()=>{
  for (const lang of ['zh-Hans','ja','en']) {
    const strings=labels[lang];
    await install(lang);
    const g=start({...campaign,map:'japan-sengoku'});
    for (const [who,,trait] of officers) {
      const [tab]=panel(g,who);
      assert.equal(tab.label,strings[trait]);
      assert.ok(tab.render().includes(strings[trait+'.effect']));
    }
    const [soldiers]=panel(g,plain);
    assert.equal(soldiers.label,strings.teppo);
    assert.ok(soldiers.render().includes(strings['teppo.effect']));
    assert.equal(G.troopInfo(gun).name,strings.teppo);
    assert.deepEqual(mods.errors,[]);
    mods.dispose();
  }
});

test('Matchlocks respect saved orders and precede automatic crossbows, even with one free archer slot',async()=>{
  await mods.install({id:'elite-troops'},elite);
  await install();
  await mods.install({id:'peerless-officers'},peerless);
  const g=start();
  Object.assign(g.officers[oda],{war:97,level:8,soldiers:1000});
  const first=()=>G.troopComposition(g,oda).slice(0,4);
  assert.deepEqual(first(),[gun,crossbow,'arc','arc']);
  G.setTroopComposition(g,oda,['arc',crossbow,'inf'],'elite-troops');
  assert.deepEqual(first(),['arc',crossbow,'inf',gun]);
  G.setTroopComposition(g,oda,['arc',crossbow,'inf','arc'],'elite-troops');
  assert.deepEqual(first(),['arc',crossbow,'inf','arc']);
  G.setTroopComposition(g,oda,null,'elite-troops');
  g.officers[oda].level=1;
  assert.deepEqual(G.troopComposition(g,oda,{soldiers:100}),['elite-troops/heavy']);
  assert.deepEqual(G.troopComposition(g,oda,{soldiers:100,side:'d',terrain:5}),[gun]);
  assert.deepEqual(G.troopComposition(g,oda,{soldiers:0}),[]);
});

test('Nobunaga gains an extra tile, stronger shots and local gold income, never extra attacks or rice',async()=>{
  await install();
  const g=start();
  for (const [who,manual] of [[oda,true],[oda,false],[enemy,true],[enemy,false]]) {
    const b=board(g,who),u=squad(b,'a',gun),target=squad(b,'d','arc');
    const range=who===oda ? 6 : 5;
    assert.equal(b.attackRange(u),range);
    assert.equal(b.attackRange(squad(b,'a','arc')),4);
    assert.equal(b.actionState(u).actionsLeft,1);
    Object.assign(u,{x:4,y:4});
    Object.assign(target,{x:4+range,y:4});
    b.queue=b.queue.filter(v=>v===u);
    const next=b.step(manual);
    const shot=manual ? b.perform({type:'attack',target}) : next;
    assert.equal(shot.t,target);
    assert.equal(shot.ranged,true);
    assert.equal(shot.dmg,who===oda ? 50 : 36);
    assert.equal(b.queue.length,0);
  }
  const city=g.cities[11],income=kind=>G.previewCityIncome(g,city,kind).amount;
  city.officers.reverse();
  const gold=income('gold'),rice=income('rice');
  city.officers.reverse();
  assert.equal(income('gold'),Math.floor(gold*5/4));
  assert.equal(income('rice'),rice);
  const before=city.gold;
  G.income(g,'gold');
  assert.equal(city.gold-before,Math.floor(gold*5/4));
});

test('Shingen boosts cavalry including horse archers and moves for one less AP on the field',async()=>{
  await install();
  await mods.install({id:'elite-troops'},elite);
  const g=start(),b=board(g,shingen);
  const target=squad(b,'d','arc');
  assert.equal(b.attack(squad(b,'a','cav'),target,false).dmg,56);
  assert.equal(b.attack(squad(b,'a','elite-troops/horsebow'),target,true).dmg,33);
  assert.equal(b.attack(squad(b,'a',gun),squad(b,'d',gun),true).dmg,36);
  const war=setupWar(g,{from:11,to:12,ids:[shingen,oda],commander:shingen,gold:0,rice:200});
  const f=new Field(g,war,'att'),[leader,other]=f.side('att');
  for (const who of [oda,shingen]) Object.assign(g.officers[who],{soldiers:400,army:'plain'});
  f.villages=[];
  for (let terrain=0;terrain<6;terrain++) {
    f.terr=()=>terrain;
    assert.equal(f.cost(leader,2,2),Math.max(1,f.cost(other,2,2)-1));
  }
});

test('Kenshin stacks morale, Ieyasu resists hits, and Yukimura recalculates after both losses and recovery',async()=>{
  await install();
  const g=start(), b=board(g,kenshin,ieyasu);
  const u=squad(b,'a','cav');
  assert.equal(b.getEffectStrength('morale',u),12);
  assert.equal(b.attack(u,squad(b,'d','arc'),false).dmg,49);
  assert.equal(b.attack(b.gen('a'),squad(b,'d',gun),false).dmg,49);
  assert.equal(b.attack(b.gen('d'),squad(b,'a','arc'),false).dmg,40);
  b.addEffect('morale',{side:'a',strength:8,source:'extra',duration:2});
  assert.equal(b.getEffectStrength('morale',u),20);
  const s=board(g,yukimura),hero=s.gen('a');
  const troops=s.units.filter(u=>u.side==='a' && u.kind!=='gen');
  const target=squad(s,'d','arc');
  for (const [count,damage] of [[10,40],[9,40],[8,48],[6,56],[4,64],[2,72],[1,72],[9,40]]) {
    troops.forEach((u,i)=>{u.hp=i<count ? 100 : 0;});
    target.hp=100;
    assert.equal(s.attack(hero,target,false).dmg,damage);
  }
});

test('Yukimura uses the title-adjusted troop cap and rounds damage only after the multiplier',async()=>{
  await mods.install({id:'officer-titles'},titles);
  await install();
  const g=start();
  g.officerStats={[yukimura]:{'war.victories':5}};
  mods.start(g,true);
  assert.equal(G.troopCap(g,yukimura),1200);
  const b=board(g,yukimura),u=b.gen('a'),target=squad(b,'d','arc');
  b.side.a.F=45;
  const troops=b.units.filter(v=>v.side==='a' && v.kind!=='gen');
  troops[0].dead=troops[1].dead=true;
  troops[2].hp=21;
  assert.equal(b.troops('a'),721);
  assert.equal(b.attack(u,target,false).dmg,54);
  troops[2].hp--;
  target.hp=100;
  assert.equal(b.attack(u,target,false).dmg,63);
});

test('Ieyasu recovers only his own losses once, also after resuming, and never after capture',async()=>{
  await install();
  const changes=[];
  await mods.install({id:'probe'},{register:mod=>mod.on('officer.troopsChanged',({officer,before,delta})=>{
    changes.push([officer.id,before,delta]);
  })});
  for (const captured of [false,true]) {
    const initial=start(),city=initial.cities[11];
    city.officers=[ieyasu,oda,shingen];
    initial.officers[ieyasu].soldiers=800;
    initial.officers[oda].soldiers=700;
    const opening=setupWar(initial,{from:12,to:11,ids:[plain],commander:plain,gold:0,rice:100});
    const battle=new Field(initial,opening,'def');
    battle.tickDamage(battle.side('att')[0],battle.units.find(u=>u.id===ieyasu),15,201);
    const {g,war,snapshot}=JSON.parse(JSON.stringify({g:initial,war:opening,snapshot:battle.snapshot()}));
    mods.start(g,true);
    const field=Field.restore(g,war,snapshot),a=field.side('att')[0];
    const d=field.units.find(u=>u.id===ieyasu),ally=field.units.find(u=>u.id===oda);
    field.tickDamage(a,d,15,100);
    field.tickDamage(a,ally,15,200);
    if (captured) Object.assign(d,{gone:true,fate:'captured',capturedBy:'att'});
    field.end(captured ? 'def' : 'att','timeout');
    const settlement=field.result(),result=resolveWar(g,war,settlement);
    assert.equal(g.officers[ieyasu].soldiers,captured ? 499 : 589);
    assert.equal(g.officers[oda].soldiers,500);
    for (let i=0;i<2;i++) assert.deepEqual(mods.provide('war.results',g,{war,settlement,result}),
      captured ? [] : [{label:'德川家康「隐忍」使 90 名伤兵归队。'}]);
    assert.equal(g.mods[id].data.deployed,null);
  }
  assert.deepEqual(changes,[[ieyasu,499,90]]);
});

test('Automatic battles use squad strength and restore Ieyasu’s wounded on the AI side',async()=>{
  await install();
  const g=start(campaign,base,4);
  for (const who of [ieyasu,shingen,plain]) Object.assign(g.officers[who],{war:90,level:8,exp:0,soldiers:1000,hp:50});
  const war=setupWar(g,{from:11,to:12,ids:[ieyasu,shingen],commander:ieyasu,gold:0,rice:100});
  const power=autoStrengths(g,{...war,att:{ids:[shingen]},def:{ids:[plain]}});
  assert.ok(power.att>power.def);
  war.def.rice=0;
  autoBattle(g,war);
  assert.equal(g.officers[ieyasu].soldiers,650);
  assert.equal(g.officers[shingen].soldiers,500);
});

test('Hideyoshi boosts civil work, eligible recruitment rolls and local recruits on both sides',async()=>{
  await install();
  await mods.install({id:'officer-titles'},titles);
  const g=start(),city=g.cities[2];
  for (const source of ['player','ai','corps']) {
    for (const action of ['land','industry','pop','gov','disaster']) {
      assert.equal(civilGain(g,city,action,10,source,hideyoshi),action==='disaster' ? 20 : 15);
      assert.equal(civilGain(g,city,action,10,source,kenshin),10);
    }
    const limit=source==='ai' ? 69 : 75;
    g.officers[enemy].loyalty=limit;
    assert.equal(successRate(g,10,'lure',city,hideyoshi,enemy,source),25);
    assert.equal(successRate(g,10,'sow',city,hideyoshi,enemy,source),10);
    g.officers[enemy].loyalty++;
    assert.equal(successRate(g,10,'lure',city,hideyoshi,enemy,source),10);
  }
  const officer=g.officers[enemy];
  for (const loyalty of [65,95]) {
    officer.loyalty=loyalty;
    mods.emit('officer.recruited',g,{officer,city});
    assert.equal(officer.loyalty,Math.max(80,loyalty));
  }
  officer.loyalty=60;
  mods.emit('officer.recruited',g,{officer,city:g.cities[11]});
  assert.equal(officer.loyalty,60);
});
