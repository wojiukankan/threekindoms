import test from 'node:test';
import assert from 'node:assert/strict';
import {readBase} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {registerRuleset,selectRuleset} from '../../engine/core/ruleset.js';

test('one map, two budgets and an early win, then vanilla again',async t=>{
  G.setData(await readBase());
  t.after(()=>selectRuleset('vanilla'));
  const events=[];
  registerRuleset({id:'short',version:'1.0.0'},{
    newGame:(base,...args)=>({...base(...args),month:3}),
    books:(base,...args)=>base(...args)+4,
    unified:(_base,g)=>g.turnIdx>=0 && g.current===4,
    income(base,...args){ events.push('settled'); return base(...args); },
    unificationScore:()=>77,
  });
  selectRuleset('short');
  const g=G.newGame(4,1,42);
  g.turnIdx=G.data().rules.turn_orders[g.order].indexOf(4)-1;
  await G.run(g,{event:async ({type})=>events.push(type)});
  assert.equal(g.books,7);
  assert.equal(g.over.score,77);
  assert.deepEqual(events,['settled','income','unify']);
  selectRuleset('vanilla');
  const standard=G.newGame(4,1,42);
  assert.deepEqual([standard.month,G.books(standard,4),G.unified(standard)],[0,3,false]);
});
