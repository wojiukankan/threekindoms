// node tools/simulation/check_opening.mjs heroes-gathering coalition-190 --months 120 --seeds 3
import {parseArgs} from 'node:util';
import {readFileSync} from 'node:fs';
import {read,readContent} from '../database/read_base.mjs';
import {assemble} from '../../engine/core/entity/assembly.js';
import {unpack} from '../../engine/mod/archive.js';
import {contentReader} from '../../engine/mod/library.js';
import * as G from '../../engine/core/game/game.js';
import {aiTurn} from '../../engine/core/turn/ai.js';
import {mods} from '../../engine/mod/runtime.js';
import '../mods/load_official.mjs';

const {positionals,values}=parseArgs({allowPositionals:true,options:{
  scenario:{type:'string',multiple:true},months:{type:'string',default:'24'},seeds:{type:'string',default:'1'},
  bundle:{type:'string'},
}});
// Read map and scenario JSON through the game's ZIP loader. No installation,
// changes to the builtin catalog or execution of scripts from the archive.
const items=values.bundle ? unpack(readFileSync(values.bundle)).items : null;
const reader=items && contentReader(items,read);
const scenarios=[...positionals,...(values.scenario??[])];
const months=Number(values.months),seeds=Number(values.seeds);
if (![months,seeds].every(n=>Number.isSafeInteger(n)&&n>0)) throw Error('--months and --seeds require positive integers');
if (!scenarios.length) {
  if (items) scenarios.push(...items.filter(p=>p.kind==='scenario').map(p=>p.id));
  else scenarios.push('vanilla-189');
}
if (!scenarios.length) throw Error('--bundle needs a scenario to simulate');
const levels=[0,1,2], tick=g=>g.year*12+g.month;
const memory=new Map();
const oldStore=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k),
}});

// Inspect only settled turns. During battle both sides intentionally leave their cities.
// o.loc records the opening city and later ronin locations, not current service.
// After movement the authoritative location is membership in exactly one city.
function inspect(g,issue,opening=false) {
  const stationed=new Set(),isolated=[];
  for (const c of G.activeCities(g)) {
    if (c.faction!==G.NONE) {
      if (!c.officers.length) issue('emptyGarrison',c.id);
      if (!G.roads(c.id).some(n=>g.cities[n]?.faction===c.faction)) isolated.push(c.id);
    }
    for (const id of c.officers) {
      const o=g.officers[id];
      if (stationed.has(id)||o?.status!==G.SERVING||c.faction===G.NONE||
          (opening&&(o.loc!==c.id||G.data().officers[id].faction!==c.faction)))
        issue('officerLocation',{id,city:c.id,loc:o?.loc});
      stationed.add(id);
    }
  }
  for (const o of g.officers) if (o.status===G.SERVING&&!stationed.has(o.id))
    issue('officerLocation',{id:o.id,loc:o.loc});
  for (const f of G.playableFactions(g)) if (!g.cities[f.city]?.officers.includes(f.ruler)||g.cities[f.city].faction!==f.id)
    issue('officerLocation',{ruler:f.ruler,city:f.city,faction:f.id});
  return isolated;
}

function roundTrip(f,level) {
  memory.clear();
  const g=G.newGame(f.id,level,1);
  mods.start(g,false);
  if (!G.save(g,1)) throw Error('save failed');
  const saved=G.load(1), house=saved?.factions[f.id];
  if (!saved || saved.player!==f.id || saved.level!==level || house?.ruler!==f.ruler ||
      !saved.cities[house.city]?.officers.includes(f.ruler) ||
      JSON.stringify([saved.content,saved.cities,saved.officers,saved.factions])!==
      JSON.stringify([g.content,g.cities,g.officers,g.factions])) throw Error('round trip mismatch');
}

