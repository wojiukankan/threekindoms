import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {mods} from '../../engine/mod/runtime.js';
import {Tactical} from '../../engine/core/battle/tactical.js';

G.setData((await readOpening()).data);
afterEach(()=>{ mods.dispose(); mods.debug=false; assert.deepEqual(mods.errors,[]); });
const add=(id,register)=>mods.install({id,version:'1'},{register});

test('attribute subscriptions keep global modifiers in priority order, including zero and unknown keys',async()=>{
  const seen=[],keys=['war','int'];
  await add('specific',m=>m.modify('officer.stat',(n,c)=>{seen.push([c.officerId,c.key,n]);return n*2;},{keys}));
  keys.push('virtue');
  await add('general',m=>{
    m.modify('officer.stat',n=>n+1,{priority:-1});
    m.modify('officer.stat',n=>n-3);
    m.modify('officer.stat',()=>0,{keys:['war'],priority:1});
  });
  const g=G.newGame(4,1,1);
  mods.start(g,false);
  const o=g.officers[0];
  assert.equal(G.officerStat(g,0,'war'),0);
  assert.equal(G.officerStat(g,0,'int'),(o.int+1)*2-3);
  assert.equal(G.officerStat(g,0,'virtue'),o.virtue-2);
  assert.equal(mods.modify('officer.stat',g,5,{officer:o,key:'xp'}),3);
  assert.deepEqual(seen,[[0,'war',o.war+1],[0,'int',o.int+1]]);
  mods.plugins.clear(); mods.reindex();
  assert.equal(G.officerStat(g,0,'war'),o.war);
});

test('unmatched filters do not allocate contexts, invoke debug callbacks, or retain registrations',async()=>{
  let created=0;
  mods.services.actions=()=>{created++;};
  mods.debug=true;
  await add('filtered',m=>{
    m.modify('officer.stat',n=>n+1,{keys:['war']});
    m.on('city.developed',()=>{}, {actions:['land']});
    m.on('city.turnStart',()=>{}, {keys:[]});
    m.modify('battle.damage',n=>n+2,{kinds:['arc']});
  });
  const g=G.newGame(4,1,1);
  mods.start(g,false);
  const count=created;
  G.officerStat(g,0,'virtue');
  mods.emit('city.developed',g,{action:'gov'});
  mods.cityTurnStart(g,g.cities[0],{year:1,month:1});
  assert.equal(mods.modify('battle.damage',g,12,{attacker:{kind:'inf'}}),12);
  assert.equal(created,count);
  assert.equal(mods.entries('modify:officer.stat')[0].stats.count,0);
  assert.equal(G.officerStat(g,0,'war'),g.officers[0].war+1);
  assert.equal(mods.entries('modify:officer.stat')[0].stats.count,1);
  delete mods.services.actions;
});

test('events, sequences, rules and modifiers select the right action and squad',async()=>{
  const seen=[];
  await add('watch',m=>{
    m.on('city.developed',c=>seen.push(c.action),{actions:['land','gov']});
    m.on('unit.attack',c=>seen.push(c.event.u.troop),{kinds:['watch/x'],actions:['shot']});
    m.rules.register('unit.canMove',()=>false,{kinds:['arc']});
    m.modify('battle.damage',n=>n+1,{kinds:['arc']});
    m.modify('battle.damage',n=>n*3,{kinds:['watch/x']});
    m.modify('unit.actionCount',n=>n+1,{kinds:['arc']});
    m.modify('unit.attackRange',n=>n+1,{kinds:['arc']});
  });
  const g=G.newGame(4,1,1);
  mods.start(g,false);
  await mods.sequence('city.developed',g,{action:'gov'});
  mods.emit('city.developed',g,{action:'industry'});
  const u={kind:'arc',troop:'watch/x',side:'a'}, inf={kind:'inf',side:'d'};
  mods.emit('unit.attack',g,{event:{u},action:'shot'});
  mods.emit('unit.attack',g,{event:{u},action:'move'});
  assert.deepEqual(seen,['gov','watch/x']);
  assert.equal(mods.rule('unit.canMove',g,true,{unit:u}),false);
  assert.equal(mods.rule('unit.canMove',g,true,{unit:inf}),true);
  assert.equal(mods.modify('battle.damage',g,4,{attacker:u,target:inf}),15);
  assert.equal(mods.modify('battle.damage',g,4,{attacker:inf,target:u}),4);
  const battle=new Tactical(g,0,38,2,G.rng(g));
  assert.equal(battle.actionCount(u),2);
  assert.equal(battle.attackRange(u),5);
  assert.equal(battle.actionCount(inf),1);
  assert.equal(battle.attackRange(inf),1);
});

test('actual development uses develop for command filters and land for the city event',async()=>{
  const log=[];
  await add('economy',m=>{
    m.modify('command.effect',(_,c)=>{
      log.push([c.action,c.cityId,c.governor,c.officerId,c.officer.id,c.source,c.field]);
      return 5;
    },{actions:['develop']});
    m.on('command.after',c=>log.push([c.action,c.success]),{actions:['develop']});
    m.on('city.developed',c=>log.push([c.action,c.gain]),{actions:['land']});
    m.on('command.after',()=>log.push('other'),{actions:['school']});
  });
  const g=G.newGame(1,1,13), city=g.cities[1], id=city.officers[0];
  mods.start(g,false);
  assert.ok(G.develop(g,city.id,id,'land',20).ok);
  assert.deepEqual(log,[['develop',1,id,id,id,'player','land'],['land',5],['develop',true]]);
});
