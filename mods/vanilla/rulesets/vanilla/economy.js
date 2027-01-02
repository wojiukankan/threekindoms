import { rule } from '../../../../engine/core/ruleset.js';
import { riotProtected } from './balance.js';
import { cityCap, resourceGain } from './city-hooks.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { NONE, D, rng } from '../../../../engine/core/game/context.js';

// ---------- Income (5.2): every city, ID 29→0, regardless of owner ----------
// Empty cities too: the original's loop (bank25 $A429 / $A5EE) has no owner test, so an empty city's gold and rice grow
// every year, and the AI's vacant expansion subtracts them from what it must bring (B1FD). Skipping them made the AI
// take far fewer empty cities (docs/dev/pitfalls/rules.md, 123@devblog).
const GOV_C = (t) => (t <= 50 ? 50 : t <= 70 ? 60 : t <= 80 ? 70 : t <= 90 ? 80 : t <= 99 ? 90 : 100);
function seasonalIncome(g,city,kind,rates,preview) {
  const value = kind === 'gold' ? city.industry : city.land;
  const q = Math.floor((city.pop * (Math.floor(value / rates[0]) + rates[1])) / (kind === 'gold' ? 80 : 60));
  let amount = Math.floor((q * GOV_C(city.gov)) / 100);
  if (mods.has('ai.income')) amount = mods.modify('ai.income',g,amount,{city,kind,preview});
  if (mods.has('city.income')) amount = mods.modify('city.income',g,amount,{city,kind,preview});
  return resourceGain(g,city,kind,Math.floor(amount),'season','income',preview);
}

// The income ledger reports the gross amount, even when storage is full.
// Queries also show how much would actually fit, without running a turn.
export const previewCityIncome = rule('previewCityIncome', function(g, ref, kind) {
  const city = typeof ref === 'number' ? g.cities[ref] : ref;
  const amount = seasonalIncome(g,city,kind,D.rules.income_ab[g.level],true);
  const before = city[kind], cap = cityCap(g,city,kind,undefined,true);
  const after = Math.min(cap,before + amount);
  return { amount, gain:after - before, before, after, cap };
});

export const income = rule('income', function(g, kind) {
  const rates = D.rules.income_ab[g.level];
  const out = [];
  for (const c of [...g.cities].reverse()) {
    const inc = seasonalIncome(g,c,kind,rates,false);
    c[kind] = Math.min(cityCap(g,c,kind), c[kind] + inc);
    out.push([c.id, inc]);
  }
  return out;
});

// ---------- Disasters and riots (5.5) ----------
function disasterK(c, r) {
  const Dv = c.disaster;
  let k, b;
  if (Dv === 0) { k = 0; b = 0; } else if (Dv < 20) { k = 2; b = 0; } else if (Dv < 50) { k = 4; b = 1; } else if (Dv < 80) { k = 6; b = 5; } else if (Dv < 99) { k = 8; b = 7; } else { k = 10; b = 10; }
  if (Dv >= 20) c.disaster = Math.max(0, Dv - (b + r(6)));
  return k;
}
// k is the mitigation share in tenths (0, 2, 4, 6, 8, 10); the remaining (10 - k) / 10 of the base loss applies.
const qLoss = (v, k) => Math.floor((Math.floor(v / 4) * (10 - k)) / 10);
const hLoss = (v, k) => Math.floor((Math.floor(v / 2) * (10 - k)) / 10);
export const disaster = rule('disaster', function(g, kind) {
  const r = rng(g), list = kind === 'drought' ? D.rules.drought_cities : D.rules.flood_cities, hit = [];
  for (const cid of [...list, null]) {
    const c = g.cities[cid];
    const base = 100/6;
    const chance = c && mods.has('city.disasterChance') ? mods.modify('city.disasterChance',g,base,{city:c,kind}) : base;
    // Preserve the original draw, including the sentinel at the end of the table.
    if ((chance === base ? r(6) !== 0 : r(10000) >= chance*100) || cid == null) continue;
    if (!c || c.faction === NONE) continue;
    const k = disasterK(c, r);
    // 防灾 99 holds: no loss, and the event says so with k = 10 (0 is 防灾 0, the worst loss; tests/rules/disaster.test.mjs).
    if (k === 10) { hit.push([cid, 10]); continue; }
    const damage = (key,loss,id) => mods.has('city.disasterDamage')
      ? Math.max(0,Math.min(id == null ? c[key] : g.officers[id].soldiers, Math.floor(
        mods.modify('city.disasterDamage',g,loss,{city:c,kind,key,id,mitigation:k})))) : loss;
    c.pop -= damage('pop',qLoss(c.pop, k));
    if (kind === 'drought') { c.land -= damage('land',qLoss(c.land,k)); for (const id of c.officers) g.officers[id].soldiers -= damage('soldiers',qLoss(g.officers[id].soldiers,k),id); }
    else { c.industry -= damage('industry',qLoss(c.industry,k)); c.rice -= damage('rice',hLoss(c.rice,k)); }
    hit.push([cid, k]);
  }
  for (const [id, mitigation] of hit) mods.emit('city.disaster', g, { city:g.cities[id], kind, mitigation });
  return hit;
});
export const riots = rule('riots', function(g) {
  if (riotProtected(g)) return [];
  const r = rng(g), out = [];
  for (const c of g.cities) {
    if (!c || c.faction === NONE) continue;
    if (c.riot > 0) { c.riot--; continue; }
    const p = c.gov >= 50 ? 0 : c.gov >= 40 ? 5 : c.gov >= 30 ? 10 : c.gov >= 20 ? 30 : 50;
    const chance = mods.has('city.riotChance') ? mods.modify('city.riotChance',g,p,{city:c}) : p;
    if (chance <= 0 || r(100) >= chance) continue;
    c.riot = 6;
    const k = { 5: [1, 4], 10: [2, 6], 30: [3, 7], 50: [4, 8] }[p || 5], type = 1 + r(3);
    const cut = (v, kk) => v - Math.floor(v / 16) * kk;
    if (type === 1) c.pop = cut(c.pop, k[0]);
    else if (type === 2) { c.gold = cut(c.gold, k[1]); c.rice = cut(c.rice, k[1]); }
    else { c.land = cut(c.land, k[1]); c.industry = cut(c.industry, k[1]); }
    out.push([c.id, type]);
  }
  return out;
});
