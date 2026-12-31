import { D } from '../../../../engine/core/game/context.js';

export const defaults = Object.freeze({
  year:189, month:0, riotGrace:4, attackDelay:[12,6,0], talentFloor:30,
  talentScore:130, deathChance:[5,10,20,37,80,160,201], aging:true,
});

// Only deviations travel with a game. A missing field keeps H12 records unchanged.
export function setupBalance(g,spec,opening) {
  const options={...D.rules.balance,...spec?.balance};
  if (g.year!==defaults.year || g.month!==defaults.month)
    options.start=g.year*12+g.month;
  const houses=opening.factions.filter(f=>f.ruler!=null).length;
  const available=g.officers.length-Math.max(0,houses-1);
  if (available<2*defaults.talentFloor)
    options.talentFloor??=Math.max(0,Math.floor(available/2));
  if (Object.keys(options).length) g.balance=structuredClone(options);
  for (const {id,year,death} of spec?.officers??[]) {
    const o=g.officers[id];
    if (o && year!=null) o.debut=year;
    if (o && death!=null) o.death=death;
  }
}

const elapsed=g=>g.year*12+g.month-(g.balance?.start??defaults.year*12);
export const canInvade=g=>elapsed(g)>=(g.balance?.attackDelay?.[g.level]??defaults.attackDelay[g.level]);
export const riotProtected=g=>elapsed(g)>=0 && elapsed(g)<(g.balance?.riotGrace??defaults.riotGrace);
export const debutYear=(g,id)=>g?.officers[id]?.debut??D.officers[id].year;
