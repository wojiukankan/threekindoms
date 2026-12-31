// Captured from H12 (7d4097d). Include the random cursor after each turn and
// hash the whole record, so a matching result cannot hide a changed turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readBase } from '../../tools/database/read_base.mjs';
import { readPack, mergePack } from '../../engine/core/entity/pack.js';
import * as G from '../../engine/core/game/game.js';
import { aiTurn } from '../../engine/core/turn/ai.js';

const base=await readBase();
const {pack,errors}=await readPack('sample-cities',async path=>{
  try { return JSON.parse(readFileSync(new URL('../../'+path,import.meta.url))); }
  catch(e) { if (e.code!=='ENOENT') throw e; }
});
assert.deepEqual(errors,[]);
const extra=mergePack(base,pack);
assert.deepEqual(extra.errors,[]);
const expected=[
  'c4eb0cfa98470c28ab42258f3a172199e63460e88927f10f77b7e9f537d51f86',
  'c339505488b420c3b84b422c27838e8809f01741b3f57e047b209d813fda2761',
];
for (const [index,data] of [base,extra.data].entries()) {
  test('H12 seeded campaigns: '+data.cities.length+' cities',async()=>{
    G.setData(data);
    const trace=createHash('sha256');
    for(let level=0;level<3;level++) {
      const g=G.newGame(-1,level,0x5eed0000+level*7919);
      const mark=()=>trace.update(JSON.stringify(g));
      mark();
      const io={event:async e=>trace.update(e.type),afterWar:async()=>G.checkFactions(g,io),
        aiTurn:async f=>{
          await aiTurn(g,f,io);
          mark();
          if(g.year>=192) g.over={};
        }};
      await G.run(g,io);
      mark();
    }
    assert.equal(trace.digest('hex'),expected[index]);
  });
}
