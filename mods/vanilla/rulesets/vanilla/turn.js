import { replenish } from './warring.js';
import { rule } from '../../../../engine/core/ruleset.js';
import { defaults } from './balance.js';
import { ageTreaties } from './relations.js';
import { mods } from '../../../../engine/mod/runtime.js';
import { unified, DEAD, D, officerCity, citiesOf, alive, RONIN } from '../../../../engine/core/game/context.js';
import { books } from './opening.js';
import { income, disaster, riots } from './economy.js';
import { autoJoin, rulerTaken, rulerFirst, followJoin, naturalDeaths, heirCandidates, autoHeir, crown, destroyFaction } from './officers.js';

// ---------- Talent / unification checks (6.9) ----------
export const talentCount = rule('talentCount', function(g) {
  const otherRulers = new Set(g.factions.filter((f) => f.id !== g.current).map((f) => f.ruler));
  return g.officers.filter((o) => o.status !== DEAD && !otherRulers.has(o.id)).length;
});
export const unificationParts = rule('unificationParts', function(g) {
  const ruler = g.factions[g.player].ruler;
  let n = 0, loy = 0, gov = 0;
  for (const c of g.cities) { gov += c.gov; for (const id of c.officers) if (id !== ruler) { n++; loy += g.officers[id].loyalty; } }
  return { officers: n, loyalty: n ? Math.floor(loy / n) : 0, talent: Math.floor((n * 100) / (g.balance?.talentScore??defaults.talentScore)), gov: Math.floor(gov / g.cities.length) };
});
export const unificationScore = rule('unificationScore', function(g) {
  const { loyalty, talent, gov } = unificationParts(g);
  return Math.floor((loyalty + talent + gov) / 3);
});
// Who congratulates the ruler: the realm's sharpest mind, the later city and slot on a tie, as the original's scan at
// bank 26 $C626 (research/endings-two-player-evidence.md §2), which does not leave out the ruler.
export const evaluator = rule('evaluator', function(g) {
  let best = g.factions[g.player].ruler, top = -1;
  for (const c of g.cities) for (const id of c.officers) if (g.officers[id].int >= top) { top = g.officers[id].int; best = id; }
  return best;
});

// ---------- Turn loop (5.8) ----------
// io: { event(e), chooseHeir(f, cands, why), aiTurn(f), playerTurn(f) } — all async. Runs until the game ends.
export const run = rule('run', async function(g, io) {
  while (!g.over) {
    // Unification is judged before the turn can rotate: a war won with the last command book must not
    // roll into next month's deaths and successions first (the original checks at the command entry).
    if (unified(g)) { g.over = { type: 'unify', score: unificationScore(g) }; await io.event({ type: 'unify', score: g.over.score }); return; }
    if (g.current == null || g.books <= 0 || g.endTurn) { g.endTurn = false; await rotate(g, io); continue; }
    await io.playerTurn(g.current);
  }
});

// After any war or event that can kill rulers or empty a faction: succession, then fall.
// adrift: rulers a field battle's settlement sent 下野 alive (warcore resolveWar, res.adrift). Their house, left with no
// city, falls with him still 下野 and to be found by 搜索; any other ruler out of office is lost.
export const checkFactions = rule('checkFactions', async function(g, io, adrift = []) {
  for (const fac of g.factions) {
    if (fac.ruler == null) continue;
    const f = fac.id, ruler = fac.ruler;
    const taken = rulerTaken(g, f);
    const loose = g.officers[ruler].status === RONIN && adrift.includes(ruler) && !citiesOf(g, f).length;
    if (!loose && (taken || g.officers[ruler].status === DEAD || g.officers[ruler].status === RONIN)) {
      if (g.officers[ruler].status === RONIN) {
        mods.emit('officer.beforeDeath',g,{officer:g.officers[ruler],source:'succession'});
        g.officers[ruler].status = DEAD;
      } // a ruler with nowhere to go is lost
      if (!(await succession(g, io, f, ruler, taken))) continue;
    }
    if (!citiesOf(g, f).length) {
      destroyFaction(g, f);
      await io.event({ type: 'fall', faction: f });
      if (f === g.player) { g.over = { type: 'gameover' }; await io.event({ type: 'gameover' }); }
    }
  }
});

