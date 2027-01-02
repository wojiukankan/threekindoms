import { citiesOf, roads, NONE, stat } from '../../../../../engine/core/game/context.js';
import { autoStrengths, marchFoodCost } from '../../../../../engine/core/battle/armies.js';
import { mods } from '../../../../../engine/mod/runtime.js';
import { relationship } from '../relations.js';
import { canInvade } from '../balance.js';
import { troopCap } from '../commands.js';
import { draftRate, cityCap } from '../city-hooks.js';
import { battleEquipment } from '../battle/equipment.js';
import { canMarch, occupyEmpty } from '../battle/warcore.js';

const sum=(g,ids)=>ids.reduce((n,id)=>n+g.officers[id].soldiers,0);
const neighbours=(g,c)=>roads(c.id).map(n=>g.cities[n]);
const rank=(g,id)=>stat(g,g.officers[id],'war')+g.officers[id].soldiers/25+g.officers[id].hp/5;
const priority=ratio=>ratio<.7 ? 5 : ratio<.9 ? 20 : ratio<1.1 ? 45 : ratio<1.3 ? 75 : 95;

function readiness(g,ids) {
  let total=0;
  for (const id of ids) {
    const o=g.officers[id], {atk,def}=battleEquipment(g,o);
    total+=(.7+o.hp/400+stat(g,o,'int')/1000+(atk+def)/200)*(.45+.55*Math.min(1,o.soldiers/600));
  }
  return total/Math.max(1,ids.length);
}

function objective(g,f,preferred) {
  const now=g.year*12+g.month, previous=g.realm?.objectives?.[f];
  const size=g.factions.map(()=>0);
  for (const c of g.cities) if (c.faction!==NONE) size[c.faction]++;
  const open=canInvade(g);
  let best=null;
  for (const src of citiesOf(g,f)) for (const dst of neighbours(g,src)) {
    const foe=dst.faction, vacant=foe===NONE;
    if (foe===f || (vacant ? dst.officers.length : !open || relationship(g,f,foe)>0)) continue;
    const around=neighbours(g,dst), allies=around.filter(c=>c.faction===f).length;
    const available=src.officers.length-1;
    let score=12*Math.min(available,5)+(available ? 30 : 0)+(allies>=2 ? 30 : 0);
    if (vacant) score+=190;
    else {
      score+=size[foe]===1 ? 100 : size[foe]===2 ? 60 : 0;
      if (g.factions[foe].city===dst.id) score+=40;
      if (around.filter(c=>c.faction===foe).length>=2) score+=35;
      if (sum(g,dst.officers)<500) score+=40;
      if (now-(dst.lastDefeat??-Infinity)<=2) score+=30;
      score-=sum(g,dst.officers)/65+dst.officers.length*5;
      const match=preferred?.target===dst.id && preferred.source===src.id;
      if (match) score+=25;
      if (mods.has('ai.targetScore')) score=mods.modify('ai.targetScore',g,score,{faction:f,city:src,target:dst.id,baseScore:score,preferred:match});
    }
    const keep=previous?.until>now && previous.target===dst.id && previous.foe===foe && previous.source===src.id;
    if (keep) score+=85;
    if (!best || score>best.score) best={score,src,dst,vacant,until:keep ? previous.until : now+4};
  }
  if (best) {
    g.realm??={};
    (g.realm.objectives??={})[f]={source:best.src.id,target:best.dst.id,foe:best.dst.faction,until:best.until};
  }
  return best;
}

// Only draw from the connected part of the realm. Leave a real governor behind.
function concentrate(g,f,src,want,move,spend) {
  const queue=[src], seen=new Set(queue), donors=[];
  for (const c of queue) for (const n of neighbours(g,c)) {
    if (seen.has(n) || n.faction!==f) continue;
    seen.add(n); queue.push(n);
    const front=neighbours(g,n).some(t=>t.faction!==NONE && t.faction!==f);
    donors.push({city:n,keep:front || g.factions[f].city===n.id ? 2 : 1});
  }
  for (const {city,keep} of donors.sort((a,b)=>a.keep-b.keep)) {
    for (const id of city.officers.slice(1).sort((a,b)=>rank(g,b)-rank(g,a))) {
      if (src.officers.length>=want) return true;
      if (id===g.factions[f].ruler || city.officers.length<=keep) continue;
      move(g,f,city,src,id);
      if (!spend(2)) return false;
    }
  }
  return true;
}

function muster(g,c,o,goal,spend) {
  const need=Math.min(goal,troopCap(g,o.id))-o.soldiers;
  if (need<=0) return true;
  const {gain,cost}=draftRate(g,c,'ai');
  const batches=gain>0 ? Math.min(Math.ceil(Math.max(0,need-c.reserve)/gain),cost ? Math.floor(c.gold/cost) : Infinity) : 0;
  const delta=Math.min(need,c.reserve+batches*gain);
  if (!delta) return true;
  c.gold-=batches*cost;
  c.reserve=Math.min(cityCap(g,c,'reserve',9999),c.reserve+batches*gain-delta);
  o.soldiers+=delta;
  mods.emit('officer.troopsChanged',g,{officer:o,city:c,before:o.soldiers-delta,delta,source:'ai'});
  return spend(2);
}

export function prepareCampaign(g,f,r,spend,preferred,move,cover) {
  const goal=objective(g,f,preferred);
  if (!goal) return;
  const {src,dst,vacant}=goal;
  const danger=neighbours(g,dst).filter(c=>c.faction!==NONE && c.faction!==f);
  const want=vacant ? (danger.length>=2 ? 3 : 2) : Math.min(7,Math.max(4,dst.officers.length+3));
  if (src.officers.length<want && !concentrate(g,f,src,want,move,spend)) return;
  const ids=src.officers.filter(id=>id!==g.factions[f].ruler)
    .sort((a,b)=>rank(g,b)-rank(g,a)).slice(0,Math.min(src.officers.length-1,want-1));
  if (!ids.length) return;
  const goalSize=vacant ? (danger.length ? 700 : roads(dst.id).length>=4 ? 300 : 200) : Infinity;
  for (const id of ids) {
    const o=g.officers[id];
    if (o.soldiers<Math.min(goalSize,troopCap(g,id)) && src.gold<100 && src.reserve<100 && cover(g,f,src,'gold',100,spend)===null) return;
    if (!muster(g,src,o,goalSize,spend)) return;
  }
  if (sum(g,ids)<100) return;
  const from=src.id,to=dst.id;
  const rice=marchFoodCost(g,{from,to,ids});
  if (cover(g,f,src,'rice',rice,spend)!==true) return;
  const gold=Math.min(src.gold,ids.length*100);
  const march={from,to,ids,commander:ids[0],gold,rice};
  if (vacant) {
    if (canMarch(g,march,'ai')) occupyEmpty(g,march);
    return;
  }
  const war={from,city:to,attacker:f,defender:dst.faction,att:{ids,rice,gold},def:{ids:dst.officers,rice:dst.rice,gold:dst.gold}};
  const {att,def}=autoStrengths(g,war);
  const reinforcements=danger.filter(c=>c.faction===dst.faction && c.officers.length>1).length;
  const ratio=att*readiness(g,ids)/Math.max(1,def*readiness(g,dst.officers)*(dst.rice<30 ? .85 : 1.1)+2*reinforcements);
  return r(100)<priority(ratio) ? march : null;
}
