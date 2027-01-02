import test from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { aiTurn } from '../../engine/core/turn/ai.js';
import { mods } from '../../engine/mod/runtime.js';
import * as warlike from '../../mods/vanilla/gameplay/warlike-ai/main.js';
import * as coalition from '../../mods/wojiukankan/gameplay/coalition/main.js';

G.setData((await readOpening()).data);
Object.assign(mods.services, { G, rng:G.rng, log() {} });

function frontier() {
  const g = G.newGame(0, 2, 1), c = g.cities;
  g.warlike = true;
  // Split the player's two garrisons across exactly ten of the thirty cities.
  const guards = [...c[8].officers.splice(1), ...c[12].officers.splice(1)];
  for (const id of [0, 10, 13, 18, 21, 22, 23, 24])
    Object.assign(c[id], { faction:g.player, officers:[guards.pop()] });

  // From city 2, faction 4 can reach ally 1, the player at 8, and a much
  // weaker rival at 5. Rival 6 has a treaty with the player and stays out.
  g.factions[0].alliance[6] = g.factions[6].alliance[0] = 12;
  Object.assign(c[5], { faction:6, officers:[c[6].officers.pop()] });
  c[2].officers.push(...c[1].officers.splice(1), ...c[3].officers.splice(1), ...c[4].officers.splice(2));
  Object.assign(c[2], { gold:2500, rice:3000 });
  for (const id of [...c[2].officers, ...c[8].officers]) g.officers[id].soldiers = 1000;
  g.officers[c[5].officers[0]].soldiers = 50;
  return g;
}

async function play(order) {
  mods.dispose();
  for (const plugin of order) {
    const meta = plugin === warlike ? { id:'warlike-ai', storage:'record' } : { id:'coalition' };
    await mods.install(meta, plugin);
  }
  const scores = {}, marches = [];
  await mods.install({ id:'observer' }, { register(m) {
    m.modify('ai.commandScore', (value, { faction, action }) => {
      (scores[faction] ??= {})[action] = value;
    }, { priority:10000 });
    m.on('war.start', ({ war }) => marches.push([war.attacker, war.defender, war.city]));
  } });
  const g = frontier();
  mods.start(g, false);
  await mods.sequence('month.start', g, { year:g.year, month:g.month + 1 });
  const peace = [G.relationship(g, 4, 1), G.relationship(g, 1, 4)];
  const income = {};
  for (const kind of ['gold', 'rice']) income[kind] = new Map(G.income(structuredClone(g), kind));
  const io = { async event() {}, async war() {}, async afterWar() {}, async allianceOffer() { return false; } };
  // Give each AI the same board and random stream, independent of the other turn.
  for (const f of [4, 6]) await aiTurn(structuredClone(g), f, io);
  assert.deepEqual(mods.errors, []);
  return { scores, peace, income, march:marches.find(([attacker]) => attacker === 4) };
}

test('coalition stacks with warlike AI in either load order and redirects its actual march', async t => {
  t.after(() => mods.dispose());
  const base = await play([warlike]);
  assert.deepEqual(base.march, [4, 6, 5]);
  assert.deepEqual(base.peace, [0, 0]);
  for (const order of [[warlike, coalition], [coalition, warlike]]) {
    const result = await play(order);
    assert.deepEqual(result.march, [4, 0, 8]);
    assert.ok(result.peace.every(months => months > 0));
    assert.deepEqual(result.scores[4], { ...base.scores[4], attack:3 * base.scores[4].attack });
    assert.deepEqual(result.scores[6], base.scores[6]);
    for (const kind of ['gold', 'rice']) {
      for (const city of [1, 2, 4]) assert.equal(result.income[kind].get(city), 2 * base.income[kind].get(city));
      for (const city of [5, 8, 19]) assert.equal(result.income[kind].get(city), base.income[kind].get(city));
    }
  }
});
