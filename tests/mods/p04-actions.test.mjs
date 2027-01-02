import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import * as B from '../../engine/core/game/batch.js';
import {registerRuleset,selectRuleset} from '../../engine/core/ruleset.js';
import {actions} from '../../engine/mod/actions.js';
import {mods} from '../../engine/mod/runtime.js';
import {conscriptCity} from '../../mods/vanilla/gameplay/warlike-ai/policy.js';
import {govern} from '../../mods/wojiukankan/gameplay/corps/policy.js';

G.setData((await readOpening()).data);
function select(t,rules) {
  registerRuleset({id:'test-actions',version:'1.0.0'},rules);
  selectRuleset('test-actions');
  t.after(()=>{mods.dispose(); selectRuleset('vanilla');});
}

test('P04: cached actions and player commands share prices, eligibility and lifecycle',async t=>{
  const g=G.newGame(1,1,13), c=g.cities[1], id=c.officers[0], api=actions(G,g);
  const log=[];
  select(t,{
    commandAvailable:(base,g,d)=>d.action==='prevent'?false:base(g,d),
    commandBookCost:()=>3,
    commandCost:(base,...args)=>base(...args)-4,
    develop:(base,...args)=>{log.push('develop'); return base(...args);},
  });
  // No listeners: an eligibility override still applies to the fast execution path.
  assert.equal(G.commandAvailable(g,{action:'prevent',city:c,preview:true}),false);
  const seed=g.seed;
  assert.equal(api.city.prevent(c.id,id,10).code,'unavailable');
  assert.equal(g.seed,seed);
  await mods.install({id:'observer',version:'1'}, {register(m){
    m.modify('command.cost',n=>n/2);
    m.modify('command.bookCost',n=>n-1);
    for (const key of ['command.before','city.developed','command.after'])
      m.on(key,({source})=>log.push(key+'/'+source));
  }});
  mods.start(g,false);
  const gold=c.gold;
  assert.equal(G.commandBookCost(g,c,'develop'),2);
  assert.equal(G.commandCost(g,20,'develop',c,id),8);
  assert.equal(api.city.develop(c.id,id,'land',20).ok,true);
  assert.equal(c.gold,gold-8);
  assert.deepEqual(log,['command.before/mod','develop','city.developed/mod','command.after/mod']);
  selectRuleset('vanilla');
  assert.equal(api.city.develop(c.id,id,'land',20).ok,true);
  assert.equal(c.gold,gold-8-10);
});

test('P04: conscription preview, player, warlike AI and corps share costs without MOD listeners',t=>{
  const calls=[];
  select(t,{
    commandCost:(base,g,n,action,...rest)=>action==='conscript'?7:base(g,n,action,...rest),
    conscript:(base,g,cid,n,source='player')=>{
      calls.push(source);
      return base(g,cid,n,source);
    },
  });
  for(const source of ['player','ai','corps']) {
    const g=G.newGame(1,1,13), c=g.cities[1];
    Object.assign(c,{gold:1000,reserve:0});
    for(const id of c.officers) g.officers[id].soldiers=900;
    assert.deepEqual(G.draftRate(g,c,source),{cost:7,gain:100});
    if (source==='ai') conscriptCity(g,c,{conscriptShare:1,goldFloor:0},()=>true);
    else if (source==='corps') govern({G,game:g,t:k=>k},{ids:[1],leader:c.officers[0],policy:'arms'});
    else G.conscript(g,c.id,c.officers.length);
    assert.equal(c.gold,1000-c.officers.length*7,source);
  }
  assert.deepEqual(calls,['player','ai','corps']);
});

test('P04: batch forecasts and steps use selected rules, including nested diplomacy',t=>{
  const g=G.newGame(1,1,13), c=g.cities[3], ids=c.officers.slice(0,2), gold=c.gold;
  for(const id of ids) g.officers[id].int=30;
  const original=structuredClone(g);
  B.studyRun(original,c.id,ids,{books:2});
  const log=[];
  select(t,{
    studyFee:(base,int)=>[9,base(int)[1]],
    study:(base,...args)=>{log.push('study'); return base(...args);},
    sow:(base,...args)=>{log.push('sow'); return base(...args);},
    commandSuccessRate:()=>100,
  });
  assert.deepEqual(B.studyNeed(g,ids[0],false,c),{n:1,gold:9});
  assert.equal(B.studyRun(g,c.id,ids,{books:2}).books,2);
  assert.equal(c.gold,gold-18);
  assert.equal(g.seed,original.seed);
  const target=g.cities[2].officers.find(id=>!G.isRuler(g,id));
  g.officers[target].loyalty=70;
  assert.ok(B.sowRun(g,ids[0],target,2).gain>0);
  assert.deepEqual(log,['study','study','sow','sow']);
});
