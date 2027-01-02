import { warring } from '../warring.js';
import { prepareCampaign } from './campaign.js';
import { bindRule, rule } from '../../../../../engine/core/ruleset.js';
import { canInvade, debutYear } from '../balance.js';
import { aiAttempt, endDiplomacy, relationship, proposeTreaty } from '../relations.js';
import { commandCost, effect, successRate } from '../command-hooks.js';
import { draftRate, cityCap, resourceGain, delivered, civilGain } from '../city-hooks.js';
import { mods } from '../../../../../engine/mod/runtime.js';
// Strategic AI (6.5). Budget = command books × 10 points; the main dispatch draws 0–15 against the
// faction/difficulty/situation weights (`10:A19C` uses D4AD, so sums above 16 never reach the last
// branches), then attack/vacant expansion, inner moves + BD7A reinforcement, diplomacy, or domestic work.
import { studyAllowed, changeLoyalty, changeEquipment, troopCap } from '../commands.js';
import { stat, data, rng, NONE, SERVING, UNAPPEARED, RONIN, roads, citiesOf, troopsOf, isRuler, officerCity, maxHp } from '../../../../../engine/core/game/context.js';
import { recruitLoyalty, searchQueue, preferLost } from '../officers.js';
import { books } from '../opening.js';
import { canMarch, setupWar, occupyEmpty, autoBattle } from '../battle/warcore.js';
import { marchFoodCost } from '../../../../../engine/core/battle/armies.js';
import { phantomWar } from './ahuinan.js';
import { tableDraws } from '../random.js';

// A provider can replace individual decisions without duplicating the turn loop.
const basePolicy = {
  extraPoints:0, giveDrop:0, keepDrop:0, sourceExtra:3, rewardCap:100,
  searchOdds:{ search:10, miss:10, ronin:10, roninMiss:10 },
  weights:(_game, weights) => weights,
  recruitLoyalty:(_game, loyalty) => loyalty,
  rewardThreshold:() => 70,
};
// Resolve the faction's policy before optional providers (including warlike AI).
let aiPolicy;
bindRule('aiPolicy', () => basePolicy, fn=>{ aiPolicy=fn; });
const policy = (game,faction) => mods.rule('ai.policy', game, aiPolicy(game,faction), {faction});

const KEEP = [[30, 60, 90], [20, 50, 80], [10, 40, 70]]; // cumulative cut-offs for keeping 4/3/2 (else 1)
const REAR = [2, 3, 3, 2, 3, 3, 2], FRONT = [4, 5, 4, 3, 4, 5, 4]; // A303 thresholds by faction
// A pack's faction (8 on) takes the AI rows of the original house it names (core/entity/pack.js `like`); the originals their own.
import { aiProfile } from '../realm.js';

// Keep lifecycle hooks outside the replacement: even a fully custom turn emits each once.
export async function aiTurn(g, f, io) {
  if (mods.has('ai.turnStart')) mods.emit('ai.turnStart',g,{faction:f});
  if (!mods.has('ai.turnEnd')) return playTurn(g,f,io);
  await playTurn(g,f,io);
  mods.emit('ai.turnEnd',g,{faction:f});
}

const playTurn = rule('aiTurn', async function playTurn(g,f,io) {
  const r = rng(g);
  const plan = policy(g, f);
  let pts = books(g, f) * 10 + plan.extraPoints;
  const spend = (n) => (pts -= n) > 0;
  // A war on the player hands over the points left at that moment: a war suspended on the field (战场中断, engine/core/save/suspend.js)
  // resumes the rest of this turn through aiDomestic with them, as the turn itself goes on below once the war is settled.
  const base = io;
  io = { ...base, war: (war, announced) => base.war(war, announced ? { faction:f, pts, announced:true } : { faction:f, pts }) };
  // A00F is entered twice per turn and runs the whole prelude each time: phase 0 then reads the weights (A043),
  // phase 1 draws from them (A19C), so the second pass does not change them.
  housekeeping(g, f, r, spend);
  let w = plan.weights(g, weights(g, f));
  if (mods.has('ai.commandScore')) {
    w = w.map((n,i)=>Math.max(0,Math.floor(mods.modify('ai.commandScore',g,n,{faction:f,action:['attack','other','domestic'][i]}))));
  }
  // An empty draw range would never terminate. Keep a custom table immutable.
  let total=w[0]+w[1]+w[2];
  if (!Number.isFinite(total) || total<=0) { w=[0,0,1]; total=1; }
  if (pts > 0) housekeeping(g, f, r, spend);
  if (pts > 0) plan.prelude?.(g, f, spend);
  if (pts <= 0 || g.over) return;
  // A19C dispatches once. Every path enters BEC7, which stays in domestic work; a war gets there through
  // A8D7/CA19 once settled. D4AD masks to 0–15 even when the nominal weight sum exceeds 16.
  // A19C's D4AD and A1C5's D4BB(100) read the AI table (cursor $52) back to back, so they are taken as the ROM
  // takes them (core/random/origrng.js): the vacant gate then passes ~1.3× as often as two independent draws give
  // (weights 15/5/6, gate 20: 24.6% of turns, not 18.8%), and the remake took fewer empty cities than the
  // original (docs/dev/pitfalls/rules.md, 123@devblog).
  const td = tableDraws(r), x = td(Math.min(16, w[0] + w[1] + w[2]), 15);
  const campaign=warring(g);
  const count=campaign ? g.factions.filter(h=>h.ruler!=null).length : 0;
  const boost=count<=2 ? 2 : count<=5 ? 1.5 : count<=10 ? 1.2 : 1;
  if (campaign ? r(100)<Math.min(95,boost*100*w[0]/total) : x < w[0]) {
    const fronts=campaign ? Math.min(4,1+Math.floor(citiesOf(g,f).length/12)) : 1;
    for (let i=0;i<fronts && pts>0 && !g.over;i++) {
      if (i && !spend(10)) break;
      if (await attackBranch(g,f,r,io,spend,td(100))!=='war' || g.factions[f].ruler==null) break;
    }
  } else if (campaign ? r(w[1]+w[2]||1)<w[1] : x < w[0] + w[1]) {
    // B49C/B5FC: 10 of 50 → diplomacy, otherwise B4AC → BD7A; both then enter BEC7.
    const diplomacy = r(50)<10;
    if (mods.has('ai.diplomacyDecision') ? mods.rule('ai.diplomacyDecision',g,diplomacy,{faction:f}) : diplomacy) {
      const y = r(90); await (y < 30 ? incite : y < 60 ? recruit : ally)(g, f, r, io);
    } else if ((!mods.has('ai.defenseDecision') || mods.rule('ai.defenseDecision',g,true,{faction:f})) && redeploy(g, f, spend) && pts > 0) reinforce(g, f, spend);
  }
  if (!campaign || (!g.over && g.factions[f].ruler!=null)) aiDomestic(g, f, pts, r);
});

