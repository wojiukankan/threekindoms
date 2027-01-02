import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { autoBattle, setupWar, fight } from '../../engine/core/battle/warcore.js';
import { Field } from '../../engine/core/battle/field.js';
import { Tactical, GW, GH } from '../../engine/core/battle/tactical.js';
import { aiTurn } from '../../engine/core/turn/ai.js';
import { campaign } from '../../mods/wojiukankan/gameplay/corps/military.js';
import { strongEnough } from '../../mods/vanilla/gameplay/warlike-ai/policy.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => mods.dispose());
const install = (register,id = 'test') => mods.install({ id, version:'1' },{ register });

function start() {
  const game = G.newGame(1,1,42);
  mods.start(game,false);
  const commander = game.cities[1].officers[0], guard = game.cities[2].officers[0];
  const ids = [commander];
  game.cities[2].officers = [guard];
  game.cities[1].rice = game.cities[2].rice = 1000;
  for (const id of [commander,guard]) Object.assign(game.officers[id],{ hp:100, soldiers:1000, level:1, war:80, loyalty:100, exp:0 });
  return { game, commander, guard, ids, march:() => setupWar(game,{ from:1, to:2, commander, ids, gold:0, rice:900 }) };
}

test('daily upkeep uses squad headcount, forecasts never spend rice and a restored field bills each active side once', async () => {
  const events = [];
  await install(m => {
    const troop = m.troops.register({ id:'horse', base:'cav', upkeep:4 });
    m.rules.register('battle.composition',({side}) => side === 'a' ? [troop] : undefined);
    m.modify('war.foodCost',(n,{side,preview,ids,field}) => {
      events.push([side,preview,n,ids.length,!!field]);
      return n+1;
    });
  });
  const { game, commander, ids, march } = start();
  // 84,84,83 people. First 84 cost four times as much. 503 weighted soldiers.
  game.officers[commander].soldiers = 251;
  assert.equal(G.warFoodCost(game,ids),3);
  assert.equal(game.cities[1].rice,1000);
  const war = march(), field = new Field(game,war,'att');
  const b = Field.restore(game,war,field.snapshot());
  assert.equal(b.foodCost('att'),3);
  assert.equal(war.att.rice,900);
  b.endTurn();
  assert.equal(war.att.rice,900);
  b.endTurn();
  assert.deepEqual(events,[['att',true,2,1,false],['att',true,2,1,true],['att',false,2,1,true],['def',false,4,1,true]]);
  assert.deepEqual([war.att.rice,war.def.rice],[897,995]);
  b.side('att')[0].gone = true;
  assert.equal(b.foodCost('att'),1);
  assert.deepEqual(mods.errors,[]);
});

test('automatic combat combines troop, officer and faction modifiers once, then charges the surviving force', async () => {
  let squadCalls = 0, officerCalls = 0, chance, settlement, origin;
  const totals = [];
  await install(m => {
    const cavalry = m.troops.register({ id:'horse',base:'cav',attack:2,counter:{ inf:2 },upkeep:2 });
    m.rules.register('battle.composition',({side,previous}) => previous.map(() => side === 'a' ? cavalry : 'inf'));
    m.modify('war.autoTroopStrength',(n,{ troop,side }) => {
      squadCalls++;
      return troop === cavalry && side === 'att' ? n + 10 : n;
    });
    m.traits.register({ id:'leader', when:({officerId}) => officerId === origin,
      modifiers:{ 'war.autoOfficerStrength':v => { officerCalls++; return v+1; } } });
    m.modify('war.autoStrength',(v,{side}) => side === 'att' ? v+2 : v);
    m.rules.register('war.autoResolve',ctx => { chance = ctx.chance; return true; });
    m.on('war.end',ctx => { settlement = ctx.settlement; });
  });
  await install(m => m.modify('war.autoStrength',(n,{side,units}) => {
    totals.push([side,n,units.length,units[0].troops.length]);
    return side === 'att' ? 2*n : n;
  }), 'second');
  const { game, commander, march } = start();
  origin = commander;
  game.officers[commander].hp = 50;
  const result = autoBattle(game,march());
  assert.deepEqual([squadCalls,officerCalls],[20,1]);
  assert.deepEqual(totals,[['att',32,1,10],['def',18,1,10]]);
  assert.equal(chance, Math.floor(100 * 64 / 82));
  assert.equal(result.days,16);
  // 500 survivors at 2x upkeep, 4 rice/day. No second deduction in resolveWar.
  assert.equal(settlement.chests.att.rice,900 - 16*4);
  assert.equal(settlement.chests.def.rice,1000 - 16*4);
  assert.equal(game.cities[2].rice,900 - 16*4);
  assert.deepEqual(mods.errors,[]);
});

