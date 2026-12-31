// Optional plugin: level-ups grow HP conservatively and successful study grows Virtue by bands.
import { readOpening } from '../../tools/database/read_base.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import { DO } from '../../engine/core/turn/ai.js';

const D = (await readOpening()).data;
import { mods } from '../../engine/mod/runtime.js';
import { discover, loadPlugins } from '../../engine/mod/loader.js';
import * as rules from '../../mods/growth-stats/gameplay/growth-stats/rules.js';
G.setData(D);
const catalog = await discover(mods, url => JSON.parse(readFileSync(url)));
await loadPlugins(catalog, { 'growth-stats':{ enabled:true } });
const enable = g => mods.start(g, false);

test('growth bands match the agreed thresholds', () => {
  assert.deepEqual([0, 50, 51, 70, 71, 80, 81, 89, 90].map(rules.growthHpGain), [3, 3, 2, 2, 1, 1, 1, 1, 0]);
  assert.deepEqual([0, 39, 40, 54, 55, 64, 65, 74, 75].map(rules.growthVirtueGain), [7, 7, 6, 6, 4, 4, 2, 2, 0]);
});

test('disabling the plugin restores original growth', async () => {
  await loadPlugins(catalog, {});
  const plain = G.newGame(4, 1, 1), id = 0, o = plain.officers[id];
  mods.start(plain,false);
  o.exp = D.rules.level_exp[o.level - 1];
  const hp = o.hp, max = G.maxHp(o), war = o.war;
  G.addExp(plain, id, 0);
  assert.equal(o.war, war + 5); assert.equal(o.hp, hp); assert.equal(G.maxHp(o), max);
  await loadPlugins(catalog, { 'growth-stats':{ enabled:true } });
});

test('enabled level-up raises HP and preserves missing HP', () => {
  const g = G.newGame(4, 1, 1), id = 0, o = g.officers[id];
  enable(g); o.exp = D.rules.level_exp[o.level - 1]; o.hp = 60;
  const beforeMax = G.maxHp(o); G.addExp(g, id, 0);
  assert.equal(G.maxHp(o), beforeMax + 2); assert.equal(o.hp, 62);
});

test('enabled level-up caps new HP growth and keeps original HP above the cap', () => {
  const g = G.newGame(4, 1, 1), id = 0, o = g.officers[id];
  enable(g); o.exp = D.rules.level_exp[o.level - 1]; o.maxHp = 84; o.hp = 70;
  G.addExp(g, id, 0);
  assert.equal(o.maxHp, 85); assert.equal(o.hp, 71);
  const high = g.officers[1]; high.exp = D.rules.level_exp[high.level - 1]; high.maxHp = 99; high.hp = 80;
  G.addExp(g, 1, 0); assert.equal(high.maxHp, 99); assert.equal(high.hp, 80);
});

test('enabled study raises Virtue by its band and respects the 75 cap', () => {
  const g = G.newGame(4, 1, 1), cid = D.cities.findIndex((c) => c.facilities.school), id = g.cities[cid].officers[0] ?? g.factions[g.player].ruler, o = g.officers[id];
  enable(g); g.cities[cid].gold = 9999; o.int = 50; o.virtue = 39;
  assert.equal(G.study(g, cid, id).ok, true); assert.equal(o.virtue, 46);
  o.virtue = 74; assert.equal(G.study(g, cid, id).ok, true); assert.equal(o.virtue, 75);
});

test('study keeps the original Int 80 limit and does not grow Virtue on a rejected study', () => {
  const g = G.newGame(4, 1, 1), cid = D.cities.findIndex((c) => c.facilities.school), id = g.cities[cid].officers[0] ?? g.factions[g.player].ruler, o = g.officers[id];
  enable(g); g.cities[cid].gold = 9999; o.int = 80; o.virtue = 20;
  const r = G.study(g, cid, id); assert.equal(r.ok, false); assert.equal(r.code, 'full'); assert.equal(o.virtue, 20);
});

test('computer study also grows Virtue when loaded', () => {
  const g = G.newGame(4, 1, 17);
  enable(g);
  for (const c of g.cities) { c.gold = 9999; for (const id of c.officers) { g.officers[id].int = 50; g.officers[id].virtue = 39; } }
  const before = g.officers.map((o) => o.virtue);
  for (const c of g.cities.filter((c) => c.officers.length && D.cities[c.id].facilities.school)) DO.study(g, c, G.rng(g));
  assert.ok(g.officers.some((o, i) => o.virtue > before[i]), 'enabled AI study should grow at least one Virtue value');
});

test('old false flags cannot disable a loaded plugin, saved caps still apply', () => {
  const game = G.newGame(4,1,12);
  game.growthStats = false;
  game.mods = { 'growth-stats': { version:'1.0.0', settings:{hpCap:81,virtueCap:41},
    secrets:{growth:false}, data:{} } };
  mods.start(game,true);
  assert.ok(!mods.entries('secret').some(e => e.plugin.id === 'growth-stats'));
  const c = game.cities.find(c => c.officers.length && D.cities[c.id].facilities.school);
  const id = c.officers[0], o = game.officers[id];
  Object.assign(o,{ int:40, virtue:39, maxHp:80, level:1, exp:D.rules.level_exp[0] });
  c.gold = 500;
  G.study(game,c.id,id);
  assert.equal(o.virtue,41);
  G.addExp(game,id,0);
  assert.equal(o.maxHp,81);
  assert.deepEqual(game.mods['growth-stats'].settings,{hpCap:81,virtueCap:41});
});