// BEC7's domestic loop with `pts` points left: the end of every AI turn (aiTurn), and the rest of one whose war on the
// player was suspended and resumed (engine/app.js). Its draws come from g.seed, so a resumed turn draws as the unbroken one.
export const aiDomestic = rule('aiDomestic', function aiDomestic(g, f, pts, r = rng(g)) {
  const spend = (n) => (pts -= n) > 0;
  let wraps = 0;
  while (pts > 0 && !g.over) {
    // BEE6 increments before checking ownership. On the third wrap it exits before writing 0,
    // leaving the persistent cursor at 30; the following turn resumes from that actual value.
    let cur = g.aiCursor[f];
    do {
      cur++;
      if (cur >= g.cities.length) { // 30, or a pack's count
        if (++wraps === 3) { g.aiCursor[f] = cur; return; }
        cur = 0;
      }
    } while (g.cities[cur].faction !== f);
    g.aiCursor[f] = cur;
    // Failed work returns to BEC7 without a debit. Successful actions charge their own five points.
    domestic(g, f, g.cities[cur], r, spend);
  }
});

const weights = rule('aiWeights', function weights(g, f) {
  const D = data();
  // A0D3 situation bucket: over every city and road, count own/neutral neighbours; numerator when the city has <4 officers.
  let den = 0, num = 0;
  for (const c of g.cities) for (const n of roads(c.id)) {
    const nc = g.cities[n];
    if (nc.faction === f || nc.faction === NONE) { den++; if (c.officers.length < 4) { num++; break; } }
  }
  const ratio = den ? Math.floor((100 * num) / den) : 0, bucket = ratio < 31 ? 0 : ratio < 71 ? 1 : 2;
  const personality=aiProfile(g,D,f);
  const e = D.rules.ai_dispatch.find((d) => d.difficulty_index === g.level && d.faction_id === personality && d.ratio_bucket === bucket);
  return e ? e.weights : [6, 4, 6];
});

// Frontier = a road to a city owned by another faction (allies included); neutral cities do not count.
const isFront = (g, f, c) => roads(c.id).some((n) => ![f, NONE].includes(g.cities[n].faction));
const capitalOf = (g, f) => officerCity(g, g.factions[f].ruler);

// D4CB/D583 "connected" test: per-city rows of direct own neighbours (no self), ORed byte by byte in the
// original order; two cities pass only when one row holds both. Not graph reachability (two adjacent own
// cities with no third own city fail it).
// The rows are ceil(n/8) bytes and the scan runs to n−1 / n: for the original 30 cities, 4 bytes and d < 29, v < 30 as the ROM.
function linker(g, f) {
  const n = g.cities.length, w = Math.ceil(n / 8);
  // A zero row can never acquire bits: every merge requires a shared bit.
  // Scan only rows with own neighbours, preserving the original id order.
  const rows = new Uint8Array(n*w), active = [];
  for (const city of g.cities) {
    if (city.faction !== f) continue;
    const offset = city.id*w;
    let used = false;
    for (const x of roads(city.id)) if (g.cities[x].faction === f) {
      rows[offset+(x>>3)] |= 1 << (x&7);
      used = true;
    }
    if (used) active.push(city.id);
  }
  for (const d of active) {
    if (d%2 || d>=n-1) continue;
    for (const v of active) {
      if (v<1 || v<d-1) continue;
      for (let k=0;k<w;k++) {
        const bits = rows[d*w+k], i = v*w+k;
        if (bits & rows[i]) rows[i] |= bits;
      }
    }
  }
  const has = (row,x) => rows[row*w+(x>>3)] & (1<<(x&7));
  return (a,b) => active.some(row=>has(row,a) && has(row,b));
}

const moveTo = (g, f, from, to, id) => {
  from.officers = from.officers.filter((x) => x !== id); to.officers.push(id);
  if (id === g.factions[f].ruler) g.factions[f].city = to.id;
  if (mods.has('officer.moved')) mods.emit('officer.moved',g,{officer:g.officers[id],from:from.id,to:to.id,city:to,source:'ai'});
};

// Keep the best score only for this scan. Legacy callbacks may vary between
// reads, including the original first comparison against self in redeploy.
function bestSlot(ids, score, compareSelf = false) {
  let best = 0;
  if (!mods.stableStats) {
    for (let i=compareSelf ? 0 : 1; i<ids.length; i++)
      if (score(ids[i]) >= score(ids[best])) best=i;
  } else if (ids.length > 1) {
    let top=score(ids[0]);
    for (let i=1; i<ids.length; i++) {
      const n=score(ids[i]);
      if (n >= top) { best=i; top=n; }
    }
  }
  return best;
}

