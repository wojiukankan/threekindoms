import { warring } from './warring.js';
import { initRules, rule } from '../../../../engine/core/ruleset.js';
import { defaults, setupBalance } from './balance.js';
import { rotation, setupRealm } from './realm.js';
import { openingFor } from '../../../../engine/mod/scenarios.js';
import { D, rng, citiesOf, DEAD, SERVING, UNAPPEARED } from '../../../../engine/core/game/context.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { stampSource } from '../../../../engine/core/save/source.js';
import { SAVE_VERSION } from '../../../../engine/core/save/version.js';

// ---------- New game ----------
export function newGame(...args) { return initRules(openingGame(...args)); }
const openingGame = rule('newGame', function(playerFaction, level, seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0, scenarioKey, configure) {
  const scenario = scenarioKey && mods.definition('scenarios',scenarioKey);
  const opening = openingFor(D,scenario);
  const g = { version: SAVE_VERSION, level, player: playerFaction, year: opening.start?.year ?? defaults.year, month: opening.start?.month ?? defaults.month, seed, turnIdx: -1, monthDone: false, current: null, books: 0, turnBooks: null, over: null };
  stampSource(g);
  if (scenario) g.scenario = scenario.key;
  const r = rng(g);
  const orders=rotation(opening,scenario);
  g.order = r(orders.length); // 新游戏随机0–4 (5.2)
  g.cities = opening.cities.map((c) => ({
    id: c.id, faction: c.faction, gold: c.gold, rice: c.rice, pop: c.pop, land: c.land, industry: c.industry,
    disaster: c.disaster, gov: c.gov, reserve: c.reserve, treasure: c.treasure, officers: [...c.officers], riot: 0,
  }));
  g.officers = opening.officers.filter((o) => !o.clone).map((o) => ({
    id: o.id, hp: o.hp, war: o.war, int: o.int, loyalty: o.loyalty, virtue: o.virtue, exp: o.exp, soldiers: o.soldiers,
    weapon: o.weapon, armor: o.armor, level: o.level, army: o.army, status: o.appear === 'initial' ? SERVING : o.appear === 'absent' ? DEAD : UNAPPEARED, loc: o.city,
  }));
  const n = opening.factions.length; // 7, or with a pack's factions their last number + 1 (NONE's slot stays empty: core/entity/pack.js)
  g.factions = opening.factions.map((f) => ({ id: f.id, ruler: f.ruler, city: f.ruler == null ? null : opening.officers[f.ruler].city, ai: f.id !== playerFaction, alliance: new Array(n).fill(0) }));
  setupBalance(g,scenario,opening);
  setupRealm(g,opening,orders,scenario);
  if (warring(g) && orders[g.order].includes(playerFaction)) {
    g.realm ??= {};
    g.realm.firstOrder=[playerFaction,...orders[g.order].filter(f=>f!==playerFaction)];
  }
  configure?.(g, orders[g.order]);
  g.aiCursor = new Array(g.factions.length).fill(0);
  if (D.pack) g.pack = { id: D.pack.id, version: D.pack.version };
  if (mods.has('faction.created')) for (const house of g.factions) {
    if (house.ruler != null) mods.emit('faction.created',g,{faction:house.id,house,ruler:house.ruler});
  }
  if (mods.has('officer.created')) for (const officer of g.officers)
    mods.emit('officer.created',g,{officer,source:'opening'});
  return g;
});

// The table ends at 30 cities (13 books); a pack's realm past that keeps the last entry.
const directCities=(g,f)=>mods.modify('faction.directCities',g,citiesOf(g,f).length,{faction:f});
const budget = rule('books', (g,f,count=directCities(g,f)) => {
  const table=g.balance?.books?.length ? g.balance.books : D.rules.books;
  return table[Math.max(0,Math.min(Math.floor(count),table.length-1))];
});
export const books = (g, f) => {
  const count=directCities(g,f);
  const base=budget(g,f,count);
  if (!mods.has('faction.bookCount')) return base;
  return Math.max(0,Math.floor(mods.modify('faction.bookCount',g,base,{faction:f,count})));
};
// The allowance handed out at this turn's start. g.books falls as commands are spent; this stays fixed
// so a city changing hands mid-turn does not change the HUD's denominator. Old records first receive
// the best fallback available (their remaining books and the current city allowance) in upgrade().
export const bookAllowance = (g, f) => {
  const left = Number.isInteger(g?.books) && g.books >= 0 ? g.books : 0;
  if (Number.isInteger(g?.turnBooks) && g.turnBooks >= 0) return Math.max(g.turnBooks, left);
  return Math.max(left, books(g, f));
};
