import { mortality } from './warring.js';
import { rule } from '../../../../engine/core/ruleset.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { stat, NONE, DEAD, D, maxHp, rng, officerCity, citiesOf, SERVING, UNAPPEARED, RONIN, roads } from '../../../../engine/core/game/context.js';

// ---------- Appearance, death, succession (6.6) ----------
// 登场队列: a city's 搜索 table and a faction's 自动出仕 table are read in order; only the first officer
// not yet appeared counts, and until his year comes the queue waits (搜索 then finds nearby ronin instead).
// An AI faction's 搜索 reads the same table its own way (C5D2, core/turn/ai.js housekeeping).
import { defaults, debutYear } from './balance.js';
import { heirsOf } from './realm.js';
export const searchQueue = (cid) => D.search_table[String(cid)] || [];
export const joinQueue = (f) => D.join_table[String(f)] || [];
export function queueHead(g, list) {
  const id = list.find((i) => g.officers[i].status === UNAPPEARED);
  return id == null ? null : { id, ready: debutYear(g,id) <= g.year };
}
// How and where an officer enters play: kind 'initial' (in a city at the start), 'search' (city's 搜索 queue,
// order = place in it), 'auto' (joins the faction's ruler city by himself) or 'phantom' (an 阿会喃 copy that came
// out of 王莆, core/turn/ahuinan.js); prefer = faction he favours when found.
export function debutInfo(id,g=mods.current) {
  const o = D.officers[id];
  if (o.localName) return {year:o.year,prefer:null,kind:'local',city:o.city};
  if (o.clone) return { year: o.year, prefer: null, kind: 'phantom' };
  const prefer = Object.entries(D.rules.search_preference).find(([, ids]) => ids.includes(id))?.[0];
  const base = { year: debutYear(g,id), prefer: prefer == null ? null : Number(prefer) };
  for (const [k, list] of Object.entries(D.search_table)) { const i = list.indexOf(id); if (i >= 0) return { ...base, kind: 'search', city: Number(k), order: i + 1 }; }
  for (const [k, list] of Object.entries(D.join_table)) { const i = list.indexOf(id); if (i >= 0) return { ...base, kind: 'auto', faction: Number(k), order: i + 1 }; }
  return { ...base, kind: 'initial', city: o.city };
}
// What 搜索 in this city can turn up now: the queue head (ready or waiting for his year), how many are still
// to come, whether the city is too full to take anyone, and the ronin a search could find instead.
export function cityTalent(g, cid) {
  const list = searchQueue(cid), near = [cid, ...roads(cid)];
  return {
    list, head: queueHead(g, list), left: list.filter((i) => g.officers[i].status === UNAPPEARED).length,
    full: g.cities[cid].officers.length >= 10, ronin: g.officers.filter((o) => o.status === RONIN && near.includes(o.loc)).map((o) => o.id),
  };
}

export const autoJoin = rule('autoJoin', function(g, f) {
  const head = queueHead(g, joinQueue(f));
  if (!head?.ready) return null;
  const id = head.id;
  const c = g.cities[g.factions[f].city];
  if (!c || c.faction !== f || c.officers.length >= 10) return null;
  mods.emit('officer.beforeRecruit',g,{officer:g.officers[id],city:c,source:'auto'});
  g.officers[id].status = SERVING; c.officers.push(id);
  mods.emit('officer.recruited', g, { officer:g.officers[id], city:c });
  return { id, city: c.id };
});
// A ruler taken prisoner (D49, smdqj@devblog, 2026-11-13). The original gates every capture on loyalty 100, so this
// needs a ruler whose loyalty was edited down; its own answer there is an anomaly (he stays his house's ruler while
// serving his captor, and the house's queue joins the captor's city: docs/曹操被俘后自动出仕的原版对照_2026-11-13.md).
// Here the house crowns an heir as if he had died (checkFactions, and rotate for a record saved in the stuck state),
// or falls when it has no city left; then its 自动出仕 queue follows him.
export const rulerTaken = (g, f) => {
  const id = g.factions[f].ruler, c = id == null || g.officers[id].status !== SERVING ? null : officerCity(g, id);
  return !!c && c.faction !== f;
};
// 0.3.4 and before wrote the prisoner at the head of his captor's city, over the captor's own ruler when he was
// there too: a record from then gets the ruler back in front (the first of a city's list is its 太守).
export function rulerFirst(g, c) {
  const lord = g.factions[c.faction]?.ruler;
  if (c.officers.includes(lord)) c.officers = [lord, ...c.officers.filter((x) => x !== lord)];
}
// The queue of a house that fell with its ruler in another's service: on the house's place in the turn order the
// head joins the city he serves in, under autoJoin's terms (his year, one a turn, room in the city). It stops once he
// is dead or out of office; a house that fell any other way has no such ruler and its queue rests, as in the original.
export function followJoin(g, f) {
  const fac = g.factions[f], lord = fac.ruler == null ? fac.fallen : null;
  if (lord == null || g.officers[lord].status !== SERVING) return null;
  const head = queueHead(g, joinQueue(f)), c = officerCity(g, lord);
  if (c) rulerFirst(g, c);
  if (!head?.ready || !c || c.officers.length >= 10) return null;
  mods.emit('officer.beforeRecruit',g,{officer:g.officers[head.id],city:c,source:'auto'});
  g.officers[head.id].status = SERVING; c.officers.push(head.id);
  mods.emit('officer.recruited', g, { officer:g.officers[head.id], city:c });
  return { id: head.id, city: c.id, faction: c.faction, lord };
}


