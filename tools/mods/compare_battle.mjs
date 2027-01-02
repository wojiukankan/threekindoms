// Run from the current repository root:
// node tools/mods/compare_battle.mjs <old-repo> [--bench]
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const [oldRoot, option] = process.argv.slice(2);
const count = 720, ids = [38, 51];
const tactics = ['fire', 'morale', 'xbow', 'taunt', 'blast', 'bind'];

async function load(root) {
  const local = file => import(pathToFileURL(resolve(root, file)));
  const { readOpening } = await local('tools/database/read_base.mjs');
  const G = await local('engine/core/game/game.js');
  const { Tactical } = await local('engine/core/battle/tactical.js');
  G.setData((await readOpening('vanilla-189')).data);

  return function run(i, timed = false) {
    const g = G.newGame(4, i % 3, 1000 + i);
    for (const id of ids) Object.assign(g.officers[id], {
      level:1 + (i + id) % 8, war:50 + i * id % 49, soldiers:20 + i * id % 981,
      hp:50 + i * id % 51, int:75 + i * id % 26,
    });
    const human = [null, 'a', 'd'][Math.floor(i / 6) % 3];
    const rng = G.rng(g), draws = [];
    const roll = timed ? rng : n => {
      const value = rng(n);
      draws.push(n, value);
      return value;
    };
    const start = timed ? performance.now() : 0;
    const battle = new Tactical(g, ids[0], ids[1], i % 6, roll, { human });
    battle.deploy();
    battle.side.a.tp = battle.side.d.tp = 30;
    if (i % 2 === 0) battle.tactic('a', tactics[i / 2 % tactics.length]);
    const result = battle.runAuto();
    if (timed) return performance.now() - start;
    return { result, officers:ids.map(id => g.officers[id]), draws, seed:g.seed };
  };
}

if (!oldRoot || oldRoot === '--help') {
  console.log('Usage: node tools/mods/compare_battle.mjs <old-repo> [--bench]');
} else {
  const old = await load(oldRoot), current = await load('.');
  let different = 0;
  for (let i = 0; i < count; i++) {
    const a = old(i), b = current(i);
    const changes = Object.keys(a).filter(k => !isDeepStrictEqual(a[k], b[k]));
    if (changes.length && ++different <= 5) console.log('Mismatch at seed', 1000 + i, changes.join(', '));
  }
  console.log(count - different + '/' + count, 'matched (results, officers, random draws, final seed)');

  if (option === '--bench') {
    // Exclude loading, game setup and draw tracing. Alternate which build runs first.
    const builds = [{ name:'old', run:old, samples:[] }, { name:'current', run:current, samples:[] }];
    for (let round = 0; round < 10; round++) {
      for (const { run, samples } of builds) {
        let total = 0;
        for (let i = 0; i < count; i++) total += run(i, true);
        if (round >= 3) samples.push(total * 1000 / count);
      }
      builds.reverse();
    }
    for (const { name, samples } of builds) {
      const median = samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)];
      console.log(name, median.toFixed(2), 'µs/battle (median of 7 runs after 3 warm-ups)');
    }
  }
}
