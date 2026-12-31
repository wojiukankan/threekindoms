import test from 'node:test';
import assert from 'node:assert/strict';
import {contract} from '../shared/ruleset-contract.mjs';
import {readBase} from '../../tools/database/read_base.mjs';
import {startGame} from '../shared/game.mjs';
import {setData} from '../../engine/core/game/game.js';

test('Node and browser expose the same vanilla rule and snapshot contract',async t=>{
  setData(await readBase());
  const expected=[189,30,237,3,false,'haou-hd2d-save',true,true];
  assert.deepEqual(contract(),expected);
  const game=await startGame();
  t.after(()=>game.close());
  const page=await game.open('&fixedseed&flat');
  assert.deepEqual(await page.evaluate(async()=>(
    await import('./tests/shared/ruleset-contract.mjs')).contract()),expected);
  assert.deepEqual(page.errors,[]);
});