// 武将不战死 (war.lethalFate; playtest of 2026-10-30, T16/T17):
// a general brought to 0 HP in war is taken prisoner by the other side instead of slain, coming out with SPARED_HP.
// A ruler too since 2026-11-26 (the mode is there to gather officers): taken, he leaves the field, so he no longer
// holds his last city to day 30 as a ruler kept alive there did (Desktop 0.2.3, 2026-10-31); he serves his captor and
// his house crowns an heir or falls (rulerTaken, succession). The original has no capture of a ruler.
export const SPARED_HP = 30;
export const deathAllowed = (g,id,source) => !mods.has('officer.beforeDeath') ||
  mods.rule('officer.beforeDeath',g,true,{officer:g.officers[id],id,source}) !== false;
export const spared = (g, id) => deathAllowed(g,id,'battle') ? mods.rule('war.lethalFate', g, null, { id }) : 'captured';
// 心向 (search_preference: officers who favour a house when found). Under 武将不战死 it lapses once the house's ruler has
// been taken (g.preferLost, written by succession) or the house has fallen; they are then found like anyone else (免费
// 出仕 or a price), whoever searches. The original keeps a house's preference for good; this is the mode's own rule.
export const preferLost = (g, f) => mods.rule('talent.preferenceLost', g, false, { faction:f });
const prefHouse = (id) => { const f = Object.entries(D.rules.search_preference).find(([, ids]) => ids.includes(id))?.[0]; return f == null ? null : Number(f); };
// The house an officer favours in this game, or null (none, or lapsed).
export const preferOf = (g, id) => { const f = prefHouse(id); return f == null || preferLost(g, f) ? null : f; };
// 武将不老 (officer.aging): nobody dies of age; war deaths stay.
export const naturalDeaths = rule('naturalDeaths', function(g, f) {
  if (!mods.rule('officer.aging', g, g.balance?.aging??defaults.aging, { faction:f })) return [];
  const rate=mortality(g), r = rng(g), dead = [], ruler = g.factions[f].ruler;
  for (const c of citiesOf(g, f)) {
    for (let i = 0; i < c.officers.length; i++) { // the original advances the slot even after compaction (skip quirk kept)
      const id = c.officers[i];
      if (id === ruler) continue;
      if (dies(id)) { kill(g, id); dead.push(id); }
    }
  }
  if (ruler != null && dies(ruler)) { kill(g, ruler); dead.push(ruler); }
  return dead;
  function dies(id) {
    const d = g.year - (g.officers[id].death??D.officers[id].death);
    const chances=g.balance?.deathChance??defaults.deathChance;
    return d >= 0 && r(200) < rate * chances[Math.min(chances.length-1,d)] && deathAllowed(g,id,'aging');
  }
});
export function kill(g, id) {
  const o = g.officers[id], c = officerCity(g, id);
  if (o.status !== DEAD) mods.emit('officer.beforeDeath',g,{officer:o,city:c});
  o.status = DEAD; o.hp = 0;
  mods.emit('officer.death', g, { officer:o, city:c });
  if (c) { c.officers = c.officers.filter((x) => x !== id); if (!c.officers.length) c.faction = NONE; }
}