test('automatic combat accounts for defending upkeep before drawing a winner', async () => {
  await install(m => {
    const guard = m.troops.register({id:'guard',base:'inf',upkeep:2});
    m.rules.register('battle.composition',({side,previous}) => side === 'd' ? previous.map(() => guard) : undefined);
  });
  const { game,march } = start(), war = march();
  war.def.rice = 200;
  const before = game.seed;
  const result = fight(game,war);
  assert.equal(result.days,30);
  assert.equal(result.proj(war.def.ids),240);
  assert.equal(result.attWins,true);
  assert.equal(game.seed,before);
});

test('a read-only strength hook preserves the original rounding, draw order and casualties', async () => {
  function run() {
    const { game,march } = start(), war = march();
    for (const [i,side] of ['att','def'].entries()) {
      const id = war[side].ids[0];
      game.officers[id].soldiers = 497;
      const other = game.cities[3+i].officers[0];
      Object.assign(game.officers[other],{soldiers:302,war:53,hp:65});
      war[side].ids.push(other);
    }
    const result = fight(game,war);
    return [result.days,result.attWins,result.surv,result.captured,game.seed,game.officers];
  }
  const baseline = run();
  await install(m => m.modify('war.autoStrength',n => n));
  assert.deepEqual(run(),baseline);
});

test('AI orders start with the normal command schedule on either side, including withdrawals', async () => {
  const calls = [];
  await install(m => m.rules.register('ai.battleOrders',({side,round,officerId,units,previous}) => {
    calls.push([side,round,officerId,units.length,previous.arc]);
    return { ...previous, arc:'surround' };
  }));
  const {game,commander,guard} = start();
  const b = new Tactical(game,commander,guard,2,G.rng(game));
  b.deploy();
  const seed = game.seed;
  b.aiCommands('a');
  b.side.d.withdraw = true;
  b.aiCommands('d');
  assert.deepEqual(calls,[['a',1,commander,11,'rnd'],['d',1,guard,11,'retreat']]);
  assert.equal(b.side.a.cmd.arc,'surround');
  assert.equal(b.side.d.cmd.arc,'surround');
  assert.equal(b.side.d.cmd.gen,'retreat');
  assert.equal(game.seed,seed);
});

test('AI considers fire arrows along actual extended rays but preserves original estimates without extensions', async () => {
  function choose(wall = false, distance = 5) {
    const {game,commander,guard} = start();
    const b = new Tactical(game,commander,guard,2,() => 0);
    b.deploy();
    b.map = Array.from({ length:GH }, () => Array(GW).fill(0));
    if (wall) b.map[3][4] = 1;
    b.units = b.units.filter(u => u.idx <= 2);
    for (const u of b.units) {
      u.x = u.kind === 'gen' ? (u.side === 'a' ? 0 : 15) : (u.side === 'a' ? 2 : 2 + distance);
      u.y = u.idx * 3;
      if (u.kind !== 'gen' && u.side === 'a' && u.troop === 'inf') u.kind = u.troop = 'arc';
    }
    b.side.a.tp = 12;
    b.aiTactic('a');
    return b.events?.[0]?.id;
  }
  // The original AI never counts the right ray, even at 3 tiles.
  assert.equal(choose(),'morale');
  assert.equal(choose(false,3),'morale');
  await install(m => m.modify('unit.attackRange',(n,{unit}) => unit.side === 'd' ? n+1 : n));
  assert.equal(choose(false,3),'morale');
  mods.dispose();
  await install(m => {
    const bow = m.troops.register({id:'normal',base:'arc'});
    m.rules.register('battle.composition',({side}) => side === 'a' ? [bow,bow] : undefined);
  });
  assert.equal(choose(false,3),'morale');
  mods.dispose();
  await install(m => {
    const bow = m.troops.register({id:'long',base:'arc',range:5});
    m.rules.register('battle.composition',({side}) => side === 'a' ? [bow,bow] : undefined);
  });
  assert.equal(choose(),'fire');
  assert.equal(choose(true),'morale');
  mods.dispose();
  await install(m => m.modify('unit.attackRange',n => n + 1));
  assert.equal(choose(),'fire');
  assert.deepEqual(mods.errors,[]);
});

