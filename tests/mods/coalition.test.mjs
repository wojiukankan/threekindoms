import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readContent } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { mods } from '../../engine/mod/runtime.js';
import { ageTreaties } from '../../mods/vanilla/rulesets/vanilla/relations.js';
import * as coalition from '../../mods/wojiukankan/gameplay/coalition/main.js';

const labels = JSON.parse(readFileSync(new URL(
  '../../mods/wojiukankan/gameplay/coalition/locales/strings.json', import.meta.url)))['zh-Hans'];
const notices = [], treaties = [];
Object.assign(mods.services, { G, log:text => notices.push(text) });
await mods.install({ id:'coalition', version:'1.0.0', labels }, coalition);
await mods.install({ id:'observer' }, { register(mod) {
  mod.on('alliance.created', ({faction,target,duration}) => treaties.push([faction,target,duration]));
} });

async function open(player = 0, scenario = 'hanzhong-219') {
  const {data,source} = await readContent({scenario});
  G.setData(data,source);
  const g = G.newGame(player, 2, 42);
  mods.start(g,false);
  notices.length = treaties.length = 0;
  return g;
}
const start = g => mods.sequence('month.start',g,{year:g.year,month:g.month+1});
async function advance(g, count = 1) {
  for (let i = 0; i < count; i++) {
    if (++g.month === 12) { g.month = 0; g.year++; }
    ageTreaties(g);
    await start(g);
  }
}
const goods = c => [c.gold,c.rice,c.reserve];
const weight = (g,faction) => mods.modify('ai.commandScore',g,4,{faction,action:'attack'});
test.afterEach(() => { mods.exit(); assert.deepEqual(mods.errors,[]); });

test('a third of the entire map, two AI neighbors, and no player membership', async () => {
  const g = await open();
  // Cao Cao has eleven cities. Empty cities still count toward the threshold.
  g.cities[1].faction = g.cities[2].faction = G.NONE;
  assert.equal(G.citiesOf(g,0).length,9);
  await start(g);
  assert.equal(G.relationship(g,1,2),0);
  g.cities[1].faction = 0;
  await advance(g);
  assert.equal(G.relationship(g,1,2),36);
  assert.equal(G.relationship(g,2,1),36);
  assert.equal(treaties.length,1);
  assert.equal(weight(g,0),4);
  assert.equal(weight(g,1),12);
  const lone = await open(1);
  await start(lone);
  assert.equal(weight(lone,2),4);
  assert.equal(treaties.length,0);

  const aiTarget = await open(1,'chibi-208');
  await start(aiTarget);
  assert.equal(weight(aiTarget,0),4);
  assert.equal(weight(aiTarget,1),4);
  assert.equal(weight(aiTarget,2),12);
  assert.equal(G.relationship(aiTarget,1,2),12);
  assert.equal(G.relationship(aiTarget,2,5),36);
});

test('frontier supplies follow roads, respect caps and do not repeat on reload', async () => {
  let g = await open();
  for (const c of g.cities) Object.assign(c,{gold:0,rice:0,reserve:0});
  const c = g.cities;
  Object.assign(c[21],{gold:9900,rice:9900,reserve:9950});
  await start(g);
  assert.deepEqual(goods(c[25]),[700,1350,3200]); // Hanzhong borders Chang'an
  assert.deepEqual(goods(c[26]),[0,0,200]);      // Chengdu is inland
  assert.deepEqual(goods(c[21]),[9999,9999,10000]);
  assert.deepEqual(goods(c[8]),[0,0,0]);
  assert.deepEqual(goods(c[0]),[0,0,0]);
  g = G.upgrade(JSON.parse(JSON.stringify(g)));
  mods.start(g,true);
  await start(g);
  assert.deepEqual(goods(g.cities[25]),[700,1350,3200]);
  assert.equal(notices.length,1);
  assert.equal(treaties.length,1);
  // Taking both Chang'an and Anding moves the front away from Hanzhong.
  g.cities[8].faction = g.cities[7].faction = 1;
  await advance(g);
  assert.deepEqual(goods(g.cities[25]),[700,1350,3400]);
  assert.deepEqual(goods(g.cities[8]),[100,150,200]);
});

test('36 monthly payments, 12 full months off, then a fresh coalition', async () => {
  const g = await open(), rear = g.cities[26];
  rear.reserve = 0;
  await start(g);
  await advance(g,35);
  assert.equal(G.relationship(g,1,2),1);
  assert.equal(rear.reserve,7200);
  assert.equal(weight(g,2),12);
  await advance(g);
  assert.equal(G.relationship(g,1,2),0);
  assert.equal(weight(g,2),4);
  assert.equal(notices.length,2);
  await advance(g,11);
  assert.equal(rear.reserve,7200);
  assert.equal(treaties.length,1);
  await advance(g);
  assert.equal(G.relationship(g,1,2),36);
  assert.equal(rear.reserve,7400);
  assert.equal(treaties.length,2);
});

test('preserves longer treaties, excludes allies of the target and stops funding a defeated campaign', async () => {
  const g = await open(0,'chibi-208');
  g.factions[0].alliance[5] = g.factions[5].alliance[0] = 12;
  g.factions[1].alliance[2] = g.factions[2].alliance[1] = 48;
  await start(g);
  assert.equal(weight(g,5),4);
  assert.equal(weight(g,4),4); // no road to Cao Cao
  assert.equal(G.relationship(g,1,2),48);
  assert.equal(G.relationship(g,2,3),36);
  assert.equal(G.relationship(g,1,3),36);
  assert.equal(treaties.length,2);
  G.destroyFaction(g,0);
  await advance(g);
  assert.equal(weight(g,2),4);
  assert.equal(G.relationship(g,2,3),35);
  assert.equal(G.relationship(g,1,2),47);
});