export const heirCandidates = rule('heirCandidates', function(g, f) {
  return citiesOf(g, f).flatMap((c) => c.officers);
});
export const autoHeir = rule('autoHeir', function(g, f) {
  const cands = heirCandidates(g, f);
  const pref = heirsOf(g,D,f).find((id) => cands.includes(id));
  if (pref != null) return pref;
  let best = null;
  for (const id of cands) if (best == null || stat(g,g.officers[id],'virtue') >= stat(g,g.officers[best],'virtue')) best = id;
  return best;
});
export const crown = rule('crown', function(g, f, heir, oldRuler) {
  const r = rng(g), fac = g.factions[f], c = officerCity(g, heir), quit = [];
  fac.ruler = heir; fac.city = c.id;
  c.officers = [heir, ...c.officers.filter((x) => x !== heir)];
  if (!heirsOf(g,D,f).includes(heir)) {
    const dv = Math.floor(stat(g,g.officers[heir],'virtue') / 5) - Math.floor(stat(g,g.officers[oldRuler],'virtue') / 5);
    for (const id of heirCandidates(g, f)) {
      if (id === heir) continue;
      const o = g.officers[id];
      o.loyalty = Math.max(10, Math.min(99, o.loyalty + dv - 10));
      if (o.loyalty < 31 && r(100) < 20) quit.push(id);
    }
  }
  g.officers[heir].loyalty = 100;
  for (const id of quit) toRonin(g, id);
  mods.emit('faction.rulerChanged',g,{faction:f,oldRuler,ruler:heir,city:c,quit});
  return quit;
});
export function toRonin(g, id) {
  const c = officerCity(g, id), o = g.officers[id];
  o.status = RONIN; o.loc = c?.id ?? o.loc;
  if (c) { c.officers = c.officers.filter((x) => x !== id); if (!c.officers.length) c.faction = NONE; }
}
export const destroyFaction = rule('destroyFaction', function(g, f) {
  const oldRuler = g.factions[f].ruler;
  g.factions[f].fallen = g.factions[f].ruler; g.factions[f].ruler = null;
  for (const c of citiesOf(g, f)) { for (const id of [...c.officers]) toRonin(g, id); c.faction = NONE; }
  if (oldRuler != null) mods.emit('faction.destroyed',g,{faction:f,oldRuler});
});

// Recruit loyalty (CF3F): 8-bit subtraction wrap, then clamp 10..90.
export const recruitLoyalty = (rulerVirtue, old) => Math.min(90, Math.max(10, (70 + Math.floor(rulerVirtue / 10) - old) & 255));
export const capturedLoyalty = (old) => Math.max(10, 51 - Math.abs(50 - old));

// ---------- Experience (6.1) ----------
// Level-ups not told yet, per game: officer id → his level and 武力 before the first of them. Kept off the game
// record so a save never carries them. The original compares each general's level and 武力 with what they were
// before the fight (bank13 $C716 / $DEE9, research/experience-evidence.md §5), so two levels in one 白兵 make one
// message with the whole gain.
const untold = new WeakMap();
export function addExp(g, id, raw, queueNotice = true) {
  const o = g.officers[id];
  raw = mods.modify('officer.expGain', g, raw, { officer:o });
  o.exp = Math.min(49999, o.exp + raw);
  const th = D.rules.level_exp[o.level - 1];
  if (o.level < 8 && o.exp >= th) {
    if (queueNotice) {
      const q = untold.get(g) ?? new Map(); untold.set(g, q);
      if (!q.has(id)) q.set(id, { level: o.level, war: o.war });
    }
    const previousStats = { level:o.level, war:o.war };
    o.level++;
    const gain = o.war <= 50 ? 6 : o.war <= 70 ? 5 : o.war <= 80 ? 4 : o.war <= 89 ? 2 : 0;
    o.war += mods.has('officer.levelUpGain')
      ? Math.trunc(mods.modify('officer.levelUpGain',g,gain,{officer:o,previousStats,key:'war'})) : gain;
    mods.emit('officer.levelUp', g, { officer:o, previousStats, maxHp:maxHp(o,id,null) });
    return true;
  }
  return false;
}
// The level-ups since the last call, in the order they came: [{ id, from, to, warFrom, war }]. Clears them.
export function takeLevelUps(g) {
  const q = untold.get(g); if (!q?.size) return [];
  untold.delete(g);
  return [...q].map(([id, b]) => ({ id, from: b.level, to: g.officers[id].level, warFrom: b.war, war: g.officers[id].war }));
}
