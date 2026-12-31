import { mods } from '../../../../engine/mod/runtime.js';
import { entityKey, stat } from '../../../../engine/core/game/context.js';
import { tiers, innateSkills } from './data/officer-skills.js';
import { unlocks, intelligence } from './data/strategist-levels.js';

const builtin = (id,extra={})=>{
  const key='vanilla/'+id;
  mods.baseSkills.set(key,{id,key,owner:'vanilla',...extra});
  return key;
};
builtin('qimen',{strategy:15});
for (const [officer,list] of Object.entries(innateSkills)) mods.innate.set(officer,[...list]);
for (const [tier,officers] of Object.entries(tiers)) {
  const key=builtin(tier,{unlocks:unlocks[tier]});
  for (const who of officers) mods.innate.set(who,[...(mods.innate.get(who)??[]),key]);
}

export function specialCount(id,level) {
  let n=0;
  for (const key of mods.skillsOf(id)) {
    const steps=mods.definition('skills',key)?.unlocks;
    if (steps) for (const [min,count] of steps) if (level>=min) n=Math.max(n,count);
  }
  return n;
}
export function normalCount(g,o) {
  const value=stat(g,o,'int');
  return intelligence.find(([limit])=>value<limit)?.[1]??10;
}
export function stratCount(id,o,g=mods.current) {
  return specialCount(id,o.level) || normalCount(g,o);
}

// Individual grants append just the selected tactic, never the preceding tiers.
export function grantedStrategies(id) {
  if (!mods.grants.size) return [];
  const grants=mods.grants.get(entityKey('officers',id));
  return grants ? [...grants].map(k=>mods.definition('skills',k)?.strategy).filter(Number.isInteger) : [];
}