async function simulate(level,seed) {
  const g=G.newGame(-1,level,seed),start=tick(g),elapsed=()=>tick(g)-start;
  const result={level,seed,turns:0,battles:0,firstMonthEnd:false,isolatedPeak:0,
    emptyGarrison:0,officerLocation:0,invalidTarget:0,exceptions:0,examples:[]};
  const issue=(key,detail)=>{
    result[key]++;
    if (result.examples.length<6) result.examples.push({month:elapsed()+1,key,detail});
  };
  const snapshot=(opening=false)=>{
    const isolated=inspect(g,issue,opening);
    result.isolatedPeak=Math.max(result.isolatedPeak,isolated.length);
    return isolated;
  };
  const stop=Symbol('horizon'),limit=months*g.factions.length;
  function guard() {
    if (elapsed()>=months) throw stop;
    const order=g.realm?.turnOrder??G.data().rules.turn_orders[g.order];
    if (!order.some(f=>G.alive(g,f))) throw Error('no living faction in rotation');
  }
  const io={
    async event(e) {
      guard();
      if (e.type==='autobattle') {
        result.battles++;
        const {from,city,attacker,defender}=e.war;
        if (!g.cities[from]||!g.cities[city]||!G.roads(from).includes(city)||attacker===defender||
            !g.factions[attacker]||!g.factions[defender]) issue('invalidTarget',{from,city,attacker,defender});
      }
      if (e.type==='aiAlliance'&&(!g.factions[e.target]||e.target===e.faction))
        issue('invalidTarget',{action:e.type,target:e.target});
      if ((e.type==='aiIncite'||e.type==='aiLure')&&!g.officers[e.id])
        issue('invalidTarget',{action:e.type,target:e.id});
    },
    afterWar:async()=>G.checkFactions(g,io),
    async aiTurn(f) {
      guard();
      if (++result.turns>limit) throw Error('turn cap exceeded');
      await aiTurn(g,f,io);
      snapshot();
      if (G.unified(g,f)) g.over={type:'unify',winner:f};
    },
  };
  try {
    mods.start(g,false);
    result.isolatedAtStart=snapshot(true);
    guard();
    await G.run(g,io);
  } catch (e) {
    if (e!==stop) issue('exceptions',e.message??String(e));
  } finally { mods.exit(); }
  result.end=result.exceptions?'error':elapsed()>=months?'horizon':g.over?.type??'unknown';
  result.firstMonthEnd=!!g.over&&elapsed()===0;
  result.monthsCompleted=Math.min(months,elapsed());
  result.winner=g.over?.winner??null;
  result.holdings=Object.fromEntries(G.playableFactions(G.data()).map(f=>[f.key,G.citiesOf(g,f.id).length]));
  return result;
}

async function check(scenario) {
  if (reader && !(await reader('scenarios/index.json')).includes(scenario))
    throw Error('Missing scenario or map: '+scenario);
  const {data,source,errors}=reader ? await assemble(reader,{scenario}) : await readContent({scenario});
  G.setData(data,source);
  const houses=G.playableFactions(data), runs=[],roundTripErrors=[];
  for (const level of levels) {
    for (const house of houses) {
      try { roundTrip(house,level); }
      catch (e) { roundTripErrors.push({level,faction:house.id,error:e.message}); }
      finally { mods.exit(); }
    }
    for (let seed=1;seed<=seeds;seed++) runs.push(await simulate(level,seed));
  }
  const totals={isolatedPeak:0};
  for (const run of runs) totals.isolatedPeak=Math.max(totals.isolatedPeak,run.isolatedPeak);
  for (const key of ['turns','battles','firstMonthEnd','emptyGarrison','officerLocation','invalidTarget','exceptions'])
    totals[key]=runs.reduce((sum,r)=>sum+Number(r[key]),0);
  return {scenario,map:source.map?.id??source.map??data.geography?.id??'vanilla-30',cities:data.cities.length,months,seeds,rulers:houses.map(f=>f.id),
    roundTrips:levels.length*houses.length-roundTripErrors.length,roundTripErrors,errors,
    totals,runs};
}

try {
  const reports=[];
  for (const id of scenarios) {
    try { reports.push(await check(id)); }
    catch (e) { reports.push({scenario:id,error:e.message}); }
  }
  console.log(JSON.stringify({reports,pluginErrors:mods.errors},null,2));
  if (mods.errors.length||reports.some(r=>r.error||r.errors.length||!r.rulers.length||r.roundTripErrors.length||
    r.totals.exceptions||r.totals.invalidTarget||r.totals.officerLocation||r.totals.emptyGarrison)) process.exitCode=1;
} finally {
  if (oldStore) Object.defineProperty(globalThis,'localStorage',oldStore);
  else delete globalThis.localStorage;
}
