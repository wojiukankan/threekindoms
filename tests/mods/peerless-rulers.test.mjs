import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Field} from '../../engine/core/battle/field.js';
import {autoBattle,resolveWar,setupWar} from '../../engine/core/battle/warcore.js';
import {housekeeping} from '../../engine/core/turn/ai.js';
import {mods} from '../../engine/mod/runtime.js';
import {successRate} from '../../mods/vanilla/rulesets/vanilla/command-hooks.js';
import * as warlike from '../../mods/vanilla/gameplay/warlike-ai/main.js';
import * as corps from '../../mods/wojiukankan/gameplay/corps/main.js';
import * as heroes from '../../mods/wojiukankan/gameplay/peerless-officers/main.js';
import * as titles from '../../mods/wojiukankan/gameplay/officer-titles/main.js';

G.setData((await readOpening()).data);
mods.services.G=G;
const who=key=>G.entityId('officers',key);
const cao=who('cao_cao'),liu=who('liu_bei');
const install=()=>mods.install({id:'peerless-officers',labels:{reserveGain:'credited {n}'}},heroes);
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

function start(player=4) {
  const g=G.newGame(player,2,37);
  mods.start(g,false,{}, {corps:{autonomy:true}});
  return g;
}

test('ambition: faction and personal rates replace each other, also in AI and delegated battles',async()=>{
  await mods.install({id:'warlike-ai',storage:'record'},warlike);
  await install();
  for (const ruler of [true,false]) for (const present of [false,true]) {
    const g=start(),to=g.cities[12],before=to.reserve;
    g.warlike=true;
    if (!ruler) g.factions[2].ruler=g.cities[11].officers[2];
    const commander=who('yu_jin'),ids=present ? [commander,cao] : [commander];
    for (const id of to.officers) Object.assign(g.officers[id],{loyalty:100,soldiers:667,hp:50});
    to.rice=0; // force a win, with 334 soldiers lost by each enemy officer
    const war=setupWar(g,{from:11,to:12,ids,commander,gold:0,rice:100});
    if (!present) war.corpsId=1;
    const result=autoBattle(g,war);
    assert.equal(result.winner,2);
    assert.equal(result.losses.def,1670);
    const gain=present ? 501 : ruler ? 250 : 0;
    assert.equal(result.reserveReward.gain,gain);
    assert.equal(to.reserve,before+gain);
    assert.ok(g.warlikeFought.includes(commander));
  }
});

test('ambition: a defensive win reports only what fit in storage, and no bonus follows a captured loser',async()=>{
  await install();
  for (const win of [true,false]) {
    const g=start(2),to=g.cities[11],id=who('lv_bu');
    to.reserve=9992;
    const war=setupWar(g,{from:12,to:11,ids:[id],commander:id,gold:0,rice:100});
    const field=new Field(g,war,'def'),a=field.side('att')[0],d=field.side('def')[0];
    assert.equal(d.id,cao);
    field.tickDamage(d,a,15,100);
    field.tickDamage(a,d,15,100);
    if (!win) Object.assign(d,{gone:true,fate:'captured',capturedBy:'att'});
    field.end(win?'att':'def',win?'timeout':'commander');
    const settlement=field.result(),result=resolveWar(g,war,settlement);
    assert.equal(result.reserveReward.requested,win ? 30 : 0);
    for (let i=0;i<2;i++) {
      const rows=mods.provide('war.results',g,{war,settlement,result,side:'def',win});
      assert.deepEqual(rows,win ? [{label:'credited 8'}] : []);
    }
    assert.equal(to.reserve,win ? 10000 : 9992);
  }
});

