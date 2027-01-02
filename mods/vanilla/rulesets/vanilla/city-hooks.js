import { rule, hasRule } from '../../../../engine/core/ruleset.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { commandCost } from './command-hooks.js';

const caps = { land:999, industry:999, pop:9999, disaster:99, gov:100, gold:9999, rice:9999, treasure:99, reserve:10000 };
export function cityCap(g,city,key,base = caps[key],preview = false) {
  if (!mods.has('city.statCap')) return base;
  const cap = Math.max(0,Math.floor(mods.modify('city.statCap',g,base,{city,key,preview})));
  // A new lower cap must not confiscate resources already held.
  return cap === base ? base : Math.max(city[key],cap);
}

export function resourceGain(g,city,key,amount,source,action,preview = false) {
  const name = key === 'gold' ? 'city.goldGain' : 'city.riceGain';
  if (!mods.has(name)) return amount;
  return Math.max(0,Math.floor(mods.modify(name,g,amount,{city,key,source,action,preview})));
}

export function population(g,city,gain,source,executor) {
  return mods.has('city.populationGain') ? Math.max(0,Math.floor(mods.modify('city.populationGain',g,gain,{city,source,executor}))) : gain;
}

// Both domestic formulas converge here, after their own modifiers and before
// the city cap. Keep the player-only development hook out of AI turns.
export function civilGain(g,city,action,gain,source,executor) {
  if (action === 'pop') gain = population(g,city,gain,source,executor);
  if (!mods.has('city.civilGain')) return gain;
  return Math.max(0,Math.floor(mods.modify('city.civilGain',g,gain,{city,action,source,executor},executor)));
}

export function delivered(g,city,to,resource,amount,source) {
  if (!amount || !mods.has('city.transportLoss')) return amount;
  const loss = mods.modify('city.transportLoss',g,0,{city,from:city.id,to:to.id,destination:to,resource,amount,source});
  return amount - Math.min(amount,Math.max(0,Math.floor(loss)));
}

const original = Object.freeze({cost:20,gain:100});
export const draftRate = rule('draftRate', function draftRate(g,city,source = 'player') {
  if (!mods.has('city.conscriptCost') && !mods.has('city.conscriptGain') && !mods.has('command.cost') && !hasRule('commandCost')) return original;
  const detail = {city,source,action:'conscript'};
  const cost = commandCost(g,20,'conscript',city,undefined,source);
  return {
    cost:Math.max(0,Math.floor(mods.modify('city.conscriptCost',g,cost,detail))),
    gain:Math.max(0,Math.floor(mods.modify('city.conscriptGain',g,100,detail))),
  };
});
