// Same map, roster and seeds. Keep assembly, imports and logging outside the timer.
import assert from 'node:assert/strict';
import {catalog} from './catalog.mjs';
import {read,readContent} from '../database/read_base.mjs';
import {discoverRulesets,activateRuleset} from '../../engine/mod/rulesets.js';
import {selectRuleset} from '../../engine/core/ruleset.js';
import * as G from '../../engine/core/game/game.js';

const available=await discoverRulesets(catalog,[],read,error=>{throw error;});
const runs=[];
for (const scenario of ['sample-10','five-cities']) {
  const {data,source}=await readContent({scenario});
  assert.ok(await activateRuleset(source.ruleset,available));
  runs.push({scenario,data,source,times:[]});
}
assert.deepEqual(runs[0].data.cities,runs[1].data.cities);
const iterations=1000;
for (let round=0;round<30;round++) {
  for (const run of runs) {
    G.setData(run.data,run.source);
    selectRuleset(run.source.ruleset);
    let g,total=0;
    const start=performance.now();
    for (let i=0;i<iterations;i++) {
      g=G.newGame(4,1,i);
      total+=G.books(g,4);
      if (G.unified(g)) throw Error('unexpected victory');
    }
    const ms=performance.now()-start;
    if (round>=9) run.times.push(ms*1000/iterations);
    run.bytes=Buffer.byteLength(JSON.stringify(g));
    run.books=total/iterations;
  }
  runs.reverse();
}
assert.equal(runs[1].books,runs[0].books+2);
for (const {scenario,books,bytes,times} of runs)
  console.log(scenario,books,'books',bytes,'bytes',times.sort((a,b)=>a-b)[10].toFixed(2),'us/opening');
