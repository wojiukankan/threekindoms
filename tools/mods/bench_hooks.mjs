// node tools/mods/bench_hooks.mjs [empty|official|listening|compare|compare-stats|compare-keys] [baseline directory] [baseline mode]
// node tools/mods/bench_hooks.mjs matrix <baseline directory> [--quick]
// Alternate the two builds in the same process to share CPU and warm-up conditions.
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

const mode = process.argv[2] || 'official';
const quick = mode === 'matrix' && process.argv.includes('--quick');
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

  if (mode === 'traits') return traitProbe(G, mods);
  if (mode === 'stats') await mods.install({id:'perf'}, {register:m => m.stats.track()});
  let calls = 0, war = 0;
  if (mode === 'keys') await mods.install({id:'perf'}, {register(m) {
    m.modify('officer.stat', (n, {key}) => {
      calls++;
      if (key === 'war') war++; // Older builds ignore the subscription filter.
      return n;
    }, {keys:['war']});
  }});

  const campaigns = quick ? 1 : 12, until = quick ? 190 : 195;
  return async function run(verify = false) {
    calls = war = 0;
    const games = verify ? [] : null;
    let turns = 0;
    for (let i=0;i<campaigns;i++) {
      const g = G.newGame(-1,i%3,0x5eed0000+i*7919);
      mods.start(g,false);
      const io = {
        event:async()=>{}, afterWar:async()=>G.checkFactions(g,io),
        aiTurn:async f => {
          await A.aiTurn(g,f,io);
          turns++;
          if (g.year >= until) g.over = {};
        },
      };
      await G.run(g,io);
      if (verify) games.push(g);
    }
    if (mods.errors.length) throw Error(JSON.stringify(mods.errors));
    if (!verify) return turns;
    const hash = createHash('sha256').update(JSON.stringify(games)).digest('hex').slice(0,16);
    const rows = games.reduce((n,g) => n + Object.keys(g.officerStats ?? {}).length, 0);
    return {count:turns, hash, rows, calls, war};
  };
}

// Repeated officer reads keep the pre-indexing baseline affordable. Register
// all 100 traits on the same hook, but grant exactly three to each officer.
async function traitProbe(G, mods) {
  await mods.install({id:'perf'}, {register(m) {
    for (let i=0;i<100;i++) m.traits.register({
      id:'t'+i, personal:true, modifiers:{'officer.stat':(n,{trait}) => n + trait.level},
    });
    for (const {id} of G.data().officers) for (let j=0;j<3;j++)
      m.traits.assign(id,'t'+((3*id+j)%100));
  }});
  const g = G.newGame(-1,0,0x5eed0000);
  mods.start(g,false);
  const count = (quick ? 1 : 16) * g.officers.length;
  return function run(verify = false) {
    let sum = 0;
    for (let i=0;i<count;i++) {
      const o = g.officers[i % g.officers.length];
      const value = G.officerStat(g,o.id,'war');
      if (verify && value !== o.war + 3) throw Error('Unexpected trait bonus for officer ' + o.id);
      sum += value;
    }
    if (mods.errors.length) throw Error(JSON.stringify(mods.errors));
    return verify ? {count, hash:sum} : count;
  };
}

const median = xs => [...xs].sort((a,b) => a-b)[Math.floor(xs.length/2)];

async function matrix(base) {
  if (!base || base.startsWith('--')) {
    console.log('Usage: node tools/mods/bench_hooks.mjs matrix <baseline directory> [--quick]');
    return;
  }
  const warm = quick ? 1 : 12, rounds = quick ? 3 : 11;
  console.log(process.version, 'old', resolve(base), 'current', resolve('.'), {warm, rounds, quick});
  for (const scenario of ['official','listening','stats','keys','traits']) {
    const unit = scenario === 'traits' ? 'read' : 'turn';
    const pair = [];
    for (const root of [base,'.']) {
      const run = await setup(resolve(root),scenario);
      pair.push({run, check:await run(true), samples:[]});
    }
    // Each build keeps its own runtime. Reindex, validation and logging are
    // outside the samples. Alternate the first build to balance timing drift.
    const [old, current] = pair;
    for (let i=0;i<warm+rounds;i++) {
      for (const {run,check,samples} of pair) {
        const start = performance.now();
        const count = await run();
        const ms = performance.now()-start;
        if (count !== check.count) throw Error(scenario + ' workload changed');
        if (i >= warm) samples.push(ms);
      }
      pair.reverse();
    }
    const a = old.check, b = current.check;
    const ok = a.count === b.count && a.hash === b.hash && a.war === b.war
      && (scenario !== 'keys' || (b.war > 0 && b.war === b.calls)) && (scenario !== 'stats' || b.rows > 0);
    console.log(scenario, ok ? 'match' : 'MISMATCH', 'old/current');
    for (const {check,samples} of [old,current]) {
      const ms = median(samples);
      const extra = scenario === 'keys' ? 'war/calls '+check.war+'/'+check.calls
        : scenario === 'stats' ? 'stat rows '+check.rows : '';
      console.log(' ', check.count, unit+'s', ms.toFixed(2)+' ms',
        (1000*ms/check.count).toFixed(3)+' µs/'+unit, 'check', check.hash, extra);
    }
    const ratio = median(current.samples.map((ms,i) => ms/old.samples[i]));
    console.log('  paired median change', ((ratio-1)*100).toFixed(1)+'%');
  }
}

async function legacy() {
  const builds = [];
  // For a listener-only comparison share the same optimized game functions.
  const compare = {compare:'listening','compare-stats':'stats','compare-keys':'keys'}[mode];
  if (compare) {
    const run = await setup(resolve('.'),compare);
    const {mods} = await import(pathToFileURL(resolve('engine/mod/runtime.js')));
    const plugin = mods.plugins.get('perf');
    for (const scenario of ['official',compare]) {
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
}

if (mode === 'matrix') await matrix(process.argv[3]);
else await legacy();
