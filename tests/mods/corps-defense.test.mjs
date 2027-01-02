import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { aiTurn, aiDomestic } from '../../engine/core/turn/ai.js';
import { Field } from '../../engine/core/battle/field.js';
import { resolveWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';
import * as corps from '../../mods/wojiukankan/gameplay/corps/main.js';
import { create } from '../../mods/wojiukankan/gameplay/corps/manager.js';

G.setData((await readOpening()).data);
const labels = JSON.parse(readFileSync(new URL('../../mods/wojiukankan/gameplay/corps/locales/strings.json',import.meta.url)))['zh-Hans'];

async function defend(field,io) {
  field.end('att','time');
  const result = resolveWar(field.g,field.war,field.result());
  await G.checkFactions(field.g,io,result.adrift);
}

// Liu Bei attacks Yuan Shao's You from Bing. Leave the rest of the opening intact
// so that postwar placement and succession checks run against real garrisons.
async function invade({seed=3,mode,choice=0,installed=true,autonomy=true,ids=[1],capital=false,ai=false}={}) {
  mods.dispose();
  const calls=[], prompts=[];
  if (installed) await mods.install({id:'corps',version:'1',labels},corps);
  await mods.install({id:'observer',version:'1'},{register(mod) {
    for (const event of ['war.start','war.end','ai.turnEnd']) mod.on(event,() => calls.push(event));
  }});
  const g = G.newGame(1,2,seed), source=g.cities[2], target=g.cities[1];
  g.current=4;
  g.factions[g.player].ai=ai;
  source.officers.push(...g.cities[3].officers.splice(1));
  Object.assign(source,{gold:5000,rice:5000});
  for (const id of source.officers) g.officers[id].soldiers=1000;
  if (capital) {
    const seat = g.cities[g.factions[g.player].city];
    [target.officers[0],seat.officers[0]] = [seat.officers[0],target.officers[0]];
    g.factions[g.player].city=target.id;
  }
  mods.services.G=G;
  mods.services.ui={async choice(title,options,text) {
    calls.push('ask');
    prompts.push({title,options,text,guards:target.officers.length});
    return choice;
  }};
  mods.start(g,false,{}, {corps:{autonomy}});
  const data=g.mods?.corps?.data;
  if (data) {
    const group=create(data.groups=[]);
    Object.assign(group,{ids,leader:g.cities[ids[0]].officers[0],books:1,paused:true});
    if (mode) data.war=mode;
  }
  let manual, report, gold;
  const io = {
    async war(war,budget) {
      calls.push('manual');
      const field=new Field(g,war,'def');
      manual=structuredClone({g,war,budget,field:field.snapshot()});
      await defend(field,io);
      gold=source.gold;
    },
    async event(event) {
      calls.push(event.type);
      if (event.type==='autobattle') report=event;
    },
    async afterWar(war,res) {
      calls.push('after');
      assert.equal(war,report.war);
      assert.equal(res,report.res);
      await G.checkFactions(g,io,res.adrift);
      gold=source.gold;
    },
  };
  await aiTurn(g,4,io);
  assert.deepEqual(mods.errors,[]);
  assert.ok(source.gold<gold,'the attacker spends its remaining points on domestic actions');
  return {g,data,manual,report,calls,prompts,io};
}

const automatic=['war.start','war.end','autobattle','after','ai.turnEnd'];
const commanded=['war.start','manual','war.end','ai.turnEnd'];

test('default defense settles a one-city corps once, including loss of its last city',async()=>{
  const {g,data,calls,report}=await invade();
  assert.deepEqual(calls,automatic);
  assert.equal(report.war.city,1);
  assert.equal(report.res.attWins,true);
  assert.equal(g.cities[1].faction,4);
  assert.deepEqual(data.groups,[]);
  assert.equal(g.factions[g.player].ai,false);
});

test('winning automatically retains the district and its orders, including when chosen in the prompt',async()=>{
  const auto=await invade({seed:10,mode:'auto'});
  const ask=await invade({seed:10,mode:'ask',choice:1});
  assert.deepEqual(auto.calls,automatic);
  assert.deepEqual(ask.calls,['ask',...automatic]);
  assert.equal(ask.report.res.attWins,false);
  assert.equal(ask.g.cities[1].faction,ask.g.player);
  assert.equal(ask.data.groups[0].books,1);
  assert.deepEqual(ask.data.groups,auto.data.groups);
  assert.equal(ask.g.seed,auto.g.seed);
  assert.deepEqual(ask.g.cities,auto.g.cities);
});

test('a lost district seat leaves the remaining city with a local commander',async()=>{
  const {g,data,calls}=await invade({ids:[1,3]});
  assert.deepEqual(calls,automatic);
  assert.deepEqual(data.groups[0].ids,[3]);
  assert.ok(g.cities[3].officers.includes(data.groups[0].leader));
  assert.equal(data.groups[0].books,1);
});

test('the defense question replaces the invasion notice and preserves the manual battle and AI budget on resume',async()=>{
  const plain=await invade({mode:'manual'});
  const ask=await invade({mode:'ask'});
  assert.deepEqual(plain.calls,commanded);
  assert.deepEqual(ask.calls,['ask',...commanded]);
  const {g,war,field,budget}=ask.manual;
  assert.deepEqual(budget,{...plain.manual.budget,announced:true});
  assert.equal(budget.faction,4);
  assert.ok(budget.pts>0);
  assert.equal(ask.data.groups[0].books,1);
  const prompt=ask.prompts[0];
  assert.equal(prompt.guards,3);
  assert.deepEqual(prompt.options,[labels.manual,labels.auto]);
  for (const part of [labels.group.replace('{n}','1'),G.cityName(1),G.cityName(2),G.factionName(g,4),G.name(war.att.ids[0])])
    assert.ok(prompt.text.includes(part),part);
  mods.start(g,true);
  const restored=Field.restore(g,war,field);
  assert.equal(restored.human,'def');
  await defend(restored,ask.io);
  aiDomestic(g,budget.faction,budget.pts);
  assert.equal(ask.prompts.length,1);
  assert.deepEqual(g,ask.g);
});

test('direct cities, the capital, disabled autonomy and unloaded corps use the original player defense',async()=>{
  for (const options of [{ids:[3]},{capital:true},{autonomy:false},{installed:false}]) {
    const {calls,manual}=await invade({mode:'ask',...options});
    assert.deepEqual(calls,commanded);
    assert.equal(manual.budget.announced,undefined);
  }
});

test('an AI defender never gets a player prompt',async()=>{
  const {calls}=await invade({mode:'ask',ai:true});
  assert.deepEqual(calls,automatic);
});