test('mixed enemy squads weight exact and base counters by actual headcount', async () => {
  const strengths = [];
  await install(m => {
    const guard = m.troops.register({id:'guard',base:'inf'});
    const bow = m.troops.register({id:'bow',base:'arc',counter:{ inf:1,[guard]:4 }});
    m.rules.register('battle.composition',({side}) => side === 'd' ? [guard,'inf'] : [bow]);
    m.modify('war.autoTroopStrength',(v,{side,idx}) => {
      if (side === 'att' && idx === 1) strengths.push(v);
    });
  });
  const {game,guard,march} = start();
  game.officers[guard].soldiers = 151;
  fight(game,march());
  assert.equal(strengths.length,1);
  assert.equal(strengths[0],100 * Math.sqrt((4*76 + 75) / 151));
});

test('AI supply missions use the same modified daily costs as the field', async () => {
  await install(m => {
    const cavalry = m.troops.register({ id:'horse',base:'cav',upkeep:2 });
    m.rules.register('battle.composition',({side,previous}) => side === 'a' ? previous.map(() => cavalry) : undefined);
  });
  const { game,ids,march } = start();
  const helper = game.cities[1].officers[1];
  game.officers[helper].soldiers = 1000;
  ids.push(helper);
  const war = march(), field = new Field(game,war,'att');
  const shop = { kind:'rice_shop',x:1,y:1 };
  field.villages = [shop];
  Object.assign(war.att,{gold:1000,rice:300});
  assert.equal(field.foodCost('att'),16);
  field.adjustRoles('att');
  const courier = field.side('att')[1];
  assert.equal(courier.mission.kind,'rice');
  courier.x = 1;
  courier.y = 1;
  field.missionAct(courier);
  assert.equal(war.att.rice,16 * 29);
});

test('troop abilities only attach on deployment, add to AI tactic range, expire per source',async()=>{
  const events=[];
  await install(m=>{
    m.effects.register({id:'passive',modifiers:{'unit.actionCount':n=>n+2}});
    const key=m.troops.register({id:'test',base:'arc',abilities:['passive',{id:'xbow',duration:2}]});
    m.rules.register('battle.composition',({side})=>side==='a'?[key]:undefined);
    m.rules.register('ai.battleTactic',()=> 'xbow');
    for (const name of ['battle.effectApplied','battle.effectExpired'])
      m.on(name,({reason,id,source,officerId})=>events.push([reason,id,source,officerId]));
  });
  const {game,commander,guard}=start();
  const battle=new Tactical(game,commander,guard,2,()=>0,{human:'d'});
  battle.deploy({preview:true});
  assert.equal(events.length,0);
  battle.deploy();
  const u=battle.units.find(u=>u.side==='a' && u.idx===1);
  assert.equal(battle.actionCount(u),3);
  assert.equal(battle.attackRange(u),6);
  assert.deepEqual(events[0],['applied','test/passive','test/test',commander]);
  battle.side.a.tp=7;
  battle.aiTactic('a');
  assert.equal(battle.attackRange(u),8);
  assert.equal(battle.side.a.tp,0);
  battle.endRound(); battle.endRound();
  assert.equal(battle.attackRange(u),6);
  assert.deepEqual(events.at(-1),['expired','xbow','test/test',commander]);
  battle.removeEffect('xbow',{source:'tactic'});
  assert.equal(battle.attackRange(u),4);
  assert.deepEqual(events.at(-1),['removed','xbow','tactic',commander]);
  assert.deepEqual(mods.errors,[]);
});

test('loot replacement uses the common equipment path and war rewards only apply once per resource',async()=>{
  const events=[];
  await install(m=>{
    m.rules.register('duel.loot',()=>2);
    m.on('officer.equipped',({item,source})=>events.push([item,source]));
    m.modify('war.victoryReward',(n,{resource})=>{events.push(resource);return n+1;});
  });
  const {game,commander,guard,march}=start();
  const {duelLoot}=await import('../../engine/core/battle/tactical.js');
  assert.equal(duelLoot(game,commander,guard,()=>99),2);
  assert.equal(game.officers[commander].weapon,2);
  autoBattle(game,march());
  assert.deepEqual(events,[[2,'duel'],'gold','rice']);
  assert.deepEqual(mods.errors,[]);
});

