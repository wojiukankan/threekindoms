import { rule } from '../../../../engine/core/ruleset.js';
import { cityCap, civilGain, resourceGain, draftRate, delivered } from './city-hooks.js';
import { command, commandCost, effect, successRate } from './command-hooks.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { t, tn } from '../../../../engine/i18n/i18n.js';
import { stat, NONE, D, maxHp, rng, roads, name, cityName, equipName, SERVING, UNAPPEARED, RONIN } from '../../../../engine/core/game/context.js';
import { searchQueue, queueHead, preferOf, recruitLoyalty } from './officers.js';

// ---------- Player commands (5.3, 5.7, 5.9) ----------
// Each returns { ok, msg, ... }; the caller spends one command book on success unless noBook.
const bandI = (i) => (i <= 50 ? 0 : i <= 80 ? 1 : 2);
export const devCost = rule('devCost', function devCost(g, executor) { const r = rng(g); return [10, 12, 14, 16, 18, 20, 22, 24, 26][bandI(stat(g,g.officers[executor],'int')) * 2 + r(5)]; });
// What one 开发 / 防灾 by this officer can cost, [least, most]: the tables above without their roll (for a run of several, whose later
// costs are not rolled until each is carried out).
export const devCostRange = rule('devCostRange', (g, executor) => { const b = bandI(stat(g,g.officers[executor],'int')) * 4; return [10 + b, 18 + b]; });
export const disasterCostRange = rule('disasterCostRange', (g, executor) => { const b = [10, 13, 16][bandI(stat(g,g.officers[executor],'int'))]; return [b, b + 3]; });
// Where 开发, 防灾 and 赈济 stop (人口 in hundreds). statFull is >=: the 秘技 city's 土地 is 9999 (maxRulerCity).
export const statFull = rule('statFull', (c, k, g = mods.current) => c[k] >= cityCap(g,c,k));
export const officerStat = rule('officerStat', function officerStat(g, id, key) {
  const officer = g.officers[id];
  if (key === 'maxHp') return maxHp(officer,id,g);
  if (key === 'troopCap') return troopCap(g,id);
  return stat(g,officer,key);
});
export const changeLoyalty = rule('changeLoyalty', function changeLoyalty(g, id, delta, cap = 100) {
  const officer = g.officers[id], before = officer.loyalty;
  if (mods.has('officer.loyaltyGain')) delta = Math.trunc(mods.modify('officer.loyaltyGain',g,delta,{officer,before,cap}));
  officer.loyalty = Math.min(cap, Math.max(0, before + delta));
  mods.emit('officer.loyaltyChange', g, { officer, before, gain:officer.loyalty - before });
  return officer.loyalty;
});
function developImpl(g, cid, executor, field, cost, source = 'player') {
  const c = g.cities[cid], r = rng(g);
  const cap = cityCap(g,c,field);
  if (c[field] >= cap) return { ok: false, code: 'full', msg: t('rules.at_cap') };
  const paid = commandCost(g,cost,'develop',c,executor,source);
  if (c.gold < paid) return { ok:false, code:'gold', msg:t('rules.no_gold') };
  c.gold -= paid;
  const q = Math.floor((cost * officerStat(g, executor, 'int')) / 100);
  const d = Math.max(1, Math.floor((q * (r(8) + 10)) / 10));
  const want = field === 'pop' ? Math.max(1, Math.floor(d / 2)) : d;
  const before = c[field], gain = mods.modify('city.developmentGain', g,
    effect(g,want,'develop',c,executor,source,field), { city:c, source, action:field, executor });
  c[field] = Math.min(cap,before + civilGain(g,c,field,gain,source,executor));
  const a = c[field] - before;
  c.gov = Math.min(cityCap(g,c,'gov'), c.gov + 1 + (a >= 31 ? 1 : 0));
  mods.emit('city.developed', g, { city:c, executor, action:field, cost:paid, gain:a, source });
  return { ok: true, gain: a, msg: t(`rules.dev_${field}`, { n: field === 'pop' ? a * 100 : a }) };
}
export const disasterCost = rule('disasterCost', function disasterCost(g, executor) { const r = rng(g); return [10, 13, 16][bandI(stat(g,g.officers[executor],'int'))] + r(4); });
function preventImpl(g, cid, executor, cost, source = 'player') {
  const c = g.cities[cid], r = rng(g);
  if (statFull(c, 'disaster',g)) return { ok: false, code: 'full', msg: t('rules.prevent_full') };
  const paid = commandCost(g,cost,'prevent',c,executor,source);
  if (c.gold < paid) return { ok:false, code:'gold', msg:t('rules.no_gold') };
  c.gold -= paid;
  const q = Math.floor((cost * officerStat(g, executor, 'int')) / 100), d = Math.max(1, Math.floor((q * (6 + r(5))) / 10));
  const before = c.disaster, cap = cityCap(g,c,'disaster');
  const gain = mods.modify('city.developmentGain', g,
    effect(g,d,'prevent',c,executor,source,'disaster'), { city:c, source, action:'disaster', executor });
  c.disaster = Math.min(cap,before + civilGain(g,c,'disaster',gain,source,executor));
  mods.emit('city.developed', g, { city:c, executor, action:'disaster', cost:paid, gain:c.disaster - before, source });
  return { ok: true, gain: c.disaster - before, msg: t('rules.prevent_done', { n: c.disaster - before }) };
}
function rewardImpl(g, cid, target, gold, treasure = false, source = 'player') {
  const c = g.cities[cid], o = g.officers[target], r = rng(g);
  if (o.loyalty >= 90) return { ok: false, code: 'full', msg: t('rules.loyalty_high') };
  const V = stat(g,g.officers[g.factions[c.faction].ruler],'virtue');
  let inc;
  if (treasure) { if (c.treasure < 1) return { ok: false, code: 'treasure', msg: t('rules.no_treasure') }; c.treasure--; inc = Math.floor(((Math.floor(V / 10) + 3) * (10 + r(7))) / 10); }
  else { const paid = commandCost(g,gold,'reward',c,target,source); if (gold < 10 || c.gold < paid) return { ok: false, code: 'gold', msg: t('rules.no_gold') }; c.gold -= paid; inc = Math.floor(((Math.floor(V / 10) + Math.floor(gold / 20)) * (7 + r(4))) / 10); }
  const before = o.loyalty; changeLoyalty(g, target, effect(g,inc,'reward',c,target,source), 99);
  return { ok: true, gain: o.loyalty - before, msg: t('rules.reward_done', { who: name(target), n: o.loyalty - before }) };
}
function charityImpl(g, cid, gold, rice, source = 'player') {
  const c = g.cities[cid], r = rng(g);
  if (statFull(c, 'gov',g)) return { ok: false, code: 'full', msg: t('rules.gov_full') };
  const paid = commandCost(g,gold,'alms',c,c.officers[0],source);
  const food = commandCost(g,rice,'alms',c,c.officers[0],source,'rice');
  if ((!gold && !rice) || c.gold < paid || c.rice < food) return { ok: false, code: 'gold', msg: t('rules.no_gold_rice') };
  c.gold -= paid; c.rice -= food;
  const Vg = stat(g,g.officers[c.officers[0]],'virtue');
  const q = Math.floor(((gold + rice) * Vg) / 2000), d = Math.floor((q * (10 + r(7))) / 10);
  const before = c.gov, cap = cityCap(g,c,'gov'), executor = c.officers[0];
  const gain = mods.modify('city.developmentGain', g,
    effect(g,d,'alms',c,executor,source,'gov'), { city:c, source, action:'gov', executor });
  c.gov = Math.min(cap,before + civilGain(g,c,'gov',gain,source,executor));
  mods.emit('city.developed', g, { city:c, executor:c.officers[0], action:'gov', cost:paid, rice:food, gain:c.gov - before, source });
  return { ok: true, gain: c.gov - before, msg: t('rules.gov_up', { n: c.gov - before }) };
}
// 武将不能读书 (officer.study): no officer, the
// player's or the computer's, raises 智力 by study. 书馆 is greyed out in the city menu, and the AI's study draw
// (ai.js domestic) finds no one, as when every officer is outside 50–79.
// Its refusal reads t('rules.no_study') (study() below, and the dock).
// 书馆's fee and the least it raises 智力 (+0–4 on top), by the 智力 before (`0x386AD`: 80, then 30 / 60).
const canStudy = rule('studyAllowed', () => true);
export const studyAllowed = g => mods.rule('officer.study', g, canStudy(g));
export const studyFee = rule('studyFee', (int) => (int <= 30 ? [30, 5] : int <= 60 ? [20, 8] : [10, 6]));
function studyImpl(g, cid, id, source = 'player') {
  const c = g.cities[cid], o = g.officers[id], r = rng(g);
  if (!studyAllowed(g)) return { ok: false, code: 'off', msg: t('rules.no_study') };
  if (!D.cities[cid].facilities.school) return { ok: false, code: 'facility', msg: t('rules.no_school') };
  if (o.int >= 80) return { ok: false, code: 'full', msg: t('rules.int_cap') };
  const [fee, base] = studyFee(o.int);
  const cost = commandCost(g,fee,'school',c,id,source);
  if (c.gold < cost) return { ok: false, code: 'gold', msg: t('rules.no_gold') };
  c.gold -= cost; const inc = effect(g,base+r(5),'school',c,id,source); o.int += inc;
  const result = { ok: true, gain: inc, cost, msg: t('rules.study_done', { who: name(id), n: inc, cost }) };
  mods.emit('officer.studySuccess', g, { officer:o, city:c, source, result, name:name(id) });
  return result;
}
function healImpl(g, cid, id, source = 'player') {
  const c = g.cities[cid], o = g.officers[id], r = rng(g), max = maxHp(o,id,g);
  if (!D.cities[cid].facilities.hospital) return { ok: false, code: 'facility', msg: t('rules.no_hospital') };
  if (o.hp >= max) return { ok: false, code: 'full', msg: t('rules.hp_full') };
  const cost = commandCost(g,50,'hospital',c,id,source);
  if (c.gold < cost) return { ok: false, code: 'gold', msg: t('rules.no_gold') };
  c.gold -= cost; const before = o.hp; o.hp = Math.min(max, o.hp + effect(g,35+r(11),'hospital',c,id,source));
  if (o.hp > before) mods.emit('officer.healed',g,{officer:o,city:c,before,gain:o.hp-before,source});
  return { ok: true, gain: o.hp - before, cost, msg: t('rules.heal_done', { who: name(id), n: o.hp - before }) };
}
export const conscriptMax = rule('conscriptMax', function conscriptMax(c,g = mods.current,source = 'player') {
  const {cost,gain} = draftRate(g,c,source);
  if (!gain) return 0;
  return Math.max(0,Math.min(Math.floor((cityCap(g,c,'reserve')-c.reserve)/gain),cost ? Math.floor(c.gold/cost) : Infinity));
});
// What the city's officers can still lead (1000 each, as 分兵 fills them) beyond the soldiers they have and the
// reserve: the shortfall 征兵 tells the player of (阿拉神丁@qq, 2026-11-18). cap: what they can lead in all;
// have: their soldiers (each counted to 1000) and the reserve; need: cap − have, never below 0.
export const PER_OFFICER = 1000;
export function troopCap(g,id) {
  if (!mods.has('officer.troopCap')) return PER_OFFICER;
  return Math.max(0,Math.floor(mods.modify('officer.troopCap',g,PER_OFFICER,{officer:g.officers[id]})));
}
export const conscriptNeed = rule('conscriptNeed', function conscriptNeed(g, c) {
  let cap=0, have=c.reserve;
  for (const id of c.officers) {
    const max=troopCap(g,id);
    cap+=max;
    have+=Math.min(max,g.officers[id].soldiers);
  }
  return { cap, have, need: Math.max(0, cap - have) };
});
function conscriptImpl(g, cid, hundreds, source = 'player') {
  const c = g.cities[cid];
  if (hundreds < 1 || hundreds > conscriptMax(c,g,source)) return { ok: false, msg: t('rules.cannot_conscript') };
  const {cost,gain} = draftRate(g,c,source);
  c.gold -= cost * hundreds; c.reserve += gain * hundreds;
  return { ok: true, msg: t('rules.conscript_done', { n: hundreds * gain }) };
}
// 分兵 (5.9 §8): round to 100, +100 while ≤999 (so 1000 max), −100 keeps reserve ≤10000. No book.
export const assignTroops = rule('assignTroops', function assignTroops(g, cid, id, delta, source='player') {
  const c = g.cities[cid], o = g.officers[id];
  const limit = cityCap(g,c,'reserve');
  const before=o.soldiers, cap=troopCap(g,id);
  const rem = o.soldiers % 100; o.soldiers -= rem; c.reserve += rem;
  if (c.reserve > limit) { o.soldiers += c.reserve - limit; c.reserve = limit; }
  const room=cap-o.soldiers;
  if (delta>0 && room>0 && (cap!==PER_OFFICER || room>=100) && c.reserve>0) {
    const n=Math.min(100,c.reserve,room);
    o.soldiers+=n; c.reserve-=n;
  }
  if (delta < 0 && o.soldiers > 0 && !rem && c.reserve + 100 <= limit) { o.soldiers -= 100; c.reserve += 100; }
  if (before!==o.soldiers) mods.emit('officer.troopsChanged',g,{officer:o,city:c,before,delta:o.soldiers-before,source});
});
function moveOfficersImpl(g, from, to, ids, source = 'player') {
  const a = g.cities[from], b = g.cities[to];
  if (!roads(from).includes(to)) return { ok: false, msg: t('rules.move_road') };
  if (b.faction !== a.faction && b.faction !== NONE) return { ok: false, msg: t('rules.move_own') };
  if (b.officers.length + ids.length > 10) return { ok: false, msg: t('rules.move_full') };
  const f = a.faction, ruler = g.factions[f].ruler;
  a.officers = a.officers.filter((x) => !ids.includes(x));
  b.officers.push(...ids);
  if (ids.includes(ruler)) { b.officers = [ruler, ...b.officers.filter((x) => x !== ruler)]; g.factions[f].city = to; }
  if (!a.officers.length) a.faction = NONE;
  b.faction = f;
  if (mods.has('officer.moved')) for (const id of ids)
    mods.emit('officer.moved',g,{officer:g.officers[id],from,to,city:b,source});
  return { ok: true, msg: t('rules.move_done', { who: ids.map(name).join(t('rules.list_sep')), city: cityName(to) }) };
}
function transportImpl(g, from, to, gold, rice, treasure, source = 'player') {
  const a = g.cities[from], b = g.cities[to];
  if (!roads(from).includes(to) || b.faction !== a.faction) return { ok: false, msg: t('rules.transport_road') };
  gold = Math.min(gold, a.gold, cityCap(g,b,'gold') - b.gold); rice = Math.min(rice, a.rice, cityCap(g,b,'rice') - b.rice); treasure = Math.min(treasure, a.treasure, cityCap(g,b,'treasure') - b.treasure);
  if (!gold && !rice && !treasure) return { ok: false, msg: t('rules.transport_none') };
  a.gold -= gold; a.rice -= rice; a.treasure -= treasure;
  gold = delivered(g,a,b,'gold',gold,source);
  rice = delivered(g,a,b,'rice',rice,source);
  treasure = delivered(g,a,b,'treasure',treasure,source);
  b.gold += gold; b.rice += rice; b.treasure += treasure;
  return { ok: true, msg: t('rules.transport_done', { city: cityName(to), gold, rice, treasure: treasure ? t('rules.transport_treasure', { n: treasure }) : '' }) };
}
function appointImpl(g, cid, id) {
  const c = g.cities[cid];
  if (c.officers.includes(g.factions[c.faction].ruler)) return { ok: false, msg: t('rules.appoint_ruler') };
  const previous = c.officers[0];
  c.officers = [id, ...c.officers.filter((x) => x !== id)];
  if (previous !== id) mods.emit('officer.appointed',g,{officer:g.officers[id],city:c,previous,source:'player'});
  if (previous !== id) mods.emit('city.governorChanged', g, { city:c, previous, id });
  return { ok: true, msg: t('rules.appoint_done', { who: name(id), city: cityName(cid) }), noBook: true };
}
function buyRiceImpl(g, cid, rice, source = 'player') {
  const c = g.cities[cid], [, buy] = D.cities[cid].rice_rate;
  if (!buy) return { ok: false, code: 'facility', msg: t('rules.no_market') };
  const max = Math.ceil((c.gold * buy) / 100); rice = Math.min(rice, max, cityCap(g,c,'rice') - c.rice);
  if (rice <= 0) return { ok: false, code: 'gold', msg: t('rules.no_gold') };
  c.gold = Math.max(0, c.gold - Math.floor((rice * 100) / buy)); rice = Math.min(cityCap(g,c,'rice')-c.rice,resourceGain(g,c,'rice',rice,source,'buy_rice'));
  c.rice += rice;
  return { ok: true, msg: t('rules.buy_rice_done', { n: rice }) };
}
function sellRiceImpl(g, cid, rice) {
  const c = g.cities[cid], [sell] = D.cities[cid].rice_rate;
  if (!sell) return { ok: false, code: 'facility', msg: t('rules.no_market') };
  rice = Math.min(rice, c.rice); if (rice <= 0) return { ok: false, code: 'rice', msg: t('rules.no_rice') };
  c.rice -= rice; c.gold = Math.min(cityCap(g,c,'gold'), c.gold + resourceGain(g,c,'gold',Math.floor((rice * sell) / 100),'player','sell_rice'));
  return { ok: true, msg: t('rules.sell_rice_done', { n: rice }) };
}
function sellTreasureImpl(g, cid, n) {
  const c = g.cities[cid]; n = Math.min(n, c.treasure);
  if (n <= 0) return { ok: false, code: 'treasure', msg: t('rules.no_treasure') };
  c.treasure -= n; const gold = resourceGain(g,c,'gold',100*n,'player','sell_treasure');
  c.gold = Math.min(cityCap(g,c,'gold'), c.gold + gold);
  return { ok: true, msg: tn('rules.sell_treasure_done', n, { gold }) };
}
// Special items in the strategy shop (`0x38A7B`): owner or stat gate, plus a one-time global bought
// flag (`$6FE1`) written only when the purchase goes through. 狼牙枪/圣者之衣 compare against 91 here.
// need: the refusal's message key and its numbers (rules.*), looked up when it is told.
const exclusive = (bit, id) => ({
  bit, ok: (o) => o.id === id,
  get need() { return ['rules.only_officer', { who: name(id) }]; },
});
const SPECIAL = { 15: exclusive(0x02, 38), 23: exclusive(0x04, 153),
  22: { bit: 0x08, ok: (o,g) => stat(g,o,'war') >= 91, need: ['rules.need_war', { n: 91 }] }, 30: { bit: 0x10, ok: (o,g) => stat(g,o,'virtue') >= 91, need: ['rules.need_virtue', { n: 91 }] } };
