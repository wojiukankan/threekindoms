import { rule } from '../../../../engine/core/ruleset.js';
import { treaty } from './relations.js';
import { command, commandCost, successRate, effect } from './command-hooks.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { roll100 } from './random.js';
import { t } from '../../../../engine/i18n/i18n.js';
import { stat, NONE, rng, officerCity, citiesOf, isRuler, name, factionName } from '../../../../engine/core/game/context.js';
import { recruitLoyalty } from './officers.js';
import { changeLoyalty } from './commands.js';

// ---------- Diplomacy (5.6, player side) ----------
// 同盟 (`bank25` proposal), 诱纳 and 离间 (`$D036` → `$E843`) all make the original's percent roll: table bytes from the
// moving cursor, those of 100 and over thrown away (core/random/origrng.js), which comes under p more often than p in 100.
function allianceOfferImpl(g, cid, actor, target) {
  const r = rng(g), me = g.cities[cid].faction, a = g.officers[actor], tr = g.officers[g.factions[target].ruler];
  const sum = Math.max(stat(g,a,'int') + stat(g,a,'virtue') - stat(g,tr,'int'), 0);
  let p = Math.floor(sum / 4) + Math.max(citiesOf(g, me).length - citiesOf(g, target).length, 0);
  if (p & 128) p = 0;
  if (roll100(r) >= successRate(g,p,'alliance',g.cities[cid],actor,target)) return { ok: true, msg: t('rules.ally_refused', { house: factionName(g, target) }) };
  const c = g.cities[cid], thr = c.gold > c.rice ? 3 : c.gold === c.rice ? 5 : 7;
  const kind = r(10) < thr ? 'gold' : 'rice';
  const quote = commandCost(g,4 * (100 - p),'alliance',c,actor,'player',kind);
  return { ok: true, quote, kind, target, msg: t('rules.ally_willing', { house: factionName(g, target) }) };
}
function payAllianceImpl(g, cid, target, kind, amount, executor) {
  const c = g.cities[cid], me = c.faction;
  if (c[kind] < amount) return { ok: false, code: kind, msg: t(kind === 'gold' ? 'rules.ally_no_gold' : 'rules.ally_no_rice'), noBook: true };
  c[kind] -= amount;
  const dst = officerCity(g, g.factions[target].ruler);
  if (dst) dst[kind] = Math.min(9999, dst[kind] + amount);
  const months = treaty(g,me,target,12,'player',executor);
  mods.emit('mission.success', g, { executor, city:c, action:'ally', source:'player' });
  return { ok: true, msg: t('rules.ally_made', { house: factionName(g, target), months }), noBook: true };
}
// 废除同盟 (bank 28 $CD0A→$CEAD→$CEC7): an ally chosen under 同盟 skips the envoy and asks only for the book;
// 是 clears both sides' timers through $D508 and nothing else — no envoy, payment, loyalty or reply. $0473=$80
// skips the officer picture ($D186), so the result is the bare message $44.
function breakAllianceImpl(g, me, target) {
  const remaining = g.factions[me].alliance[target];
  g.factions[me].alliance[target] = 0; g.factions[target].alliance[me] = 0;
  if (remaining) mods.emit('alliance.broken',g,{faction:me,target,remaining,source:'player'});
  return { ok: true, msg: t('rules.ally_broken', { house: factionName(g, target) }), plain: true };
}
const LURE = [[30, 5000, 250], [40, 4000, 450], [50, 3000, 900], [60, 2000, 1300], [70, 1000, 2000], [75, 0, 2400]];
function lureImpl(g, cid, actor, id) {
  const r = rng(g), c = g.cities[cid], a = g.officers[actor], o = g.officers[id];
  if (c.officers.length >= 10) return { ok: false, msg: t('rules.city_full') };
  if (isRuler(g, id)) return { ok: false, msg: t('rules.lure_ruler') };
  const row = LURE.find(([l]) => o.loyalty <= l);
  const p = row ? Math.floor((stat(g,a,'int') * stat(g,a,'virtue') + row[1] + 100 * (a.level - 1)) / row[2]) : 0;
  if (roll100(r) >= successRate(g,p,'lure',c,actor,id)) return { ok: true, msg: t('rules.lure_failed', { who: name(id) }), failed: true };
  const from = officerCity(g, id);
  const previous = from.faction;
  mods.emit('officer.beforeRecruit',g,{officer:o,city:c,from,source:'player'});
  from.officers = from.officers.filter((x) => x !== id); if (!from.officers.length) from.faction = NONE;
  c.officers.push(id); o.loyalty = recruitLoyalty(stat(g,g.officers[g.factions[c.faction].ruler],'virtue'), o.loyalty);
  mods.emit('officer.defected',g,{officer:o,previous,city:c,source:'player'});
  mods.emit('officer.recruited', g, { officer:o, city:c, from });
  mods.emit('mission.success', g, { executor:actor, city:c, action:'lure', source:'player' });
  return { ok: true, msg: t('rules.lure_done', { who: name(id) }), joined: id };
}
function sowImpl(g, actor, id) {
  const r = rng(g), a = g.officers[actor], o = g.officers[id];
  if (isRuler(g, id)) return { ok: false, msg: t('rules.sow_ruler') };
  const p = Math.floor((((stat(g,a,'int') + stat(g,a,'virtue')) & 255) * Math.max(98 - o.loyalty, 0)) / 100);
  if (roll100(r) >= successRate(g,p,'sow',officerCity(g,actor),actor,id)) return { ok: true, msg: t('rules.sow_failed', { who: name(id) }), failed: true };
  const loss = effect(g,Math.floor(stat(g,a,'int') / 20) + (r(256) & 3),'sow',officerCity(g,actor),actor);
  if (!loss) return { ok: true, msg: t('rules.sow_failed', { who: name(id) }), failed: true };
  const before = o.loyalty;
  changeLoyalty(g, id, -loss);
  if (o.loyalty < before) mods.emit('mission.success', g, { executor:actor, action:'sow', source:'player' });
  return { ok: true, gain: loss, msg: t('rules.sow_done', { who: name(id), n: loss, now: o.loyalty }) };
}

export const allianceOffer = command('alliance', (g, cid, executor, target) => ({ city:g.cities[cid], executor, target }), rule('allianceOffer', allianceOfferImpl),true);

export const payAlliance = command('payAlliance', (g, cid, target, kind, cost, executor) => ({ city:g.cities[cid], target, kind, cost, executor }), rule('payAlliance', payAllianceImpl),true);

export const breakAlliance = command('breakAlliance', (g, faction, target) => ({ faction, target }), rule('breakAlliance', breakAllianceImpl),true);

export const sow = command('sow', (g, executor, target) => ({ city:officerCity(g,executor), executor, target }), rule('sow', sowImpl),true);

export const lure = command('lure', (g, cid, executor, target) => ({ city:g.cities[cid], executor, target }), rule('lure', lureImpl),true);