test('benevolence: one extra ruler book, no extra corps books, and loyalty follows the serving officer after succession',async()=>{
  await mods.install({id:'corps'},corps);
  await install();
  const g=start(),home=g.cities[2],other=g.cities[1],guan=who('guan_yu'),zhang=who('zhang_fei');
  other.faction=4;
  const leader=other.officers[0];
  g.mods.corps.data.groups=[{id:1,ids:[other.id],leader,books:0,orders:[]}];
  assert.equal(G.books(g,4),4);
  assert.equal(G.books(g,2),3);
  await mods.sequence('faction.turnStart',g,{faction:4});
  assert.equal(g.mods.corps.data.groups[0].books,1);
  const local=g.officers[zhang],remote=g.officers[leader];
  local.loyalty=97;
  remote.loyalty=60;
  await mods.sequence('month.start',g,{});
  assert.deepEqual(home.officers.map(id=>g.officers[id].loyalty),[100,99,99]);
  assert.equal(remote.loyalty,60);
  g.factions[4].ruler=guan;
  assert.equal(G.books(g,4),3);
  home.officers=home.officers.filter(id=>id!==liu);
  other.officers.push(liu);
  local.loyalty=60;
  g.month++;
  await mods.sequence('month.start',g,{});
  assert.deepEqual([local.loyalty,remote.loyalty],[60,63]);
  g.officers[liu].status=G.RONIN;
  g.month++;
  await mods.sequence('month.start',g,{});
  assert.equal(remote.loyalty,63);
});

for (const first of ['titles','heroes']) test('benevolence: lure stacks with envoy in either load order, '+first+' first',async()=>{
  const loadTitles=()=>mods.install({id:'officer-titles'},titles);
  if (first==='titles') await loadTitles();
  await install();
  if (first==='heroes') await loadTitles();
  const g=start(),c=g.cities[3],id=c.officers[1],target=who('gao_lan');
  c.faction=4; // another city in Liu Bei's faction, another officer executing
  const held=mods.context(mods.plugins.get('officer-titles'),g).titles;
  const rate=(loyalty,source='player',action='lure')=>{
    g.officers[target].loyalty=loyalty;
    return successRate(g,5,action,c,id,target,source);
  };
  assert.equal(rate(75),17);
  held.grant(id,'envoy',3);
  assert.equal(rate(75),26);
  assert.equal(rate(76),5);
  assert.equal(rate(69,'ai'),26);
  assert.equal(rate(70,'ai'),5);
  assert.equal(rate(40,'player','sow'),5);
  g.factions[4].ruler=who('guan_yu');
  assert.equal(rate(75),14);
  g.factions[4].ruler=liu;
  g.seed=35;
  assert.equal(G.lure(g,c.id,id,target).joined,target);
  assert.equal(g.officers[target].loyalty,80);
});

test('benevolence: new recruits and volunteers get at least 80 without raising existing officers on load',async()=>{
  const old=G.newGame(4,2,37);
  const jian=who('jian_yong'),ping=who('guan_ping');
  old.officers[who('zhang_fei')].loyalty=58;
  old.books=1;
  await install();
  for (const seed of [0,1]) {
    const g=structuredClone(old);
    mods.start(g,true);
    assert.equal(g.books,1);
    assert.equal(g.officers[who('zhang_fei')].loyalty,58);
    g.year=190;
    g.officers[jian].loyalty=20;
    g.seed=seed;
    const result=G.search(g,2,liu);
    if (seed===1) {
      assert.equal(result.offer,jian);
      assert.equal(g.officers[jian].loyalty,20);
      assert.equal(G.hire(g,2,jian,result.price,liu).joined,jian);
    } else assert.equal(result.joined,jian);
    assert.equal(g.officers[jian].loyalty,80);
    g.year=198;
    g.officers[ping].loyalty=seed ? 94 : 31;
    assert.equal(G.autoJoin(g,4).id,ping);
    assert.equal(g.officers[ping].loyalty,seed ? 94 : 80);
  }
});

test('benevolence: AI search and warlike ronin recruitment keep the higher loyalty',async()=>{
  await install();
  await mods.install({id:'warlike-ai',storage:'record'},warlike);
  const g=start(2),jian=who('jian_yong');
  assert.equal(G.books(g,4),4);
  g.warlike=true;
  g.year=190;
  g.officers[jian].loyalty=55;
  const ronin=g.officers.find(o=>o.status===G.UNAPPEARED && o.id!==jian);
  Object.assign(ronin,{status:G.RONIN,loyalty:90,loc:2});
  housekeeping(g,4,()=>0,()=>true);
  assert.equal(g.officers[jian].status,G.SERVING);
  assert.equal(g.officers[jian].loyalty,80);
  assert.equal(ronin.status,G.SERVING);
  assert.equal(ronin.loyalty,95);
});
