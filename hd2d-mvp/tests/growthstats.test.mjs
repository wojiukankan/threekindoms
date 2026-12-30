// Optional setup rule: level-ups grow HP conservatively and successful study grows Virtue by bands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../src/core/game.js';

const D = JSON.parse(readFileSync(new URL('../data/game-data.json', import.meta.url)));
G.setData(D);

test('growth stats are unchanged unless the setup rule is enabled', () => {
  const plain = G.newGame(4, 1, 1), id = 0, o = plain.officers[id];
  o.exp = D.rules.level_exp[o.level - 1];
  const hp = o.hp, max = G.maxHp(o), war = o.war;
  G.addExp(plain, id, 0);
  assert.equal(o.war, war + 5); assert.equal(o.hp, hp); assert.equal(G.maxHp(o), max);
});

test('enabled level-up raises HP and preserves missing HP', () => {
  const g = G.newGame(4, 1, 1), id = 0, o = g.officers[id];
  g.growthStats = true; o.exp = D.rules.level_exp[o.level - 1]; o.hp = 60;
  const beforeMax = G.maxHp(o); G.addExp(g, id, 0);
  assert.equal(G.maxHp(o), beforeMax + 2); assert.equal(o.hp, 62);
});

test('enabled study raises Virtue by its band and respects the 75 cap', () => {
  const g = G.newGame(4, 1, 1), cid = D.cities.findIndex((c) => c.facilities.school), id = g.cities[cid].officers[0] ?? g.factions[g.player].ruler, o = g.officers[id];
  g.growthStats = true; g.cities[cid].gold = 9999; o.int = 50; o.virtue = 39;
  assert.equal(G.study(g, cid, id).ok, true); assert.equal(o.virtue, 46);
  o.virtue = 74; assert.equal(G.study(g, cid, id).ok, true); assert.equal(o.virtue, 75);
});
