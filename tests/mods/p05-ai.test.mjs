import test from 'node:test';
import assert from 'node:assert/strict';
import { readBase } from '../../tools/database/read_base.mjs';
import '../../tools/mods/load_official.mjs';
import * as G from '../../engine/core/game/game.js';
import { aiTurn, aiDomestic } from '../../engine/core/turn/ai.js';
import { registerRuleset, selectRuleset } from '../../engine/core/ruleset.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData(await readBase());

// Captured before P05. Check the actual draws and outcomes, including the warlike provider.
test('three AI years retain vanilla and warlike draws, wars and holdings', async t=>{
  t.after(()=>{ mods.exit(); selectRuleset('vanilla'); });
  registerRuleset({id:'ai-pass',version:'1.0.0'},Object.fromEntries(
    ['aiTurn','aiWeights','aiProfile','aiPolicy','aiAttack','housekeeping','aiDomestic','aiDomesticAction',
      'equipPick','equip','informant'].map(name=>[name,(base,...args)=>base(...args)])));
  for (const id of ['vanilla','ai-pass']) for (const warlike of [false,true]) {
    selectRuleset(id);
    const g=G.newGame(-1,2,518);
    g.warlike=warlike;
    mods.start(g,false);
    let turns=0, battles=0;
    const io={
      async event(e) { if (e.type==='autobattle') battles++; },
      afterWar:()=>G.checkFactions(g,io),
      async aiTurn(f) {
        if (g.year===192) { g.over={type:'exit'}; return; }
        assert.ok(++turns<=252);
        await aiTurn(g,f,io);
      },
    };
    await G.run(g,io);
    assert.deepEqual([turns,battles,g.seed,g.cities.map(c=>c.faction).join('')],warlike
      ? [252,21,3037630041,'130134601632110323750155555555']
      : [252,7,2475482456,'114217660622102333350077755557']);
    mods.exit();
  }
  assert.deepEqual(mods.errors,[]);
});

test('faction policy, march, domestic resume and lifecycle use one dispatch per decision',async t=>{
  t.after(()=>{ mods.plugins.delete('ai-probe'); mods.reindex(); selectRuleset('vanilla'); });
  const log=[];
  await mods.install({id:'ai-probe'}, {register(m){
    m.on('ai.turnStart',({faction})=>log.push('start:'+faction));
    m.on('ai.turnEnd',({faction})=>log.push('end:'+faction));
    m.rules.register('ai.attackDecision',({previous})=>{ log.push('gate'); return previous; });
    m.rules.register('ai.policy',({previous,faction})=>{ log.push('policy:'+faction); return previous; });
  }});
  registerRuleset({id:'ai-demo',version:'1.0.0'},{
    aiTurn(base,g,f,io) { if (f===4) return base(g,f,io); log.push('skip'); },
    aiPolicy(base,g,f) { return {...base(g,f),extraPoints:2}; },
    housekeeping() {},
    aiProfile(base,g,data,f) { log.push('profile:'+f); return base(g,data,f); },
    aiWeights(base,g,f) { base(g,f); return [1,0,0]; },
    aiAttack(base,g,f,r,io,spend) { log.push('attack'); spend(2); },
    aiDomestic(base,g,f,pts,r) { log.push(pts); return base(g,f,pts,r); },
    aiDomesticAction(base,g,f,c,r,spend) { log.push('city:'+c.faction); spend(1000); },
  });
  selectRuleset('ai-demo');
  const g=G.newGame(-1,1,76);
  await aiTurn(g,4,{});
  assert.deepEqual(log,['start:4','policy:4','profile:4','gate','attack',10*G.books(g,4),'city:4','end:4']);
  log.length=0;
  aiDomestic(g,4,5);
  assert.deepEqual(log,[5,'city:4']);
  log.length=0;
  const before=g.seed;
  await aiTurn(g,2,{});
  assert.deepEqual(log,['start:2','skip','end:2']);
  assert.equal(g.seed,before);
  assert.deepEqual(mods.errors,[]);
});

test('an all-zero ruleset weight table falls back to domestic work without mutating it',async t=>{
  t.after(()=>selectRuleset('vanilla'));
  const weights=Object.freeze([0,0,0]);
  let actions=0;
  registerRuleset({id:'peaceful',version:'1'},{
    aiWeights:()=>weights,housekeeping(){},aiDomestic(){actions++;},
  });
  selectRuleset('peaceful');
  await aiTurn(G.newGame(-1,1,42),4,{});
  assert.equal(actions,1);
});
