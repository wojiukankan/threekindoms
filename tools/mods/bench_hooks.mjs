// node tools/mods/bench_hooks.mjs [empty|official|listening|compare] [baseline directory] [baseline mode]
// Alternate the two builds in the same process to share CPU and warm-up conditions.
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

const mode = process.argv[2] || 'official';
async function setup(root,mode) {
  const load = file => import(pathToFileURL(join(root,file+'.js')));
  const G = await load('engine/core/game/game'), A = await load('engine/core/turn/ai');
  const { mods } = await load('engine/mod/runtime');
  const { discover, loadPlugins } = await load('engine/mod/loader');
  const { actions } = await load('engine/mod/actions');
  Object.assign(mods.services,{ G, rng:G.rng, actions:g => actions(G,g) });
  G.setData(JSON.parse(readFileSync(join(root,'tools/legacy/game-data.json'))));
  const catalog = await discover(mods,url => JSON.parse(readFileSync(url)));
  await loadPlugins(mode === 'empty' ? [] : catalog.filter(p => p.official));
  if (mode === 'listening') await mods.install({id:'perf'},{register(m) {
    m.on('city.turnStart',()=>{});
    m.modify('officer.stat',n => n);
    m.modify('command.effect',n => n);
    m.on('command.after',()=>{});
  }});

  return async function run() {
    let turns = 0;
    for (let i=0;i<12;i++) {
      const g = G.newGame(-1,i%3,0x5eed0000+i*7919);
      mods.start(g,false);
      const io = {
        event:async()=>{}, afterWar:async()=>G.checkFactions(g,io),
        aiTurn:async f => {
          await A.aiTurn(g,f,io);
          turns++;
          if (g.year >= 195) g.over = {};
        },
      };
      await G.run(g,io);
    }
    if (mods.errors.length) throw Error(JSON.stringify(mods.errors));
    return turns;
  };
}

const builds = [];
// For a listener-only comparison share the same optimized game functions.
if (mode === 'compare') {
  const run = await setup(resolve('.'),'listening');
  const {mods} = await import(pathToFileURL(resolve('engine/mod/runtime.js')));
  const plugin = mods.plugins.get('perf');
  for (const scenario of ['official','listening']) {
    builds.push({path:'.',mode:scenario,run,samples:[],prepare() {
      mods.exit();
      if (scenario === 'official') mods.plugins.delete('perf');
      else mods.plugins.set('perf',plugin);
      mods.reindex();
    }});
  }
} else for (const path of process.argv[3] ? [process.argv[3],'.'] : ['.']) {
  const scenario = builds.length === 0 && process.argv[4] ? process.argv[4] : mode;
  builds.push({path,mode:scenario,run:await setup(resolve(path),scenario),samples:[]});
}
for (let i=0;i<60;i++) {
  for (const entry of builds) {
    entry.prepare?.();
    const t = performance.now();
    entry.turns = await entry.run();
    if (i>=45) entry.samples.push(performance.now()-t);
  }
  builds.reverse();
}
for (const {path,mode,samples,turns} of builds) {
  const ms = [...samples].sort((a,b)=>a-b)[7];
  console.log(path,mode,turns,ms.toFixed(2)+' ms', (ms*1000/turns).toFixed(2)+' µs/turn',samples.map(v=>Math.round(v)).join(','));
}
if (builds.length===2) {
  const ratios = builds[1].samples.map((ms,i)=>ms/builds[0].samples[i]).sort((a,b)=>a-b);
  console.log('Median paired difference:', ((ratios[7]-1)*100).toFixed(1)+'%');
}
