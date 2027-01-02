import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical,GW,GH} from '../../engine/core/battle/tactical.js';
import {Field,FOREST} from '../../engine/core/battle/field.js';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {autoStrengths} from '../../engine/core/battle/armies.js';
import {aiTurn} from '../../engine/core/turn/ai.js';
import {mods} from '../../engine/mod/runtime.js';
import {civilGain} from '../../mods/vanilla/rulesets/vanilla/city-hooks.js';
import {successRate} from '../../mods/vanilla/rulesets/vanilla/command-hooks.js';
import * as heroes from '../../mods/wojiukankan/gameplay/zhanguo-heroes/main.js';
import * as troops from '../../mods/wojiukankan/gameplay/zhanguo-troops/main.js';
import * as elite from '../../mods/wojiukankan/gameplay/elite-troops/main.js';
import * as titles from '../../mods/wojiukankan/gameplay/officer-titles/main.js';

const id='zhanguo-heroes', campaign={scenario:'zhanguo-260',map:{id:'china-zhanguo'}};
const labels=JSON.parse(readFileSync(new URL('../../mods/wojiukankan/gameplay/zhanguo-heroes/locales/strings.json',import.meta.url)));
// Keep terrain, city IDs and original deployment fixed when comparing perks.
// Do not apply the national bonuses to tests of an individual multiplier.
const base=(await readOpening()).data;
function cast(city,keys) {
  const ids=base.cities[city].officers;
  keys.split(' ').forEach((key,i)=>{ base.officers[ids[i]].key='zg_'+key; });
  return ids;
}
const [ying,wang,bai]=cast(11,'ying_zheng wang_jian bai_qi');
const [qi,lin,tian,lian,wu]=cast(12,'qi_wei_wang lin_xiang_ru tian_dan lian_po wu_qi');
const [zhao,mu,she,pang]=cast(4,'zhao_wu_ling_wang li_mu zhao_she pang_juan');
const [yan,su,zhang]=cast(2,'yan_zhao_wang su_qin zhang_yi');
const [sun,fan,shang]=cast(1,'sun_bin fan_ju shang_yang');
const [han,li,xiang,meng]=cast(3,'han_fei li_si xiang_yan meng_tian');
const [yue,ben]=cast(6,'yue_yi wang_ben');
const [plain,other]=base.cities[25].officers;
Object.assign(mods.services,{G,ui:{h:(_tag,_attrs,...kids)=>kids.join('')}});
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

async function install(lang='zh-Hans') { await mods.install({id:'zhanguo-troops'},troops);
  await mods.install({id,labels:labels[lang]},heroes); }
function start(source=campaign,player=1,data=base) {
  G.setData(data,source);
  const game=G.newGame(player,1,37);
  game.year=-259;
  mods.start(game,false);
  return game;
}
function board(g,left,right=plain,terrain=2) {
  for (const who of [left,right])
    Object.assign(g.officers[who],{level:3,soldiers:1000,war:97,hp:100,army:'plain'});
  const b=new Tactical(g,left,right,terrain,G.rng(g),{human:'a'});
  b.map=Array.from({length:GH},()=>Array(GW).fill(0));
  b.deploy();
  for (const side of Object.values(b.side)) {
    side.F=40;
    side.eq.atk=side.eq.def=side.tp=0;
  }
  return b;
}
const squad=(b,side,key)=>b.units.find(u=>u.side===side && u.troop===key);
const hit=(b,troop='inf',ranged=false)=>b.attack(squad(b,'a',troop),squad(b,'d','arc'),ranged);
const tabs=(g,who)=>mods.provide('officer.tabs',g,{officer:g.officers[who]});

test('Seven States traits and cards require this map and one of the six scenarios',async()=>{
  await install();
  for (const source of [{scenario:'vanilla-189'},{...campaign,map:'japan-sengoku'},{...campaign,scenario:'zhanguo-other'}]) {
    const g=start(source);
    assert.deepEqual(tabs(g,wang),[]);
    assert.equal(G.troopCap(g,wang),1000);
    assert.equal(hit(board(g,bai,lian)).dmg,40);
    assert.equal(civilGain(g,g.cities[1],'land',10,'player',shang),10);
  }
  for (const year of ['356','318','284','260','230','heroes']) {
    const g=start({scenario:'zhanguo-'+year,map:'china-zhanguo'});
    assert.equal(G.troopCap(g,wang),1400);
  }
});

