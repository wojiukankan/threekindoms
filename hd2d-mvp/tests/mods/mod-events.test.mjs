import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import { DO } from '../../engine/core/turn/ai.js';
import { actions } from '../../engine/mod/actions.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData(JSON.parse(readFileSync(new URL('../../data/game-data.json', import.meta.url))));
test('income and domestic hooks share real actions; time events fire once per period', async () => {
  const g = G.newGame(4,1,7), log = [];
  const base = G.income(structuredClone(g), 'rice');
  await mods.install({ id:'sample' }, { register(m) {
    m.modify('city.income', (v,ctx) => ctx.kind === 'rice' ? 2*v : v);
    m.on('city.developed', ({source}) => log.push(source));
    m.on('year.start', ({year}) => log.push(year));
    m.on('month.start', async ({month}) => { await Promise.resolve(); log.push(month); });
  } });
  assert.deepEqual(G.income(g,'rice'), base.map(([id,v]) => [id,v*2]));
  const c = g.cities.find(c => c.officers.length);
  c.gold = 500; c.land = 100;
  G.develop(g, c.id, c.officers[0], 'land', 10);
  actions(G,g).city.develop(c.id, c.officers[0], 'land', 10);
  DO.land(g,c,G.rng(g));
  g.factions.forEach(f => f.ai = true);
  await G.run(g, { async event(){}, async aiTurn(){ if (g.month === 1) g.over = {}; } });
  assert.deepEqual(log, ['player','mod','ai',189,1,2]);
  mods.dispose();
});