// The battlefield shop entry (file 0x1274B) compares 武力/人德 with 90 (BCC on #$5A); the city entry uses 91.
const FIELD_SPECIAL = { 22: { ok: (o,g) => stat(g,o,'war') >= 90, need: ['rules.need_war', { n: 90 }] }, 30: { ok: (o,g) => stat(g,o,'virtue') >= 90, need: ['rules.need_virtue', { n: 90 }] } };
export const equipBlock = rule('equipBlock', function equipBlock(g, id, eq, { field = false } = {}) {
  const sp = SPECIAL[eq]; if (!sp) return null;
  if ((g.specialBought || 0) & sp.bit) return t('rules.sold_out');
  const test = (field && FIELD_SPECIAL[eq]) || sp;
  return test.ok(g.officers[id],g) ? null : t(...test.need);
});
export function changeEquipment(g,id,item,source) {
  const officer=g.officers[id], kind=item<24?'weapon':'armor', offset=kind==='armor'?24:0;
  const previous=officer[kind]+offset;
  officer[kind]=item-offset;
  if (previous!==item) mods.emit('officer.unequipped',g,{officer,kind,item:previous,replacement:item,source});
  mods.emit('officer.equipped',g,{officer,kind,item,previous,source});
}
// Index zero in each equipment category is the game's unequipped slot.
export function unequip(g,id,kind) {
  if (kind==='weapon' || kind==='armor') changeEquipment(g,id,kind==='weapon'?0:24,'mod');
}
// Put a bought item on (no refund for the old one) and mark a special piece as sold for the rest of the game.
export const wearEquip = rule('wearEquip', function wearEquip(g, id, eq, source = 'player') {
  if (SPECIAL[eq]) g.specialBought = (g.specialBought || 0) | SPECIAL[eq].bit;
  changeEquipment(g,id,eq,source);
  return t('rules.wear_done', { who: name(id), item: equipName(eq) });
});
function buyEquipImpl(g, cid, id, eq, source = 'player') {
  const c = g.cities[cid], e = D.equipment[eq];
  if (!D.cities[cid].facilities.weapons || !D.cities[cid].shop.includes(eq)) return { ok: false, msg: t('rules.not_sold') };
  const block = equipBlock(g, id, eq); if (block) return { ok: false, msg: t('rules.equip_block', { item: equipName(eq), why: block }) };
  const cost = commandCost(g,e.price,'smithy',c,id,source);
  if (c.gold < cost) return { ok: false, code: 'gold', msg: t('rules.no_gold') };
  c.gold -= cost;
  return { ok: true, msg: wearEquip(g, id, eq,source) };
}