test('Every officer has a localized trait card, with 15 S and 9 A+ specialties',async()=>{
  for (const lang of ['zh-Hans','en','ja']) {
    await install(lang);
    const g=start(),ranks={S:0,'A+':0}, names=new Set();
    const traits=mods.context(mods.plugins.get(id),g).traits;
    for (const officer of base.officers.filter(o=>o.key.startsWith('zg_'))) {
      const [tab]=tabs(g,officer.id);
      const key=traits.listOf(officer.id)[0].key.split('/')[1];
      assert.equal(tab.label,labels[lang][key]);
      names.add(tab.label);
      const text=tab.render();
      assert.ok(text.includes(labels[lang][key+'.effect']));
      ranks[text.split(' · ')[0]]++;
    }
    assert.equal(names.size,24);
    assert.deepEqual(ranks,{S:15,'A+':9});
    assert.deepEqual(tabs(g,plain),[]);
    assert.deepEqual(mods.errors,[]);
    mods.dispose();
  }
});

test('Bai Qi adds five points per destroyed squad, shared across his force, capped and reset next battle',async()=>{
  await install();
  const g=start(),b=board(g,bai),targets=b.units.filter(v=>v.side==='d' && v.kind!=='gen');
  const probe=targets.find(u=>u.kind==='arc');
  for (const [i,target] of targets.filter(u=>u!==probe).entries()) {
    probe.hp=100;
    assert.equal(b.attack(b.gen('a'),probe,false).dmg,56+2*Math.min(8,i));
    target.hp=1;
    assert.equal(b.attack(squad(b,'a','inf'),target,false).kill,true);
  }
  probe.hp=100;
  assert.equal(b.attack(squad(b,'a','cav'),probe,false).dmg,72);
  assert.equal(hit(board(g,bai)).dmg,56);
});

test('Wang Jian stacks with Ying Zheng and titles. Lian Po uses only the better castle reduction',async()=>{
  await mods.install({id:'officer-titles'},titles);
  await install();
  const g=start();
  assert.equal(G.troopCap(g,wang),1400);
  assert.equal(G.troopCap(g,bai),1100);
  assert.equal(G.troopCap(g,meng),1300);
  assert.equal(hit(board(g,plain,wang)).dmg,32);
  assert.equal(hit(board(g,plain,lian)).dmg,30);
  assert.equal(hit(board(g,plain,lian,5)).dmg,22);
  assert.equal(hit(board(g,lian,plain,5)).dmg,40);
  g.officerStats={[wang]:{'war.victories':10},[lian]:{'war.defended':5}};
  mods.start(g,true);
  assert.equal(G.troopCap(g,wang),1700);
  const b=board(g,plain,lian,5);
  b.side.a.F=100;
  assert.equal(hit(b).dmg,41);
  g.factions[2].ruler=bai;
  assert.equal(G.troopCap(g,wang),1600);
});

test('Li Mu, Wu Qi, Zhao She and Meng Tian respect troop kinds and action limits',async()=>{
  await mods.install({id:'elite-troops'},elite);
  await install();
  const g=start(),b=board(g,mu,wu);
  const horse=squad(b,'a','elite-troops/horsebow');
  assert.equal(b.actionState(horse).actionsLeft,3);
  assert.equal(b.actionState(horse).rangedLeft,1);
  assert.equal(b.actionState(squad(b,'a','cav')).actionsLeft,3);
  assert.equal(b.actionState(squad(b,'d','inf')).attacksLeft,2);
  assert.equal(b.actionState(squad(b,'d','elite-troops/heavy')).attacksLeft,2);
  assert.equal(b.attack(squad(b,'d','inf'),squad(b,'a','arc'),false).dmg,52);
  const cav=squad(b,'a','cav');
  assert.equal(b.actionState(cav).attacksLeft,2);
  b.round=2; b.buildQueue();
  assert.equal(b.actionState(cav).actionsLeft,2);
  b.round=3; b.buildQueue();
  assert.equal(b.actionState(cav).actionsLeft,3);
  const c=board(g,she),inf=c.actionState(squad(c,'a','inf')),gen=c.actionState(c.gen('a'));
  assert.deepEqual([inf.actionsLeft,inf.attacksLeft,gen.actionsLeft,gen.attacksLeft],[2,1,2,2]);
  for (const round of [4,5]) {
    c.round=round; c.buildQueue();
    assert.equal(c.actionState(squad(c,'a','inf')).actionsLeft,round===4 ? 2 : 1);
    assert.equal(c.actionState(squad(c,'a','cav')).actionsLeft,round===4 ? 3 : 2);
    assert.equal(c.actionState(squad(c,'a','arc')).actionsLeft,1);
  }
  assert.equal(hit(c).dmg,40);
  assert.equal(hit(board(g,meng),'cav').dmg,54);
  assert.equal(hit(board(g,meng),'inf').dmg,40);
});

