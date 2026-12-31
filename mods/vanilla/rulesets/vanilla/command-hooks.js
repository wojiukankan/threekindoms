import { rule, hasRule } from '../../../../engine/core/ruleset.js';
import { beginDiplomacy, endDiplomacy } from './relations.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { t } from '../../../../engine/i18n/i18n.js';

// Select the base before applying gameplay hooks. An override can replace the
// implementation without accidentally dropping the command lifecycle.
const bookCost = rule('commandBookCost', (g, city, action, base) => base);
const allowedByRules = rule('commandAvailable', () => true);
const costByRules = rule('commandCost', (g, amount) => amount);
const effectByRules = rule('commandEffect', (g, amount) => amount);
const rateByRules = rule('commandSuccessRate', (g, rate) => rate);

// Only the command UI owns player books. An AI, a corps or a test calling the
// same underlying action keeps its own budget.
export function commandBookCost(g, city, action, base = 1) {
  base = bookCost(g,city,action,base);
  if (!mods.has('command.bookCost')) return base;
  return Math.max(0, Math.floor(mods.modify('command.bookCost',g,base,{city,action,source:'player'})));
}

export function availability(g, detail) {
  const allowed = allowedByRules(g,detail);
  return mods.has('command.available') ? mods.rule('command.available',g,allowed,detail) : allowed;
}

export function command(action, describe, execute, diplomatic = false) {
  return function run(g,...args) {
    if (!mods.has('command.*') && !(diplomatic && mods.has('diplomacy.*')) && !hasRule('commandAvailable')) return execute(g,...args);
    const detail = { action, source:'player', ...describe(g,...args) };
    let allowed = availability(g,detail);
    const attempted = diplomatic && allowed === true;
    if (attempted) allowed = beginDiplomacy(g,detail);
    let result;
    if (allowed === false || typeof allowed === 'string') {
      result = {ok:false, code:'unavailable', msg:allowed || t('plugins.unavailable')};
    } else {
      mods.emit('command.before',g,detail);
      result = execute(g,...args);
    }
    const failed = !result.ok || result.failed || result.nothing || result.refused != null ||
      (action === 'alliance' && result.quote == null);
    if (attempted) endDiplomacy(g,detail,result,!failed);
    const settled = {...detail,result,success:!failed};
    if (failed) mods.emit('command.failed',g,settled);
    mods.emit('command.after',g,settled);
    return result;
  };
}

export function commandCost(g, amount, action, city, executor, source = 'player', resource = 'gold') {
  amount = costByRules(g,amount,action,city,executor,source,resource);
  if (!mods.has('command.cost')) return amount;
  return Math.max(0,Math.floor(mods.modify('command.cost',g,amount,{action,city,executor,source,resource})));
}

export function effect(g, amount, action, city, executor, source = 'player', field) {
  amount = effectByRules(g,amount,action,city,executor,source,field);
  if (!mods.has('command.effect')) return amount;
  return Math.max(0,Math.floor(mods.modify('command.effect',g,amount,{action,city,executor,source,field},executor)));
}

export function successRate(g, rate, action, city, executor, target, source = 'player') {
  rate = rateByRules(g,rate,action,city,executor,target,source);
  return mods.has('command.successRate') ?
    mods.modify('command.successRate',g,rate,{action,city,executor,target,source}) : rate;
}