// A00F prelude: ruler retreat (C50E), talent search (C5D2/C6CC), medical (C79A), governor (C9A5), rice sale (CC12).
export const housekeeping = rule('housekeeping', function housekeeping(g, f, r, spend) {
  const D = data(), ruler = g.factions[f].ruler, aff = preferLost(g, f) ? [] : D.rules.search_preference[String(f)] || [], odds = policy(g, f).searchOdds;
  evade(g, f, spend);
  for (const c of citiesOf(g, f)) {
    if (r(100) < odds.search && c.officers.length < 10) {
      // C5D2 (gate 10, miss 10; 好战 per-tier odds.search/miss): each entry in turn whose year has come, up to the first whose has not, on its own affinity draw, so a
      // later one can come first (诸葛亮 194 before 徐庶 192 in 荆州). The head alone (F23, 2026-10-31) left an entry the
      // ruler does not favour holding back those he does, for years (devblog #98/#102, 2026-11-03). The player's 搜索 keeps
      // to the head (`$B964`, core/game/game.js), the original's own asymmetry.
      for (const id of searchQueue(c.id)) {
        const o = g.officers[id];
        if (debutYear(g,id) > g.year) break;
        if (o.status !== UNAPPEARED) continue;
        if (r(100) < successRate(g,aff.includes(id) ? 90 : odds.miss,'hire',c,c.officers[0],id,'ai') && allowRecruit(g,c,o)) { mods.emit('officer.beforeRecruit',g,{officer:o,city:c,source:'ai'}); o.status = SERVING; c.officers.push(id); mods.emit('officer.recruited', g, { officer:o, city:c }); mods.emit('mission.success', g, { executor:c.officers[0], action:'hire', source:'ai' }); break; }
      }
    }
    if (r(100) < odds.ronin && c.officers.length < 10) {
      // C6CC (好战 odds.ronin/roninMiss): every ronin spends its affinity draw (C66F 10/90) before the here-or-adjacent check.
      const near = [c.id, ...roads(c.id)];
      const o = g.officers.find((x) => x.status === RONIN && r(100) < successRate(g,aff.includes(x.id) ? 90 : odds.roninMiss,'hire',c,c.officers[0],x.id,'ai') && near.includes(x.loc));
      if (o && allowRecruit(g,c,o)) { mods.emit('officer.beforeRecruit',g,{officer:o,city:c,source:'ai'}); o.status = SERVING; o.loyalty = policy(g, f).recruitLoyalty(g, recruitLoyalty(stat(g,g.officers[ruler],'virtue'), o.loyalty)); c.officers.push(o.id); mods.emit('officer.recruited', g, { officer:o, city:c }); mods.emit('mission.success', g, { executor:c.officers[0], action:'hire', source:'ai' }); }
    }
  }
  medical(g, f, r, spend);
  // C98F/C9A5 over every own city, the ruler's included (C50E and medical append to the last slot): the first
  // loyalty-100 officer, else the highest loyalty+virtue (later slot on ties), swaps with slot 0.
  for (const c of citiesOf(g, f)) {
    if (!c.officers.length) continue;
    let gov = c.officers.findIndex((id) => g.officers[id].loyalty === 100);
    if (gov < 0) {
      const score = id => g.officers[id].loyalty + stat(g,g.officers[id],'virtue');
      gov = bestSlot(c.officers,score);
    }
    [c.officers[0], c.officers[gov]] = [c.officers[gov], c.officers[0]];
    if (gov > 0 && mods.has('officer.appointed')) mods.emit('officer.appointed',g,{officer:g.officers[c.officers[0]],city:c,previous:c.officers[gov],source:'ai'});
    if (gov > 0) mods.emit('city.governorChanged', g, { city:c, previous:c.officers[gov], id:c.officers[0] });
  }
  for (const c of citiesOf(g, f)) {
    if (c.gold < 50 && D.cities[c.id].facilities.market) {
      const keep = Math.floor((troopsOf(g, c) * 3) / 25);
      if (c.rice < keep) continue;
      const sale = Math.min(c.rice - keep, 300);
      c.rice -= sale; c.gold = Math.min(cityCap(g,c,'gold'), c.gold + resourceGain(g,c,'gold',Math.floor((sale * D.cities[c.id].rice_rate[0]) / 100),'ai','sell_rice'));
      spend(2); // charged even when the sale is 0
    }
  }
});

// C50E: a ruler whose city borders an enemy moves to the most-garrisoned safe own city (later city on ties).
function evade(g, f, spend) {
  const ruler = g.factions[f].ruler, home = capitalOf(g, f);
  if (!home || home.faction !== f || !isFront(g, f, home) || home.officers.length < 2) return; // never strand an empty owned city
  const link = linker(g, f);
  let dest = null;
  for (const c of citiesOf(g, f)) if (c !== home && !isFront(g, f, c) && c.officers.length < 10 && link(home.id, c.id) && (dest == null || c.officers.length >= dest.officers.length)) dest = c;
  if (!dest) return;
  moveTo(g, f, home, dest, ruler);
  spend(2);
}

