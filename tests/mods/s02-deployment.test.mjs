import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Field } from '../../engine/core/battle/field.js';
import { setupWar, fight } from '../../engine/core/battle/warcore.js';
import { Tactical, GW, GH } from '../../engine/core/battle/tactical.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => { assert.deepEqual(mods.errors,[]); mods.dispose(); });
const install = register => mods.install({id:'deploy'},{register});
function war() {
  const g = G.newGame(4,1,42);
  mods.start(g,false);
  const [a,d] = g.cities.filter(c=>c.officers.length && c.faction!==G.NONE)
    .filter((c,i,cs)=>cs.findIndex(v=>v.faction===c.faction)===i);
  const id = a.officers[0];
  for (const who of [id,...d.officers]) g.officers[who].soldiers=500;
  return {g,war:setupWar(g,{from:a.id,to:d.id,ids:[id],commander:id,gold:0,rice:30})};
}

test('a counteroffensive keeps strategic factions through construction, formation previews and duels', async()=>{
  const starts=[], points=[], lines=[];
  await install(m=>{
    m.on('war.skirmishStart',ctx=>starts.push(ctx));
    m.modify('battle.tacticPoints',(n,{side})=>{points.push(side.faction); return n;});
    m.rules.register('battle.composition',({side,faction,war})=>{lines.push([side,faction,war.city]);});
  });
  const {g,war:w}=war();
  const f = new Field(g,w,'att'), a=f.side('def')[0], d=f.side('att')[0];
  const b=f.attack(a,d).pending;
  assert.deepEqual(points,[w.defender,w.attacker]);
  assert.equal(b.field,f);
  assert.equal(b.war,w);
  assert.equal(b.side.a.fieldUnit,a);
  assert.equal(b.side.d.fieldUnit,d);
  b.deploy({preview:true}); b.deploy({preview:true}); b.deploy();
  assert.equal(starts.length,1);
  assert.equal(starts[0].attacker,a);
  assert.equal(starts[0].battle,b);
  assert.deepEqual(lines.slice(-2),[['a',w.defender,w.city],['d',w.attacker,w.city]]);
  assert.equal(b.startDuel('d').duel.side.d.faction,w.attacker);
});

test('formation positions use the actual board in preview and live play; invalid or occupied cells keep their place',async()=>{
  const calls=[];
  await install(m=>{
    m.rules.register('battle.deployPosition',({preview,battle,unit,previous})=>{
      calls.push([preview,unit.idx, ...previous]);
      if(unit.side !== 'a') return;
      if(unit.idx===1 || unit.idx===2) return [8,5];
      if(unit.idx===3) return [7,5];
      if(unit.idx===4) return [-1,0];
      if(unit.idx===5) return [2.5,1];
    });
  });
  const {g,war:w}=war();
  const b=new Tactical(g,w.att.ids[0],w.def.ids[0],2,G.rng(g));
  b.map = Array.from({length:GH},()=>Array(GW).fill(0));
  b.map[5][7]=1;
  const seed=g.seed, points=()=>b.units.map(u=>[u.x,u.y]);
  b.deploy({preview:true});
  const first=points();
  assert.deepEqual(first[1],[8,5]);
  for(const i of [2,3,4,5]) assert.deepEqual(first[i],calls[i].slice(2));
  b.deploy();
  assert.deepEqual(points(),first);
  assert.equal(g.seed,seed);
  assert.equal(calls.filter(c=>c[0]).length,b.units.length);
  assert.equal(calls.length,b.units.length*2);
});

test('automatic battle and supply quotes expose the original war to composition rules',async()=>{
  const seen=[];
  await install(m=>{
    m.troops.register({id:'sample',base:'inf'});
    m.rules.register('battle.composition',({faction,war,side})=>{seen.push({faction,war,side});});
  });
  const {g,war:w}=war();
  G.warFoodCost(g,w.def.ids,{side:'def',war:w});
  assert.equal(seen[0].faction,w.defender);
  seen.length=0;
  fight(g,w);
  assert.ok(seen.some(c=>c.side==='a') && seen.some(c=>c.side==='d'));
  for(const c of seen) {
    assert.equal(c.war,w);
    assert.equal(c.faction,c.side==='a'?w.attacker:w.defender);
  }
});