test('officer zero owns the duel, innate key aliases use the highest rank and simultaneous expiry notifies once',async()=>{
  const changes=[],actors=[];
  await install(m=>{
    m.traits.register({id:'test',personal:true,modifiers:{'duel.winChance':(n,ctx)=>{
      actors.push([ctx.officerId,ctx.targetOfficerId]); return 100;
    }}});
    m.traits.assign(0,'test',1);
    m.traits.assign(G.entityKey('officers',0),'test',3);
    m.on('duel.start',ctx=>actors.push([ctx.officerId,ctx.targetOfficerId]));
    m.on('officer.traitChanged',ctx=>{ if (ctx.action==='expire') changes.push([ctx.before,ctx.level]); });
  });
  const {game}=start(), {traits}=mods.context(mods.plugins.get('test'),game);
  assert.equal(traits.getLevel(0,'test'),3);
  const b=new Tactical(game,0,1,2,G.rng(game));
  b.deploy(); b.startDuel('a');
  assert.equal(b.duel.threshold('a','attack'),100);
  assert.deepEqual(actors,[[0,1],[0,1]]);
  for (const level of [2,1]) traits.add(1,'test',{level,source:String(level),months:1});
  game.month++;
  await mods.sequence('month.start',game,{});
  assert.deepEqual(changes,[[2,0]]);
});

test('daily strategy damage is attributed when soldiers are actually lost',async()=>{
  await install(m=>m.stats.track());
  const {game,commander,guard,march}=start(), field=new Field(game,march(),'att');
  Object.assign(field.side('def')[0],{qimen:1,qimenCaster:commander});
  const before=game.officers[guard].soldiers;
  field.endTurn(); field.endTurn();
  const {stats}=mods.context(mods.plugins.get('test'),game);
  assert.equal(stats.get(commander,'strategy.damage'),before-game.officers[guard].soldiers);
  assert.ok(stats.get(commander,'strategy.damage')>0);
  assert.equal(stats.get(commander,'strategy.uses'),0);
});

test('expanded action counts do not cut AI combat short and the explicit step budget still works',async()=>{
  await install(m=>{
    m.modify('unit.actionCount',()=>4);
    m.rules.register('ai.battleOrders',()=>({gen:'wait',inf:'wait',arc:'wait',cav:'wait'}));
    m.rules.register('ai.battleTactic',()=>null);
  });
  const {game,commander,guard}=start();
  const sim=()=>new Tactical(game,commander,guard,2,G.rng(game));
  assert.ok(sim().runAuto().rounds>=30);
  assert.equal(sim().runAuto(1).rounds,1);
});

test('monthly expiry precedes re-grant from office stats and persistent sources survive',async()=>{
  await install(m=>{
    m.traits.register({id:'test',personal:true});
    m.on('officer.statChanged',({key,officerId,traits})=>{
      if (key==='office.governor') traits.add(officerId,'test',{level:1,months:1});
    });
    m.titles.register({id:'a',events:['duel.end'],actor:c=>c.result?.winner,condition:()=>true,bonus:{war:2}});
  });
  const {game,commander,guard}=start(),ctx=mods.context(mods.plugins.get('test'),game);
  ctx.traits.add(commander,'test',2);
  ctx.traits.add(commander,'test',{level:3,months:1});
  assert.equal(ctx.traits.getLevel(commander,'test'),3);
  game.month++;
  await mods.sequence('month.start',game,{month:2});
  assert.equal(ctx.traits.getLevel(commander,'test'),2);
  mods.emit('duel.end',game,{battle:{side:{a:{id:commander},d:{id:guard}}},result:{winner:commander}});
  assert.equal(G.officerStat(game,commander,'war'),game.officers[commander].war+2);
  assert.deepEqual(mods.errors,[]);
});

test('simultaneous AI taunt choices keep a single duel and payment',async()=>{
  const starters=[];
  await install(m=>{
    m.rules.register('ai.battleTactic',()=> 'taunt');
    m.on('duel.start',({starter})=>starters.push(starter));
  });
  const {game,commander,guard}=start();
  const battle=new Tactical(game,commander,guard,2,()=>0);
  battle.deploy();
  battle.side.a.tp=battle.side.d.tp=9;
  battle.endRound();
  assert.deepEqual(starters,['a']);
  assert.equal(battle.side.d.tp,9);
});