test('Yue Yi, Xiang Yan, Pang Juan and Wang Ben distinguish siege, melee and invasion',async()=>{
  await install();
  const g=start();
  assert.equal(hit(board(g,yue)).dmg,50);
  assert.equal(hit(board(g,yue,plain,5)).dmg,64);
  const b=board(g,ben,xiang);
  assert.equal(b.getEffectStrength('morale',b.gen('d')),25);
  assert.equal(b.attackRange(squad(b,'a','arc')),5);
  assert.equal(hit(b).dmg,44);
  b.side.a.fieldUnit={side:'def'};
  assert.equal(hit(b).dmg,32);
  assert.equal(hit(board(g,plain,xiang),'arc',true).dmg,28);
  for (const troop of ['inf','gen','arc','cav']) {
    const c=board(g,plain,pang),a=squad(c,'a','inf'),t=squad(c,'d',troop);
    Object.assign(a,{x:5,y:4});
    Object.assign(t,{x:6,y:4});
    const {counter}=c.attack(a,t,false);
    assert.equal(!!counter,['inf','gen'].includes(troop));
    if (counter) assert.ok(counter.isCounter && !counter.counter);
  }
  assert.equal(hit(board(g,pang)).dmg,50);
});

test('Tian Dan advances only soldiers. A miss leaves the first-hit bonus for this squad',async()=>{
  let hitChance=0;
  await mods.install({id:'chance'},{register:m=>m.modify('unit.hitChance',()=>hitChance)});
  await install();
  const g=start(),b=board(g,tian),normal=board(g,plain,other);
  const dx=b.units.filter(u=>u.side==='a').map((u,i)=>u.x-normal.units[i].x);
  assert.equal(dx[0],0);
  assert.ok(dx.includes(3) && dx.every(n=>n>=0 && n<=3));
  assert.equal(hit(b).miss,true);
  hitChance=100;
  assert.equal(hit(b).dmg,80);
  const t=squad(b,'d','inf');
  assert.equal(b.attack(squad(b,'a','inf'),t,false).dmg,40);
  assert.equal(b.attack(b.gen('a'),t,false).dmg,40);
  const fresh=b.live.find(v=>v.side==='d' && v.kind==='arc');
  fresh.hp=100;
  assert.equal(b.attack(squad(b,'a','cav'),fresh,false).dmg,80);
});

test('Sun Bin strengthens troop damage only. Lin Xiangru halves actual odds within two tiles',async()=>{
  await install();
  const g=start();
  const f=new Field(g,setupWar(g,{from:1,to:2,ids:[sun,fan],commander:sun,gold:100,rice:500}),'att');
  const [u,v]=f.side('att'),[t,guard]=f.side('def');
  Object.assign(u,{x:5,y:5});
  Object.assign(v,{x:6,y:5});
  Object.assign(t,{x:8,y:5});
  Object.assign(guard,{id:lin,x:10,y:7});
  f.units=[u,v,t,guard];
  for (const row of f.units) Object.assign(f.O(row.id),{int:row.side==='att' ? 95 : 65,level:7,soldiers:1000});
  f.terr=()=>FOREST;
  f.pool.att=80;
  f.r=()=>0;
  const half=f.strategyProbability(u,0,t);
  assert.ok(half>0);
  guard.x++;
  assert.equal(f.strategyProbability(u,0,t),half*2);
  guard.x--;
  const self=f.strategyProbability(u,0,guard);
  guard.id=other;
  Object.assign(f.O(other),{int:65,level:7,soldiers:1000});
  assert.equal(f.strategyProbability(u,0,guard),self*2);
  guard.id=lin;
  guard.gone=true;
  assert.equal(f.strategyProbability(u,0,t),half*2);
  assert.equal(f.strategyCost(u,0),3);
  assert.equal(f.strategyCost(v,0),5);
  assert.equal(f.cast(u,0,t).hits[0].soldiers,-218);
  assert.equal(f.pool.att,77);
  assert.equal(f.tickDamage(u,t,11,101),126);
  assert.equal(f.tickDamage(v,t,11,101),101);
  f.chest('def').rice=1000;
  assert.equal(f.cast(u,5,t).hits[0].rice,-119);
  const b=board(g,fan);
  b.war=f.war;
  assert.equal(hit(b).dmg,52);
  b.war={...f.war,from:11};
  assert.equal(hit(b).dmg,40);
});