// C79A/C917/C80A/C885: in every city with 2+ officers take the lowest raw HP (first on ties) and treat when
// a 0–255 byte ≥ floor(HP×256/max). 20 gold first; heal on the spot with a hospital, otherwise walk random
// road slots (two hops) to an own hospital city under 10 officers, move there, heal, 5 points.
// No hospital found: the 20 gold is lost. HP never recovers on its own in the original.
function medical(g, f, r, spend) {
  const D = data();
  const shuffled = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = r(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const ok = (n) => g.cities[n].faction === f && D.cities[n].facilities.hospital && g.cities[n].officers.length < 10;
  for (const c of citiesOf(g, f)) {
    if (c.officers.length < 2) continue;
    let low = c.officers[0];
    for (const id of c.officers) if (g.officers[id].hp < g.officers[low].hp) low = id;
    const o = g.officers[low], before = o.hp, max = maxHp(o,low,g), q = Math.floor((o.hp * 256) / max);
    if (q >= 256 || r(256) < q || c.gold < 20) continue;
    c.gold -= 20;
    const heal = city => {
      o.hp = max;
      mods.emit('officer.healed',g,{officer:o,city,before,gain:max-before,source:'ai'});
    };
    if (D.cities[c.id].facilities.hospital) { heal(c); continue; }
    let dest = null;
    for (const n of shuffled(roads(c.id))) {
      if (ok(n)) { dest = n; break; }
      if (g.cities[n].faction === f) { dest = shuffled(roads(n)).find(ok) ?? null; if (dest != null) break; }
    }
    if (dest == null) continue;
    moveTo(g, f, c, g.cities[dest], low);
    heal(g.cities[dest]);
    if (!spend(5)) return;
  }
}

function outCount(g, n, r, eager = 0) {
  const x = r(100), t = KEEP[g.level];
  const keep = x < t[0] ? 4 : x < t[1] ? 3 : x < t[2] ? 2 : 1;
  return Math.max(1, n - Math.max(1, keep - eager));
}

// A303: bring officers into `dst` until it holds `need`. Pass 1 rear non-capital cities, pass 2 capital or
// frontier cities; each must pass D583 and holds ≥ its faction threshold before giving one. A3D6 mode 0
// takes the highest war, mode 1 the highest loyalty skipping the governor slot; ruler never, last slot on
// ties; 2 points each. Returns true on success, false (moves kept) to fall back to domestic, null when the
// budget ran out.
function gather(g, f, dst, need, mode, spend) {
  const ruler = g.factions[f].ruler, home = capitalOf(g, f), link = linker(g, f);
  for (const pass of [0, 1]) {
    const th = Math.max(2, (pass ? FRONT : REAR)[aiProfile(g,data(),f)] - policy(g, f).giveDrop);
    for (const c of g.cities) {
      if (c === dst || c.faction !== f || (c === home || isFront(g, f, c)) !== (pass === 1) || !link(dst.id, c.id)) continue;
      while (c.officers.length >= th) {
        let pick = null, best = 0;
        c.officers.forEach((id, i) => {
          if (id === ruler || (mode && i === 0)) return;
          const s = mode ? g.officers[id].loyalty : stat(g,g.officers[id],'war');
          if (s >= best) { best = s; pick = id; }
        });
        if (pick == null) break;
        moveTo(g, f, c, dst, pick);
        if (!spend(2)) return null;
        if (dst.officers.length >= need) return true;
      }
    }
  }
  return false;
}

// A55C/A60C: 100 at a time from the richest other own city above 100 (first on ties, no road check), 2 points.
function requisition(g, f, dst, k, spend) {
  let donor = null;
  for (const c of citiesOf(g, f)) if (c !== dst && c[k] > 100 && (donor == null || c[k] > donor[k])) donor = c;
  if (!donor) return false;
  const amt = Math.min(100, donor[k] - 100);
  donor[k] -= amt; dst[k] = Math.min(cityCap(g,dst,k), dst[k] + delivered(g,donor,dst,k,amt,'ai'));
  return spend(2) ? true : null;
}
const cover = (g, f, c, k, need, spend) => { while (c[k] < need) { const t = requisition(g, f, c, k, spend); if (t !== true) return t; } return true; };

// A481 (and BD7A): fill one officer to 1000. Reserve strictly above the need transfers directly; otherwise buy
// floor((need-reserve)/100)+1 hundreds at 20 gold each (an exact match still buys one extra hundred).
function fillPlan(g,c,o) {
  const need = troopCap(g,o.id) - o.soldiers;
  if (c.reserve > need) return { cost:0, reserve:c.reserve-need };
  const {gain,cost} = draftRate(g,c,'ai');
  if (!gain) return null;
  const batches = Math.floor((need-c.reserve)/gain)+1;
  return {cost:batches*cost,reserve:c.reserve+batches*gain-need};
}
function fill(g,c,o,plan,paid) {
  if (paid) c.gold -= plan.cost;
  c.reserve = Math.min(cityCap(g,c,'reserve',9999),plan.reserve);
  const before=o.soldiers;
  o.soldiers = troopCap(g,o.id);
  if (before!==o.soldiers) mods.emit('officer.troopsChanged',g,{officer:o,city:c,before,delta:o.soldiers-before,source:'ai'});
}

// A79C: the first n officers by floor(war/2)+loyalty, loyalty 100 excluded, last slot on ties.
function allowRecruit(g,city,officer) {
  return !mods.has('ai.recruitDecision') || mods.rule('ai.recruitDecision',g,true,{city,officer});
}

function marchers(g, src, n) {
  return src.officers.filter((id) => g.officers[id].loyalty !== 100)
    .map((id,i)=>{
      const officer=g.officers[id], base=Math.floor(stat(g,officer,'war')/2)+officer.loyalty;
      return {id,i,k:mods.has('ai.officerScore') ? mods.modify('ai.officerScore',g,base,{city:src,officer,action:'march'}) : base};
    }).sort((a, b) => b.k - a.k || b.i - a.i)
    .slice(0, n).map((p) => p.id);
}

async function attackBranch(g, f, r, io, spend, gate) {
  if (mods.has('ai.attackDecision') && !mods.rule('ai.attackDecision',g,true,{faction:f})) return false;
  return attack(g, f, r, io, spend, gate);
}

const attack = rule('aiAttack', async function attack(g, f, r, io, spend, gate) {
  if (warring(g)) {
    const march=prepareCampaign(g,f,r,spend,policy(g,f).pickTarget?.(g,f),moveTo,cover);
    if (!march || !canMarch(g,march,'ai')) return false;
    const interactive=!g.factions[g.cities[march.to].faction].ai;
    const result=await dispatch(g,f,io,march);
    // Resuming a suspended player battle continues directly with domestic orders.
    return interactive ? 'playerWar' : result;
  }
  if (gate < (g.level === 2 ? 30 : 20)) return vacant(g, f, r, spend); // A1C5, drawn with the dispatch above
  const open = canInvade(g);
  if (!open) return false;
  const plan = policy(g, f);
  let target = null, source = null;
  if (mods.has('ai.targetScore')) {
    const preferred = plan.pickTarget?.(g,f);
    let best = -Infinity;
    for (const city of citiesOf(g,f)) for (const n of roads(city.id)) {
      const t=g.cities[n];
      if (t.faction===NONE || t.faction===f || relationship(g,f,t.faction)>0) continue;
      const isPreferred = preferred?.target===n && preferred.source===city.id;
      const baseScore = isPreferred ? 100 : -t.officers.length;
      const score = mods.modify('ai.targetScore',g,baseScore,{faction:f,city,target:n,baseScore,preferred:isPreferred});
      if (score>best || (score===best && (n!==target || city.officers.length>=g.cities[source].officers.length))) {
        best=score; target=n; source=city.id;
      }
    }
  } else if (plan.pickTarget) { const p = plan.pickTarget(g, f); if (p) ({ target, source } = p); }
  else for (const c of citiesOf(g, f)) for (const n of roads(c.id)) {
    const t = g.cities[n];
    if (t.faction === NONE || t.faction === f || relationship(g,f,t.faction) > 0) continue;
    if (target == null || t.officers.length < g.cities[target].officers.length || (t.officers.length === g.cities[target].officers.length && n !== target)) { target = n; source = c.id; }
    else if (n === target && c.officers.length >= g.cities[source].officers.length) source = c.id;
  }
  if (target == null) {
    // A208 never checks for FF; the remake gives up here unless the record keeps the 阿会喃 bug (core/turn/ahuinan.js).
    if (!g.bugs?.ahuinan || data().pack) return false; // a pack's map has no 王莆 byte past city 29 (core/turn/ahuinan.js)
    const res = phantomWar(g, f, r, { cover, outCount, spend });
    if (!res) return res === null; // as the other cover() exits: out of budget → true, no supplies → domestic
    await io.event({ type: 'phantom', ...res });
    return 'war';
  }
  const src = g.cities[source];
  // A208: the source must hold min(10, defenders+3) officers, else A303 gathers them (failure → domestic).
  const need = Math.min(10, g.cities[target].officers.length + plan.sourceExtra);
  if (src.officers.length < need) { const ok = gather(g, f, src, need, 0, spend); if (ok !== true) return ok === null; }
  // Optional pre-march strength check: A6C9's count and A79C's order are taken here, before
  // A481, and reused below (A481 draws nothing and moves no one, so the draws keep their order). A march that would
  // take nobody or empty the source exits as below, before any fill. Short → domestic work, as A303's failure (no
  // conscription retry: it changes neither side of the check). Off and 初级: n and ids are taken after A481, as the ROM.
  const early = !!plan.strengthCheck;
  let n, ids;
  if (early) {
    n = outCount(g, src.officers.length, r, plan.keepDrop); ids = marchers(g, src, n);
    if (!ids.length || ids.length >= src.officers.length) return false;
    if (!plan.strengthCheck(g, g.cities[target], ids.length, ids)) return false;
  }
  // A45C/A481: every officer in the source to capacity, 2 points each. Short of gold, A55C requisitions it; when
  // no city can pay, the whole attack is dropped for domestic work (no one marches under strength).
  for (const id of [...src.officers]) {
    const o = g.officers[id];
    if (o.soldiers >= troopCap(g,id)) continue;
    const draft = fillPlan(g,src,o);
    if (!draft) return false;
    const t = cover(g, f, src, 'gold', draft.cost, spend);
    if (t !== true) return t === null;
    fill(g,src,o,draft,true);
    if (!spend(2)) return true;
  }
  // A6C9 budgets for n full officers before A79C excludes loyal officers.
  // Only select earlier when a supply rule needs the actual filled roster.
  const quote = mods.has('officer.troopCap') || mods.has('troops') || mods.has('war.foodCost');
  if (!early) {
    n = outCount(g, src.officers.length, r, plan.keepDrop);
    if (quote) ids = marchers(g, src, n);
  }
  const rice = quote ? marchFoodCost(g,{ from:source, to:target, ids }) : n * 120;
  const gold = Math.max(0, n * 100 + (r(256) >= 128 ? 1 : -1) * r(100));
  for (const [k, amt] of [['gold', gold], ['rice', rice]]) { const t = cover(g, f, src, k, amt, spend); if (t !== true) return t === null; }
  if (!early) { ids ??= marchers(g, src, n); if (!ids.length || ids.length >= src.officers.length) return false; }
  if (!canMarch(g,{from:source,to:target,ids,commander:ids[0],gold,rice},'ai')) return false;
  return dispatch(g,f,io,{from:source,to:target,ids,gold,rice});
});

async function dispatch(g,f,io,{from:source,to:target,ids,gold,rice}) {
  // Ask while the governor and garrison still belong to the city. setupWar moves them into the battle.
  const city = g.cities[target], control = {};
  if (!g.factions[city.faction].ai && mods.has('war.defenseControl')) {
    await mods.sequence('war.defenseControl',g,{city,from:source,attacker:f,ids,commander:ids[0],control});
  }
  const war = setupWar(g, { from: source, to: target, ids, commander: ids[0], gold, rice });
  if (!g.factions[war.defender].ai && !control.automatic) { await io.war(war, control.announced); return 'war'; }
  const res = autoBattle(g, war);
  await io.event({ type: 'autobattle', war, res });
  await io.afterWar(war,res);
  return 'war'; // one expedition per turn
}

function vacant(g, f, r, spend) {
  // B10E: average officers over own frontier cities (else all); <2 → abandon a city, 2–3 → domestic,
  // 4+ → expand with that average as the source's required count.
  const mine = citiesOf(g, f), front = mine.filter((c) => isFront(g, f, c));
  const base = front.length ? front : mine, avg = Math.floor(base.reduce((a, c) => a + c.officers.length, 0) / Math.max(1, base.length));
  if (avg < 2) return abandon(g, f, spend);
  if (avg < 4) return false;
  // B180: last different empty neutral target wins; same target keeps the source with more officers (later on ties).
  let target = null, source = null;
  for (const c of citiesOf(g, f)) for (const n of roads(c.id)) {
    if (g.cities[n].faction !== NONE || g.cities[n].officers.length) continue;
    if (n !== target) { target = n; source = c.id; } else if (c.officers.length >= g.cities[source].officers.length) source = c.id;
  }
  if (target == null) return false;
  const src = g.cities[source], need = Math.min(avg, 10);
  if (src.officers.length < need) { const ok = gather(g, f, src, need, 1, spend); if (ok !== true) return ok === null; }
  // B1FD: supplies for `need` officers; both needs subtract the target's gold (original quirk); short → A55C/A60C or domestic.
  const tg = g.cities[target].gold;
  const gold = Math.max(0, need * 100 + (r(256) >= 128 ? 1 : -1) * r(100) - tg), rice = Math.max(0, need * 120 - tg);
  for (const [k, amt] of [['gold', gold], ['rice', rice]]) { const t = cover(g, f, src, k, amt, spend); if (t !== true) return t === null; }
  // B287: need-2 officers, highest loyalty after the governor slot, later slot on ties.
  const ids = [], left = src.officers.slice(1);
  for (let k = 0; k < need - 2 && left.length; k++) {
    let best = 0; left.forEach((id, i) => { if (g.officers[id].loyalty >= g.officers[left[best]].loyalty) best = i; });
    ids.push(left.splice(best, 1)[0]);
  }
  if (!ids.length) return false;
  const args = {from:source,to:target,ids,gold,rice};
  if (!canMarch(g,{...args,commander:ids[0]},'ai')) return false;
  occupyEmpty(g,args);
  return true;
}

// B357: of own cities with exactly one own neighbour, the lowest land+industry (first on ties) hands every
// officer, gold and rice to that neighbour and becomes neutral; 4+2×officers points. The original writes past
// a full destination roster; here the move is skipped instead.
function abandon(g, f, spend) {
  let from = null, to = null;
  for (const c of citiesOf(g, f)) {
    const own = roads(c.id).filter((n) => g.cities[n].faction === f);
    if (own.length === 1 && (from == null || c.land + c.industry < from.land + from.industry)) { from = c; to = g.cities[own[0]]; }
  }
  if (!from || from.officers.length + to.officers.length > 10) return false;
  const ids = [...from.officers];
  for (const id of ids) moveTo(g, f, from, to, id);
  to.gold = Math.min(9999, to.gold + from.gold); to.rice = Math.min(9999, to.rice + from.rice);
  from.gold = 0; from.rice = 0; from.faction = NONE;
  spend(4 + 2 * ids.length);
  return true;
}

// B4AC: pass 1 rear non-capital cities with 3+, pass 2 frontier non-capital cities with ≥ avg+2 officers send
// their highest-war officer (later slot on ties) to the capital or an own frontier city that passes D583 and
// has room, fewest officers first; 2 points each. False when the budget ran out (BD7A is not reached).
function redeploy(g, f, spend) {
  const mine = citiesOf(g, f);
  if (!mine.length) return false;
  const home = capitalOf(g, f), link = linker(g, f);
  const avg = Math.floor(mine.reduce((a, c) => a + c.officers.length, 0) / mine.length);
  for (const pass of [0, 1]) {
    const th = pass ? avg + 2 : 3;
    for (const src of g.cities) {
      if (src === home || src.faction !== f || isFront(g, f, src) !== (pass === 1)) continue;
      while (src.officers.length >= th) {
        let dst = null;
        for (const c of g.cities) if (c !== src && (c === home || (c.faction === f && isFront(g, f, c))) && c.officers.length < 10 && link(src.id, c.id) && (dst == null || c.officers.length < dst.officers.length)) dst = c;
        if (!dst) break;
        const pick = src.officers[bestSlot(src.officers,id => stat(g,g.officers[id],'war'),true)];
        moveTo(g, f, src, dst, pick);
        if (!spend(2)) return false;
      }
    }
  }
  return true;
}

// BD7A: one officer below 1000 across all own cities (governor slot scores 100, others war; later wins ties)
// is filled to 1000. The funds gate reads city bytes 1–2, i.e. 256×(gold low byte) ≥ 300 since byte 1 is
// always 0; a failed gold deduction is ignored, so the reserve still grows and the officer is still filled.
function reinforce(g, f, spend) {
  let best = null, top = 0;
  for (const c of citiesOf(g, f)) {
    if ((c.gold & 255) * 256 < 300) continue;
    c.officers.forEach((id, i) => {
      if (g.officers[id].soldiers >= troopCap(g,id)) return;
      const s = i === 0 ? 100 : stat(g,g.officers[id],'war');
      if (s >= top) { top = s; best = { c, o: g.officers[id] }; }
    });
  }
  if (!best) return;
  const draft = fillPlan(g,best.c,best.o);
  if (!draft) return false;
  fill(g,best.c,best.o,draft,best.c.gold >= draft.cost);
  spend(2);
}

// The BEC7 jobs, each (g, c, r) → true when done, false (gold or rice short, nobody to train) before any debit except
// charity's gold. Bodies are the original sub-branches verbatim: same draws in the same order, same caps (gov 100 for
// development, 99 for charity). Exported for tests; custom domestic policies call the same bodies.
const devGain = (g, c, cost) => Math.floor((cost * (policy(g, c.faction).development ?? data().rules.ai_domestic.development_multiplier_tenths[g.level])) / 10);
// x < 40: land or industry, the field chosen by month (3–7 land) in the original draw; gov +2 on a gain of 31 or more.
function developed(g, city, action, cost, before, rice = 0) {
  mods.emit('city.developed', g, { city, action, cost, rice, gain:city[action] - before, executor:city.officers[0], source:'ai' });
}
function develop(field) {
  return (g, c, r) => {
    const cost = 10 + r(14);
    if (c.gold < cost) return false;
    const gain = civilGain(g,c,field,devGain(g,c,cost),'ai',c.officers[0]);
    c.gold -= cost;
    c.gov = Math.min(cityCap(g,c,'gov'), c.gov + (gain >= 31 ? 2 : 1));
    const before = c[field];
    c[field] = Math.min(cityCap(g,c,field), c[field] + gain);
    developed(g, c, field, cost, before);
    return true;
  };
}
// Lowest loyalty first; officers tied for lowest keep their city order.
function rewardTarget(g, c) {
  const threshold = policy(g, c.faction).rewardThreshold(g, c);
  return [...c.officers].sort((a, b) => g.officers[a].loyalty - g.officers[b].loyalty).find((id) => g.officers[id].loyalty < threshold);
}
export const DO = {
  land: develop('land'),
  industry: develop('industry'),
  // 40 ≤ x < 70: population, half the gain, gov +1.
  pop(g, c, r) {
    const before = c.pop;
    const cost = 10 + r(14);
    if (c.gold < cost) return false;
    const gain = devGain(g, c, cost);
    c.gold -= cost;
    c.gov = Math.min(cityCap(g,c,'gov'), c.gov + 1);
    c.pop = Math.min(cityCap(g,c,'pop'), c.pop + civilGain(g,c,'pop',Math.floor(gain/2),'ai',c.officers[0]));
    developed(g, c, 'pop', cost, before);
    return true;
  },
  // 70 ≤ x < 90: flood control.
  flood(g, c, r) {
    const before = c.disaster;
    const cost = 10 + r(10);
    if (c.gold < cost) return false;
    const gain = Math.floor((cost * data().rules.ai_domestic.disaster_multiplier_tenths[g.level]) / 10);
    c.gold -= cost;
    c.disaster = Math.min(cityCap(g,c,'disaster'), c.disaster + civilGain(g,c,'disaster',gain,'ai',c.officers[0]));
    developed(g, c, 'disaster', cost, before);
    return true;
  },
  // x ≥ 90: charity.
  charity(g, c, r) {
    const before = c.gov;
    const gc = 30 + r(30); if (c.gold < gc) return false; c.gold -= gc;
    const rc = 30 + r(30); if (c.rice < rc) return false; c.rice -= rc; // gold already spent is not refunded
    const gain = Math.floor((gc + rc) / [25, 20, 15][g.level]);
    c.gov = Math.min(cityCap(g,c,'gov',99), c.gov + civilGain(g,c,'gov',gain,'ai',c.officers[0]));
    developed(g, c, 'gov', gc, before, rc);
    return true;
  },
  // Past the threshold, r(100) < 30: reward (the original falls back to equip with no one below 70; domestic does that).
  reward(g, c, r) {
    const id = rewardTarget(g, c);
    if (id == null) return false;
    const cost = 20 + r(10); if (c.gold < cost) return false;
    c.gold -= cost;
    const cap = policy(g, c.faction).rewardCap;
    changeLoyalty(g, id, data().rules.ai_domestic.study_reward_base_gain[g.level] + r(5), cap);
    return true;
  },
  // Otherwise study. When study is unavailable (studyAllowed): the draw finds no one to study, the same as no officer at 50–79.
  study(g, c, r) {
    const id = !studyAllowed(g) ? null : [...c.officers].sort((a, b) => g.officers[a].int - g.officers[b].int).find((x) => g.officers[x].int >= 50 && g.officers[x].int < 80);
    if (id == null) return false;
    const cost = 20 + r(10); if (c.gold < cost) return false;
    const gain = effect(g,data().rules.ai_domestic.study_reward_base_gain[g.level] + r(5),'school',c,id,'ai');
    c.gold -= cost; g.officers[id].int += gain;
    mods.emit('officer.studySuccess', g, { officer:g.officers[id], city:c, source:'ai', result:{ ok:true, gain, cost } });
    return true;
  },
};

// One BEC7 action in the selected city: faction threshold out of 80, then the sub-draw. A custom policy can replace both draws
// with its own choice; the chosen job, its cost draws and the five-point charge are unchanged.
let domestic;
bindRule('aiDomesticAction', function domestic(g, f, c, r, spend) {
  const pick = policy(g, f).domestic;
  if (pick) {
    const k = pick(g, f, c, equipPick(g, c)?.price ?? null);
    if (k == null) return false;
    if (k === 'equip') return equip(g, c, r, spend);
    return DO[k](g, c, r) ? (spend(5) || true) : false;
  }
  const D = data();
  if (r(80) < D.rules.ai_domestic.faction_development_threshold_out_of_80[aiProfile(g,D,f)]) {
    const x = r(100);
    const job = x < 40 ? (g.month >= 3 && g.month <= 7 ? 'land' : 'industry') : x < 70 ? 'pop' : x < 90 ? 'flood' : 'charity';
    return DO[job](g, c, r) ? (spend(5) || true) : false;
  }
  if (r(100) < 30) {
    if (rewardTarget(g, c) == null) return equip(g, c, r, spend);
    return DO.reward(g, c, r) ? (spend(5) || true) : false;
  }
  return DO.study(g, c, r) ? (spend(5) || true) : false;
},fn=>{ domestic=fn; });

// C337's choice: highest-war officer (the later one on a tie) with an upgrade in the AI stock, and its item and price;
// armour always charged 240. null with no weapons shop, no candidate, or gold short of that price. Draws nothing.
export const equipPick = rule('equipPick', function equipPick(g, c) {
  const D = data();
  if (!D.cities[c.id].facilities.weapons) return null;
  const stock = D.cities[c.id].ai_shop; // its own table (0x164FE), not the player's shop with 关王刀 and 蛇矛
  let best = null, item = null, top;
  const stable = mods.stableStats;
  for (const id of c.officers) {
    const o = g.officers[id], grp = Math.floor(o.weapon / 8);
    let it = stock.find((e) => e < 24 && Math.floor(e / 8) === grp && e > o.weapon);
    if (it == null) it = stock.find((e) => e >= 24 && e - 24 > o.armor);
    if (it == null) continue;
    if (best != null) {
      const score = stat(g,o,'war');
      if (!stable || top == null) top = stat(g,g.officers[best],'war');
      if (!(score >= top)) continue;
      if (stable) top = score;
    }
    best = id; item = it;
  }
  if (best == null) return null;
  const price = item < 24 ? D.equipment[item].price : 240;
  return c.gold < price ? null : { id: best, item, price };
});

// C337 equipment: repeats equipPick (the same officer may upgrade again) until no candidate, short of gold, or out of budget.
export const equip = rule('equip', function equip(g, c, r, spend) {
  for (let bought = false; ;) {
    const p = equipPick(g, c);
    if (p == null) return bought;
    c.gold -= p.price;
    changeEquipment(g,p.id,p.item,'ai');
    mods.emit('officer.equipped',g,{officer:g.officers[p.id],item:p.item,source:'ai'});
    bought = true;
    if (!spend(5)) return true;
  }
});

// ---------- AI diplomacy (6.5 第七批: 10:BBB2 / B98B / B619) ----------
const maxBy = (arr, f) => arr.reduce((best, x) => (best == null || f(x) >= f(best) ? x : best), null);
// Who brings the news to the faction an AI 离间 or 引拔 struck (the E6 window's portrait, $3D): that faction's sharpest mind,
// its ruler left out, the later city and slot on a tie, as 10:$BD40 scans every city of the struck faction (10:BB12 after the
// lured man has left, 10:BD07 for 离间) from $3E=0 with >=. null when the ruler stands alone ($3D stays FF): no portrait.
export const informant = rule('informant', function informant(g, f) {
  const ruler = g.factions[f]?.ruler; let best = null, top = 0;
  for (const c of g.cities) if (c.faction === f) for (const id of c.officers) if (id !== ruler) {
    const score = stat(g,g.officers[id],'int');
    if (score >= top) { top = mods.stableStats ? score : stat(g,g.officers[id],'int'); best = id; }
  }
  return best;
});
async function incite(g, f, r, io) {
  const officers = citiesOf(g, f).flatMap(c => c.officers);
  const actor = officers[bestSlot(officers,id => stat(g,g.officers[id],'int'))] ?? null;
  const city = maxBy(g.cities.filter((c) => c.faction !== f && c.faction !== NONE && !g.factions[c.faction].ai && c.officers.length >= 6), (c) => c.officers.length);
  if (actor == null || !city) return;
  const cands = city.officers.filter((id) => g.officers[id].loyalty >= 50 && g.officers[id].loyalty <= 89 && !isRuler(g, id));
  if (!cands.length) return;
  const id = cands.length === 1 ? cands[0] : cands[r(Math.min(16, cands.length))];
  const th = Math.max(0, stat(g,g.officers[actor],'int') - stat(g,g.officers[id],'int')) + [16, 32, 48][g.level];
  const detail = {action:'sow',faction:f,executor:actor,target:id,city:officerCity(g,actor)};
  if (!aiAttempt(g,detail)) return;
  if (r(100) >= successRate(g,th,'sow',detail.city,actor,id,'ai'))
    return endDiplomacy(g,detail,{ok:true,failed:true},false);
  const loss = Math.floor(stat(g,g.officers[actor],'int') / 20) + r(7) + 1;
  const before = g.officers[id].loyalty;
  changeLoyalty(g, id, -loss);
  if (g.officers[id].loyalty < before) mods.emit('mission.success', g, { executor:actor, action:'sow', source:'ai' });
  endDiplomacy(g,detail,{ok:true,gain:before-g.officers[id].loyalty},before>g.officers[id].loyalty);
  await io.event({ type: 'aiIncite', faction: f, actor, id, loss, reporter: informant(g, city.faction) });
}
async function recruit(g, f, r, io) {
  const dest = citiesOf(g, f).filter((c) => c.officers.length < 10).sort((a, b) => a.officers.length - b.officers.length)[0];
  if (!dest) return;
  let target = null;
  for (const c of g.cities) if (c.faction !== f && c.faction !== NONE) for (const id of c.officers) if (!isRuler(g, id) && (target == null || g.officers[id].loyalty < g.officers[target].loyalty)) target = id;
  if (target == null || g.officers[target].loyalty >= 70) return;
  const t = g.officers[target], lb = t.loyalty <= 30 ? 0 : t.loyalty <= 50 ? 1 : 2;
  const own = Math.max(...citiesOf(g, f).flatMap((c) => c.officers).map((id) => g.officers[id].level - 1)), diff = own - (t.level - 1);
  const th = ([[40, 15, 0], [50, 20, 0], [60, 30, 10]][g.level][lb] + Math.floor(stat(g,t,'virtue') / 20) + (diff >= 0 ? diff : 2 * diff)) & 255;
  const detail = {action:'lure',faction:f,executor:dest.officers[0],target,city:dest};
  if (!aiAttempt(g,detail)) return;
  if (r(100) >= successRate(g,th,'lure',dest,detail.executor,target,'ai'))
    return endDiplomacy(g,detail,{ok:true,failed:true},false);
  const from = officerCity(g, target), lostF = from.faction;
  mods.emit('officer.beforeRecruit',g,{officer:t,city:dest,from,source:'ai'});
  from.officers = from.officers.filter((x) => x !== target); if (!from.officers.length) from.faction = NONE;
  dest.officers.push(target); t.loyalty = policy(g, f).recruitLoyalty(g, recruitLoyalty(stat(g,g.officers[g.factions[f].ruler],'virtue'), t.loyalty));
  mods.emit('officer.defected',g,{officer:t,previous:lostF,city:dest,source:'ai'});
  mods.emit('officer.recruited', g, { officer:t, city:dest });
  mods.emit('mission.success', g, { executor:dest.officers[0], action:'lure', source:'ai' });
  endDiplomacy(g,detail,{ok:true,joined:target},true);
  await io.event({ type: 'aiLure', faction: f, id: target, from: lostF, city: dest.id, reporter: informant(g, lostF) });
}
async function ally(g, f, r, io) {
  const fac = g.factions[f], live = g.factions.filter((x) => x.ruler != null).length;
  if (live < 3 || fac.alliance.some((t) => t > 0)) return;
  const mine = citiesOf(g, f), adj = new Set();
  if (!mine.some((c) => c.officers.some((id) => id !== fac.ruler))) return; // B619 needs a non-ruler envoy
  for (const c of mine) for (const n of roads(c.id)) { const o = g.cities[n].faction; if (o !== f && o !== NONE) adj.add(o); }
  if (adj.size < 2) return;
  const target = maxBy([...adj], (o) => citiesOf(g, o).length);
  const tc = citiesOf(g, target).length;
  if (tc <= mine.length + 2) return;
  const gold = r(100) < 50, amount = (3 * tc + 7) * (gold ? 4 : 6), kind = gold ? 'gold' : 'rice';
  const home = officerCity(g, fac.ruler);
  if (!home) return;
  // Vanilla tests the whole amount but offers and pays only the low byte.
  // If a modifier changes the quote, use its actual cost for all three.
  const quote = amount & 255;
  const paid = commandCost(g,quote,'alliance',home,fac.ruler,'ai',kind);
  if (home[kind] < (paid === quote ? amount : paid)) return;
  const detail = {action:'alliance',faction:f,executor:fac.ruler,target,city:home,kind,cost:paid};
  if (!aiAttempt(g,detail)) return;
  const proposal = proposeTreaty(g,f,target,10,'ai',fac.ruler);
  const accepted = g.factions[target].ai ? true : await io.allianceOffer(f, kind, paid, proposal.duration);
  if (!accepted) return endDiplomacy(g,detail,{ok:true,failed:true},false);
  home[kind] -= paid; const dst = officerCity(g, g.factions[target].ruler); if (dst) dst[kind] = Math.min(9999, dst[kind] + paid);
  proposal.sign();
  endDiplomacy(g,detail,{ok:true},true);
  mods.emit('mission.success', g, { executor:fac.ruler, action:'ally', source:'ai' });
  await io.event({ type: 'aiAlliance', faction: f, target });
}