const rotate = rule('rotate', async function(g, io) {
  if (g.current != null) {
    await mods.sequence('faction.turnEnd', g, { faction:g.current, io });
    if (g.over || unified(g)) return;
  }
  const regular=g.realm?.turnOrder ?? D.rules.turn_orders[g.order];
  let order=g.realm?.firstOrder ?? regular;
  for (;;) {
    g.turnIdx++;
    if (g.turnIdx >= order.length) { // 7 houses, or with a pack's after them (core/entity/pack.js)
      if (mods.has('city.turnEnd')) for (const city of g.cities)
        mods.emit('city.turnEnd',g,{city,year:g.year,month:g.month+1});
      g.turnIdx = 0; g.monthDone = false; g.month++;
      if (g.month >= 12) { g.month = 0; g.year++; }
      if (g.realm?.firstOrder) { delete g.realm.firstOrder; order=regular; }
      if (g.month===0) {
        const ids=replenish(g);
        if (ids.length) await io.event({type:'localTalent',ids});
      }
      ageTreaties(g);
    }
    const f = order[g.turnIdx];
    if (!alive(g, f)) {
      const followed = followJoin(g, f);
      if (followed) await io.event({ type: 'join', ...followed });
      continue;
    }
    // A record saved while its ruler sat in his captor's city (0.3.4 and before) is put right here.
    if (rulerTaken(g, f) && !(await succession(g, io, f, g.factions[f].ruler, true))) { if (g.over) return; continue; }
    g.current = f;
    if (talentCount(g) < (g.balance?.talentFloor??defaults.talentFloor)) { g.over = { type: 'talent' }; await io.event({ type: 'talent' }); return; }
    g.turnBooks = g.books = books(g, f);
    if (!g.monthDone) {
      g.monthDone = true;
      const date = { year:g.year, month:g.month + 1 };
      if (g.month === 0) await mods.sequence('year.start', g, date);
      await mods.sequence('month.start', g, date);
      if (mods.cityRows.length) for (const city of g.cities) mods.cityTurnStart(g,city,date);
      if (g.month === 3) await io.event({ type: 'income', kind: 'gold', list: income(g, 'gold') });
      else if (g.month === 9) await io.event({ type: 'income', kind: 'rice', list: income(g, 'rice') });
      else { const list = riots(g); if (list.length) await io.event({ type: 'riot', list }); }
      if (g.month === 7 || g.month === 8) await io.event({ type: 'disaster', kind: 'drought', list: disaster(g, 'drought') });
      if (g.month === 4 || g.month === 5) await io.event({ type: 'disaster', kind: 'flood', list: disaster(g, 'flood') });
    }
    await mods.sequence('faction.turnStart', g, { faction:f });
    const joined = autoJoin(g, f);
    if (joined) await io.event({ type: 'join', faction: f, ...joined });
    const oldRuler = g.factions[f].ruler;
    const dead = naturalDeaths(g, f);
    if (dead.length) await io.event({ type: 'death', faction: f, list: dead });
    if (g.officers[oldRuler].status === DEAD && !(await succession(g, io, f, oldRuler))) continue;
    if (g.factions[f].ai) {
      await io.aiTurn(f);
      await mods.sequence('faction.turnEnd', g, { faction:f });
      if (g.over) return;
      g.books = 0; continue;
    }
    return; // player's turn begins
  }
});

// captured: the old ruler is not dead but another house's prisoner (rulerTaken); the notices say so.
export const succession = rule('succession', async function(g, io, f, oldRuler, captured = false) {
  if (captured) { rulerFirst(g, officerCity(g, oldRuler)); mods.emit('faction.rulerCaptured', g, { faction:f, oldRuler }); } // 心向 lapses (preferLost)
  const cands = heirCandidates(g, f);
  if (!cands.length) {
    destroyFaction(g, f);
    await io.event({ type: 'fall', faction: f });
    if (f === g.player) { g.over = { type: 'gameover' }; await io.event({ type: 'gameover' }); }
    return false;
  }
  const heir = g.factions[f].ai ? autoHeir(g, f) : await io.chooseHeir(f, cands, captured ? 'captured' : 'dead');
  const quit = crown(g, f, heir, oldRuler);
  await io.event({ type: 'heir', faction: f, heir, old: oldRuler, quit, ...(captured ? { captured: true } : {}) });
  return true;
});