test('Shang Yang, Li Si and Han Fei distinguish executor from governor and preserve loyalty 100',async()=>{
  await install();
  const g=start(),c=g.cities[3];
  for (const source of ['player','corps','ai']) {
    for (const action of ['land','industry','pop','gov','disaster']) {
      const gain=who=>civilGain(g,c,action,10,source,who);
      assert.equal(gain(shang),['gov','disaster'].includes(action) ? 10 : 20);
      assert.equal(gain(li),18);
      assert.equal(gain(han),10);
    }
  }
  const income=kind=>G.previewCityIncome(g,c,kind).amount;
  c.officers[0]=plain;
  const gold=income('gold'),rice=income('rice');
  for (const [who,gain,riceGain] of [[shang,140,140],[li,135,100],[han,130,130]]) {
    c.officers[0]=who;
    assert.equal(income('gold'),Math.floor(gold*gain/100));
    assert.equal(income('rice'),Math.floor(rice*riceGain/100));
  }
  const values=()=>c.officers.map(who=>g.officers[who].loyalty);
  c.officers.forEach((who,i)=>{g.officers[who].loyalty=[75,98,100,80][i];});
  await mods.sequence('month.start',g,{});
  assert.deepEqual(values(),[79,99,100,84]);
  c.officers.reverse();
  await mods.sequence('month.start',g,{});
  assert.deepEqual(values(),[84,100,99,79]);
});

test('Zhang Yi keeps lure limits. Su Qin halves gold and rice quotes only once and extends both timers',async()=>{
  await install();
  const g=start(),c=g.cities[2];
  for (const source of ['player','ai']) {
    const rate=action=>successRate(g,10,action,c,zhang,plain,source);
    g.officers[plain].loyalty=source==='ai' ? 69 : 75;
    assert.equal(rate('sow'),35);
    assert.equal(rate('lure'),35);
    assert.equal(rate('alliance'),35);
    g.officers[plain].loyalty++;
    assert.equal(rate('lure'),10);
    assert.equal(rate('hire'),10);
  }
  await mods.install({id:'ensure-offer'},{register:m=>m.modify('command.successRate',()=>100)});
  Object.assign(g.officers[su],{int:80,virtue:80});
  Object.assign(g.officers[yan],{int:80,virtue:80});
  const seen=new Set();
  for (let seed=1;seed<20 && seen.size<2;seed++) {
    c.gold=c.rice=1000;
    g.seed=seed;
    const base=G.allianceOffer(g,2,yan,1);
    g.seed=seed;
    const offer=G.allianceOffer(g,2,su,1);
    assert.equal(offer.quote,base.quote/2);
    assert.equal(offer.kind,base.kind);
    seen.add(offer.kind);
    const home=G.officerCity(g,g.factions[1].ruler);
    const before=home[offer.kind];
    const result=G.payAlliance(g,2,1,offer.kind,offer.quote,su);
    assert.match(result.msg,/24/);
    assert.equal(c[offer.kind],1000-offer.quote);
    assert.equal(home[offer.kind],before+offer.quote);
    assert.equal(G.relationship(g,1,4),24);
    assert.equal(G.relationship(g,4,1),24);
    G.breakAlliance(g,4,1);
    G.payAlliance(g,2,1,base.kind,base.quote,yan);
    assert.equal(G.relationship(g,1,4),12);
    G.breakAlliance(g,4,1);
  }
  assert.deepEqual(seen,new Set(['gold','rice']));
});

test('An AI envoy uses the same discounted quote for an actual proposal, payment and 22-month treaty',async()=>{
  await install();
  await mods.install({id:'diplomacy'},{register(m){
    m.modify('ai.commandScore',(_n,{action})=>action==='other' ? 10 : 0);
    m.rules.register('ai.diplomacyDecision',()=>true);
  }});
  const g=start();
  Object.assign(g.cities[0],{faction:1,officers:[g.cities[1].officers.pop()]});
  const home=g.cities[2],dst=g.cities[4];
  home.gold=home.rice=1000;
  const before={gold:dst.gold,rice:dst.rice};
  let offer;
  const io={event:async()=>{},allianceOffer:async(f,kind,cost,months)=>{
    offer={f,kind,cost,months};
    return true;
  }};
  for (let seed=1;seed<=20;seed++) {
    const game=structuredClone(g);
    game.seed=seed;
    await aiTurn(game,4,io);
    if (!offer) continue;
    const {f,kind,cost}=offer;
    assert.equal(f,4);
    assert.equal(offer.months,22);
    assert.equal(cost,(3*4+7)*(kind==='gold' ? 2 : 3));
    assert.equal(game.cities[4][kind],before[kind]+cost);
    assert.equal(G.relationship(game,1,4),22);
    assert.equal(G.relationship(game,4,1),22);
    break;
  }
  assert.ok(offer);
});