test('AI checks the chosen roster at capacity and packs the filled squads with and without a strength policy', async () => {
  const checks = [], marches = [];
  let check = false;
  await install(m => {
    const heavy = m.troops.register({ id:'heavy',base:'cav',upkeep:2 });
    m.modify('officer.troopCap',(n,{officerId}) => officerId === 219 ? 1250 : officerId === 106 ? 600 : n);
    m.rules.register('battle.composition',({officerId,previous}) => officerId === 219 ? previous.map(() => heavy) : undefined);
    m.rules.register('ai.policy',({previous}) => check ? {
      ...previous,
      strengthCheck(g,target,n,ids) {
        checks.push([n,ids]);
        return strongEnough(g,target,n,ids);
      },
    } : undefined);
    m.on('war.start',({game,war}) => marches.push([war.att.ids.map(id => game.officers[id].soldiers),war.att.rice]));
  });
  async function run(defender) {
    const game = G.newGame(4,2,13);
    mods.start(game,false);
    game.current = 0;
    game.warlike = true;
    for (const f of game.factions) f.ai = true;
    for (const city of game.cities) {
      city.gold = city.rice = 3000;
      for (const id of city.officers) game.officers[id].soldiers = 1000;
    }
    game.officers[106].soldiers = 100;
    game.officers[game.cities[11].officers[0]].soldiers = defender;
    await aiTurn(game,0,{event:async()=>{},afterWar:async()=>{},allianceOffer:async()=>false});
  }
  await run(1000);
  check = true;
  // The first check sees only 2850 at full strength, not the nominal 3000.
  await run(851);
  await run(850);
  assert.deepEqual(checks,[[3,[219,106,143]],[3,[219,106,143]]]);
  // 1250 × 2 + 600 + 1000 soldiers, including the fractional daily ration.
  assert.deepEqual(marches,[[[1250,600,1000],492],[[1250,600,1000],492]]);
  assert.deepEqual(mods.errors,[]);
});

test('corps budget for the actual marching soldiers, preserving partial rations and the city reserve', async () => {
  await install(m => {
    const heavy = m.troops.register({ id:'heavy',base:'cav',upkeep:2 });
    m.modify('officer.troopCap',(n,{officerId}) => officerId === 77 ? 1500 : n);
    m.rules.register('battle.composition',({officerId,previous}) => officerId === 77 ? previous.map(() => heavy) : undefined);
  });
  const game = G.newGame(1,1,7);
  mods.start(game,false);
  const group = {id:1,ids:[1],leader:77,books:1,stance:1};
  for (const id of game.cities[1].officers) Object.assign(game.officers[id],{hp:80,soldiers:id === 77 ? 1251 : 753});
  for (const id of game.cities[2].officers) game.officers[id].soldiers = 5;
  const marches = [];
  const battle = {setupWar, command:async war => marches.push([war.att.ids,war.att.rice])};
  const ctx = {game,G,battle,state:new Map([['war','manual']]),t:k=>k};
  const goal = {kind:'siege',to:2};
  // ceil((1251 × 2 + 753) × .12) = 391, plus 50 in reserve.
  game.cities[1].rice = 440;
  assert.equal(await campaign(ctx,group,goal),undefined);
  assert.equal(group.books,1);
  game.cities[1].rice++;
  await campaign(ctx,group,goal);
  assert.deepEqual(marches,[[[77,7],391]]);
  assert.equal(game.cities[1].rice,50);
  assert.deepEqual(mods.errors,[]);
});

test('a changed daily food cost quotes 30 days once with the same expedition context as the player preview', async () => {
  const quotes = [];
  await install(m => m.modify('war.foodCost',(n,{war,ids,preview,side}) => {
    quotes.push([n,war.from,war.city,war.att.ids === ids,preview,side]);
    return n+1;
  }));
  const {game,ids} = start();
  assert.equal(G.marchFoodCost(game,{ids,from:1,to:2}),150);
  assert.deepEqual(quotes,[[4,1,2,true,true,'att']]);
  assert.equal(game.cities[1].rice,1000);
});