// 搜索 (5.7): matrix row by roster/int/virtue band; candidates from the city's table, else ronin nearby.
const band = (v) => (v <= 40 ? 40 : v <= 80 ? 80 : 99);
function searchImpl(g, cid, executor, source = 'player') {
  const city = g.cities[cid], total = () => city.gold + city.rice + city.treasure;
  const before = total(), result = searchOnce(g, cid, executor, source);
  if (result.joined != null || total() > before) mods.emit('mission.success', g, {
    executor, city, action:result.joined != null ? 'hire' : 'supplies', source,
  });
  return result;
}
function searchOnce(g, cid, executor, source) {
  const c = g.cities[cid], o = g.officers[executor], r = rng(g);
  const n = Math.min(10, c.officers.length);
  const row = D.search_outcomes[`${Math.max(1, n)},${band(stat(g,o,'int'))},${band(stat(g,o,'virtue'))}`];
  const full = c.officers.length >= 10;
  const recruit = full ? null : mods.rule('talent.search', g, null, { city:c, executor });
  if (recruit) {
    join(g, cid, recruit.id,source);
    return { ok:true, msg:recruit.msg, joined:recruit.id };
  }
  let res = row[r(8)];
  let cand = null;
  if (!full && (res === 5 || res === 6)) {
    cand = searchCandidate(g, cid);
    if (cand == null) { do res = [1, 1, 2, 2, 8, 8, 8, 8][r(8)]; while (res >= 5); }
    // Only an entry of the city's table meets the preference table; a 下野 officer from the ronin scan keeps 5 or 6 (D50)
    else if (g.officers[cand].status === UNAPPEARED && preferOf(g, cand) != null) res = 7; // 心向 lapsed: 5 or 6 (preferOf)
  }
  if (full) while (res >= 5) res = row[r(8)];
  const extra = () => { let v; do v = r(256); while (v >= 41); return v; };
  // code and n: what was found, as data (the city's 上次搜索 note keeps it: batch.js searchNoteOf); msg tells it.
  if (res === 1) { const v = resourceGain(g,c,'gold',30+extra(),source,'search'); c.gold = Math.min(cityCap(g,c,'gold'), c.gold + v); return { ok: true, code: 'gold', n: v, msg: t('rules.found_gold', { n: v }) }; }
  if (res === 2) { const v = resourceGain(g,c,'rice',50+extra(),source,'search'); c.rice = Math.min(cityCap(g,c,'rice'), c.rice + v); return { ok: true, code: 'rice', n: v, msg: t('rules.found_rice', { n: v }) }; }
  if (res === 3) { const v = resourceGain(g,c,'gold',80+extra(),source,'search'); c.gold = Math.min(cityCap(g,c,'gold'), c.gold + v); return { ok: true, code: 'much_gold', n: v, msg: t('rules.found_much_gold', { n: v }) }; }
  if (res === 4) { const v = 1 + r(3); c.treasure = Math.min(cityCap(g,c,'treasure'), c.treasure + v); return { ok: true, code: 'treasure', n: v, msg: tn('rules.found_treasure', v) }; }
  if (res === 8) return { ok: true, nothing: true, msg: t('rules.found_nothing') };
  const who = g.officers[cand];
  if (res === 5) { join(g, cid, cand,source); return { ok: true, msg: t('rules.will_serve', { who: name(cand) }), joined: cand }; }
  if (res === 6) {
    // The quote shows the payable fee. Keep the base price for hire(), which applies discounts once.
    const price = Math.floor((who.hp + stat(g,who,'war') + stat(g,who,'int')) / 3);
    const fee = commandCost(g,price,'hire',c,executor,source);
    return { ok: true, offer: cand, price, msg: t('rules.asks_price', { who: name(cand), n: fee }) };
  }
  const pf = preferOf(g, cand);
  // Preserve the original draw when unmodified. A custom percentage may
  // fall between the original sixteenths, so roll it in hundredths.
  const threshold = c.faction === pf ? 2 : 13;
  const base = 100 * (16 - threshold) / 16;
  const rate = successRate(g,base,'hire',c,executor,cand,source);
  const accept = rate === base ? r(16) >= threshold : r(10000) >= 10000 - Math.round(rate*100);
  if (accept) { join(g, cid, cand,source); return { ok: true, msg: t('rules.virtue_join', { who: name(cand) }), joined: cand }; }
  return { ok: true, msg: t('rules.refused', { who: name(cand) }), refused: cand };
}
function searchCandidate(g, cid) {
  const head = queueHead(g, searchQueue(cid));
  if (head?.ready) return head.id;
  const near = [cid, ...roads(cid)];
  return g.officers.find((o) => o.status === RONIN && near.includes(o.loc))?.id ?? null;
}
function hireImpl(g, cid, id, price, executor, source = 'player') {
  const c = g.cities[cid];
  price = commandCost(g,price,'hire',c,executor,source);
  if (c.gold < price) return { ok: false, code: 'gold', msg: t('rules.no_gold') };
  c.gold -= price; join(g, cid, id,source);
  mods.emit('mission.success', g, { executor, city:c, action:'hire', source });
  return { ok: true, msg: t('rules.hired', { who: name(id) }), joined: id };
}
function join(g, cid, id, source) {
  const c = g.cities[cid], o = g.officers[id];
  mods.emit('officer.beforeRecruit',g,{officer:o,city:c,source});
  mods.emit('talent.join', g, { city:c, id });
  if (o.status === RONIN) o.loyalty = recruitLoyalty(stat(g,g.officers[g.factions[c.faction].ruler],'virtue'), o.loyalty);
  o.status = SERVING; c.officers.push(id);
  mods.emit('officer.recruited', g, { officer:g.officers[id], city:c });
}