test('The four ruler bonuses follow their living factions, including expeditions, defections and restoration',async()=>{
  await install();
  const g=start(),books=f=>mods.modify('faction.bookCount',g,3,{faction:f});
  assert.deepEqual([books(2),books(0),books(4),books(1)],[5,4,4,3]);
  const c=g.cities[2],officer=g.officers[su];
  officer.loyalty=73;
  c.reserve=0;
  mods.emit('officer.recruited',g,{officer,city:c});
  assert.equal(officer.loyalty,95);
  assert.equal(c.reserve,0);
  for (const action of ['hire','lure']) mods.emit('mission.success',g,{city:c,action});
  assert.equal(c.reserve,600);
  c.reserve=9900;
  mods.emit('mission.success',g,{city:c,action:'hire'});
  assert.equal(c.reserve,10000);

  setupWar(g,{from:11,to:12,ids:[wang],commander:wang,gold:0,rice:100});
  const saved=JSON.parse(JSON.stringify(g));
  mods.start(saved,true);
  assert.equal(G.troopCap(saved,wang),1400);
  const gain=who=>{
    const o=saved.officers[who];
    o.exp=0;
    G.addExp(saved,who,101);
    return o.exp;
  };
  assert.equal(gain(wang),101);
  assert.equal(gain(lin),151);
  mods.emit('officer.defected',saved,{officer:saved.officers[wang],source:'battle',faction:0});
  assert.equal(G.troopCap(saved,wang),1300);
  assert.equal(gain(wang),151);
  mods.emit('war.end',saved,{});
  assert.equal(gain(wang),101);
});

test('Automatic strength applies static perks once, without assuming a wall or kill streak',async()=>{
  await install();
  const g=start();
  for (const who of [bai,plain,lian,other]) Object.assign(g.officers[who],{war:90,level:3,exp:0,soldiers:1000});
  const power=(att,def)=>autoStrengths(g,{att:{ids:[att]},def:{ids:[def]}});
  assert.deepEqual(power(plain,other),{att:19,def:19});
  assert.deepEqual(power(bai,lian),{att:20,def:20});
});

test('King Wuling equips one more mounted squad between national and elite promotions, including during war',async()=>{
  await mods.install({id:'elite-troops'},elite);
  await install();
  const data=structuredClone(base);
  data.factions[1].key='zg_zhao';
  data.factions[2].key='zg_qin';
  const horse='zhanguo-troops/zg_horse_archer';
  const g=start(campaign,1,data),o=g.officers[mu];
  Object.assign(o,{level:3,war:97,soldiers:1000});
  const lineup=()=>G.troopComposition(g,mu);
  assert.deepEqual(lineup().slice(-3),[horse,horse,'elite-troops/horsebow']);
  o.soldiers=300;
  assert.deepEqual(lineup(),[horse,horse,'elite-troops/heavy']);
  G.setTroopComposition(g,mu,[null,'inf','inf'],'elite-troops');
  assert.deepEqual(lineup(),[horse,'inf','inf']);
  G.setTroopComposition(g,mu,null,'elite-troops');
  setupWar(g,{from:4,to:2,ids:[mu],commander:mu,gold:0,rice:100});
  assert.deepEqual(lineup(),[horse,horse,'elite-troops/heavy']);
  const b=board(g,mu),u=squad(b,'a',horse);
  assert.equal(b.actionState(u).actionsLeft,3);
  assert.equal(b.actionState(u).rangedLeft,1);
  g.factions[1].ruler=she;
  assert.equal(lineup().filter(key=>key===horse).length,1);
  const c=board(g,bai);
  const raider=squad(c,'a','zhanguo-troops/zg_raider'),target=squad(c,'d','inf');
  c.queue=[];
  target.hp=84;
  assert.equal(c.attack(raider,target,false).kill,true);
  assert.deepEqual(c.queue,[raider]);
  target.dead=false;
  target.hp=100;
  assert.equal(c.attack(raider,target,false).dmg,100);
});