export const develop = command('develop', (g, cid, executor, field, cost, source = "player") => ({ city:g.cities[cid], executor, field, cost, source }), rule('develop', developImpl));

export const prevent = command('prevent', (g, cid, executor, cost, source = "player") => ({ city:g.cities[cid], executor, cost, source }), rule('prevent', preventImpl));

export const reward = command('reward', (g, cid, target, gold, treasure, source = "player") => ({ city:g.cities[cid], target, gold, treasure, source }), rule('reward', rewardImpl));

export const charity = command('alms', (g, cid, gold, rice, source = "player") => ({ city:g.cities[cid], executor:g.cities[cid].officers[0], gold, rice, source }), rule('charity', charityImpl));

export const study = command('school', (g, cid, executor, source = "player") => ({ city:g.cities[cid], executor, source }), rule('study', studyImpl));

export const heal = command('hospital', (g, cid, executor, source = "player") => ({ city:g.cities[cid], executor, source }), rule('heal', healImpl));

export const conscript = command('conscript', (g, cid, hundreds, source = "player") => ({ city:g.cities[cid], hundreds, source }), rule('conscript', conscriptImpl));

export const moveOfficers = command('move', (g, cid, to, ids, source = "player") => ({ city:g.cities[cid], to, ids, source }), rule('moveOfficers', moveOfficersImpl));

export const transport = command('transport', (g, cid, to, gold, rice, treasure, source = "player") => ({ city:g.cities[cid], to, gold, rice, treasure, source }), rule('transport', transportImpl));

export const appoint = command('appoint', (g, cid, target) => ({ city:g.cities[cid], target }), rule('appoint', appointImpl));

export const buyRice = command('buy_rice', (g, cid, rice, source = "player") => ({ city:g.cities[cid], rice, source }), rule('buyRice', buyRiceImpl));

export const sellRice = command('sell_rice', (g, cid, rice) => ({ city:g.cities[cid], rice }), rule('sellRice', sellRiceImpl));

export const sellTreasure = command('sell_treasure', (g, cid, amount) => ({ city:g.cities[cid], amount }), rule('sellTreasure', sellTreasureImpl));

export const buyEquip = command('smithy', (g, cid, executor, item, source = "player") => ({ city:g.cities[cid], executor, item, source }), rule('buyEquip', buyEquipImpl));

export const search = command('search', (g, cid, executor, source = "player") => ({ city:g.cities[cid], executor, source }), rule('search', searchImpl));

export const hire = command('hire', (g, cid, target, cost, executor, source = "player") => ({ city:g.cities[cid], target, cost, executor, source }), rule('hire', hireImpl));
