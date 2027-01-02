import { ruleClass } from '../../../../../engine/core/ruleset.js';
import { warFoodCost } from '../../../../../engine/core/battle/armies.js';
import { battleSite, exits } from '../../../../../engine/core/entity/battles.js';
import { mods } from '../../../../../engine/mod/runtime.js';
// War map rules (6.2, 6.7, 6.8, 6.10) without rendering. One Field per war; the renderer drives it.
// Ported: deployment blocks and AI role sub-lists, movement costs (600-troop split), shared daily
// mobility, rice per day, 30-day limit, castle capture, commander loss, retreat thresholds, field
// hospital/rice shop, AI roles 0–4 with their decision order. Strategies (计略) are not ported yet.
import { aiProfile } from '../realm.js';
import { legacyCaster } from '../data/officer-skills.js';
import { entityId, stat, data, rng, NONE, DEAD, maxHp, name, equipName } from '../../../../../engine/core/game/context.js';
import { addExp, takeLevelUps, spared, SPARED_HP, recruitLoyalty } from '../officers.js';
import { equipBlock, wearEquip } from '../commands.js';
import { nameOf, t, t as tr, table } from '../../../../../engine/i18n/i18n.js'; // tr: where a target unit is called t
import { Tactical } from './tactical.js';
import { addWarEffect, removeWarEffect, getWarEffect, tickWarEffects, warEffectBadges } from './war-effects.js';
import { roll100, realChance } from '../random.js';

const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]]; // 上下左右
export const W = 32, H = 19, FOREST = 0, SAND = 1, PLAIN = 2, RIVER = 3, MOUNT = 4, CASTLE = 5;
export const ATTACK_COST = 2, MAX_DAY = 30;
// The terrains by the manual's names (M p34), in the order of the constants above.
// The terrain kinds by index (locales terrain.*): what ground() names a cell.
export const TERRAIN_KEYS = ['forest', 'sand_ground', 'plain_ground', 'river', 'mountain', 'castle'];
export const terrainName = (t) => nameOf('terrain', TERRAIN_KEYS[t]);

import { STRATS, STRAT_INFO, STRAT_KEYS } from '../data/strategies.js';
export { STRATS, STRAT_INFO, STRAT_KEYS };

export function strategy(id) {
  if (typeof id==='number') return STRATS[id];
  const spec=mods.definition('strategies',id);
  if (typeof spec?.cast!=='function') return;
  const cost=Number.isFinite(spec.cost) ? Math.max(1,Math.floor(spec.cost)) : 6;
  return {id,name:spec.name??id,cost,ai:Number.isFinite(spec.aiCost)?Math.max(1,Math.floor(spec.aiCost)):cost};
}
export function strategyVisual(id) {
  if (typeof id==='number') return id;
  return Math.max(0,STRAT_KEYS.indexOf(mods.definition('strategies',id)?.visual));
}
export function strategyInfo(id) {
  const spec=mods.definition('strategies',id);
  return STRAT_INFO[id]??{does:spec?.does??'',where:spec?.where??''};
}
function invoke(spec,method,field,unit,target,extra,fallback) {
  if (typeof spec[method]!=='function') return spec[method]??fallback;
  try {
    return spec[method](mods.payload(mods.plugins.get(spec.owner),field.g,{
      field,war:field.war,unit,officer:field.O(unit.id),target,id:spec.key,...extra,
    }));
  } catch(error) { mods.report(spec.owner,error); return fallback; }
}
// The condition on the target alone, for the two whose `where` starts with one on the caster (whyNot names only the target's).
const TARGET_WHERE = { 9: 'field.target_rockfall', 13: 'field.target_repeater' };
const STRATEGY_RANGE = 5;
const RANDOM_STRATEGIES = [2, 1, 3];
const DIRECT_DAMAGE = new Set([0,1,3,4,6,7,9,12,13,14]);
const CHAIN_DIRS = [[1,0],[-1,0],[0,1],[0,-1]];
const CHAIN_DIAGONALS = [...CHAIN_DIRS,[1,1],[-1,1],[1,-1],[-1,-1]];

// The original orders differ. Each loss pays experience and can level the
// caster before rolling for the next target, so visit first and roll in place.
function visitTargets(field,id,t,visit) {
  if (id === 12 || id === 14) {
    for (const v of field.component(t)) if (id === 14 || field.terr(v.x,v.y) === RIVER) visit(v);
    return;
  }
  visit(t);
  if (id === 7) for (const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
    const v = field.unitAt(t.x+dx,t.y+dy);
    if (v && v.side === t.side) visit(v);
  }
}
import { stratCount, specialCount, normalCount, grantedStrategies } from '../skills.js';
import { aiSpecialInt } from '../data/strategist-levels.js';
export { stratCount };
const ARMY_IDX = { plain: 0, mountain: 1, water: 2 };

// Role counts a/b/c/d for team sizes 2..10 (6.8 §2), by side and faction group.
const ROLE_TABLE = {
  def: [['1000 1100 2100 2110 3110 3210 3211 3221 3222', [0, 3, 6]], ['0010 0110 0120 1120 1121 2121 2131 2132 2133', [1, 5]], ['0100 0110 1110 1210 1220 2220 2221 2222 3231', [2, 4]]],
  att: [['1000 2000 2100 2101 3101 3111 3211 4211 4212', [0, 3, 6]], ['1000 1100 1110 2110 2111 2211 2221 3221 3321', [1, 5]], ['1000 1100 2100 2110 2111 2211 3211 3311 3312', [2, 4]]],
};
const SUBLIST = { def: [1, 4, 6, 10], att: [1, 6, 11, 14] };

export const Field = ruleClass('Field', class Field {
  constructor(g, war, humanSide) {
    const D = data();
    this.g = g; this.war = war; this.human = humanSide; // 'att' | 'def' | null
    takeLevelUps(g); // level-ups from fights the player did not see (AI wars, a test 白兵) are not told in this one
    Object.assign(this,battleSite(D,war));
    const dep=this.dep;
    this.r = rng(g);
    this.units = [];
    for (const side of ['def', 'att']) {
      const ids = war[side].ids, block = side === 'def' ? dep.defender : dep.attacker;
      const roles = this.assignRoles(side, ids);
      const used = new Set();
      const take = (i) => { while (i < block.length && used.has(block[i] + '')) i++; if (i < block.length) { used.add(block[i] + ''); return block[i]; } return block.find((p) => !used.has(p + '') && used.add(p + '')); };
      const next = [...SUBLIST[side]];
      ids.forEach((id, k) => {
        const role = roles[k];
        const pos = k === 0 ? take(0) : take(next[role - 1]++);
        this.units.push({ id, side, x: pos[0], y: pos[1], role, home: role, commander: k === 0, gone: false });
      });
    }
    this.pool = { att: 0, def: 0 };
    this.day = 1; this.turn = 'att'; this.over = null; this.log = [];
    this.recover();
    this.dayEvent('war.dayStart');
  }
  dayEvent(name) {
    if (mods.has(name)) mods.emit(name,this.g,{field:this,war:this.war,day:this.day});
  }
  adjust(name,value,unit,detail) {
    if (!mods.has(name)) return value;
    return Math.max(0,Math.floor(mods.modify(name,this.g,value,{field:this,war:this.war,unit,...detail})));
  }
  strategyCost(u,id,ai=false) {
    const s=strategy(id);
    if (!s) return Infinity;
    const cost = ai ? s.ai : s.cost;
    return mods.has('war.strategyCost') ? Math.max(1,this.adjust('war.strategyCost',cost,u,{id,ai})) : cost;
  }
  strategyRange(u,id) {
    if (id === 11) return 0; // 十面埋伏 is placed on the caster's own square.
    const adjacent = id === 6 || id === 9 || id === 13;
    const spec = typeof id === 'string' && mods.definition('strategies',id);
    const base = adjacent ? 1 : spec?.range ?? STRATEGY_RANGE;
    if (!mods.has('war.strategyRange')) return base;
    const range = this.adjust('war.strategyRange',base,u,{id});
    return adjacent ? Math.min(1,range) : range;
  }
  strategyChance(u,id,target) {
    const spec=typeof id==='string' && mods.definition('strategies',id);
    if (id === 11 && !target) return 100;
    // Keep the threshold hook even for a scripted cast with a zero base.
    const raw = !target || this.dist(u,target) > this.strategyRange(u,id) ? 0
      : spec && spec.chance!=null ? invoke(spec,'chance',this,u,target,{},0)
      : id === 8 ? this.lureChance(u,target) : this.hitChance(u,target);
    return mods.has('war.strategyChance') ? this.adjust('war.strategyChance',raw,u,{id,target}) : raw;
  }
  // 战场中断 (engine/core/save/suspend.js): the whole field as plain data, taken on the player's own idle turn (nothing pending:
  // no 十面埋伏 still to tell, no 白兵 open). The set ambushes name their general by his place in `units`.
  snapshot() {
    const ambush = this.ambush && Object.fromEntries(Object.entries(this.ambush).map(([s, a]) => [s, a && { ...a, u: this.units.indexOf(a.u) }]));
    return structuredClone({ human: this.human, units: this.units, pool: this.pool, day: this.day, turn: this.turn, over: this.over, log: this.log,
      commanderRetreat: this.commanderRetreat ?? null, ambush: ambush ?? null,
      ...(this.warEffects?.length ? {warEffects:this.warEffects} : {}) });
  }
  // The field again from a snapshot, on the game and war it was taken with (both restored from the same record). Nothing is
  // drawn and no role is reassigned, so the battle goes on exactly where it stood. `resumed` tells the war view to skip 布阵.
  static restore(g, war, snap) {
    const D = data(), f = Object.create(this.prototype), s = structuredClone(snap);
    f.g = g; f.war = war; f.human = s.human;
    Object.assign(f,battleSite(D,war));
    f.r = rng(g);
    Object.assign(f, { units: s.units, pool: s.pool, day: s.day, turn: s.turn, over: s.over, log: s.log ?? [], lastAmbush: null, resumed: true });
    // A hold is told by the 计略 that set it (u.stopBy, its STRATS id); a suspension written before named it in 简体.
    const zh = table('zh-Hans');
    for (const u of f.units) if (typeof u.stopBy === 'string') { const id = STRAT_KEYS.findIndex((k) => zh[`field.strat_${k}`] === u.stopBy); u.stopBy = id >= 0 ? id : null; }
    if (s.commanderRetreat) f.commanderRetreat = s.commanderRetreat;
    if (s.warEffects?.length) { f.warEffects=s.warEffects; f.effectRevision=1; }
    if (s.ambush) f.ambush = Object.fromEntries(Object.entries(s.ambush).map(([k, a]) => [k, a && { ...a, u: f.units[a.u] }]));
    return f;
  }
  addWarEffect(id,options) { return addWarEffect(this,id,options); }
  getWarEffect(id,target) { return getWarEffect(this,id,target); }
  removeWarEffect(id,target) { return removeWarEffect(this,id,target); }
  warEffectBadges(unit) { return warEffectBadges(this,unit); }
  O(id) { return this.g.officers[id]; }
  get alive() { return this.units.filter((u) => !u.gone); }
  side(s) { return this.alive.filter((u) => u.side === s); }
  terr(x, y) { return this.map[y][x]; }
  inside(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
  unitAt(x, y) { return this.alive.find((u) => u.x === x && u.y === y); }
  castle() { return this.dep.defender[0]; }
  faction(s) { return s === 'att' ? this.war.attacker : this.war.defender; }
  chest(s) { return this.war[s]; }

  assignRoles(side, ids) {
    const n = ids.length;
    if (n < 2) return [0];
    // A pack's house (core/entity/pack.js) takes the row of the original house it names as `like`.
    const f = aiProfile(this.g,data(),this.faction(side)), row = ROLE_TABLE[side].find(([, fs]) => fs.includes(f))[0].split(' ')[n - 2];
    const counts = [...row].map(Number);
    // sort non-commanders by war descending (bubble with swap on ≥, kept as an approximation)
    const rest = ids.slice(1).sort((a, b) => stat(this.g,this.O(b),'war') - stat(this.g,this.O(a),'war'));
    ids.splice(1, ids.length - 1, ...rest);
    const roles = [0];
    counts.forEach((c, i) => { for (let k = 0; k < c; k++) roles.push(i + 1); });
    while (roles.length < n) roles.push(4);
    return roles;
  }

  troops(s) { return this.side(s).reduce((a, u) => a + this.O(u.id).soldiers, 0); }
  foodCost(side, preview = true) {
    return warFoodCost(this.g, this.side(side).map(u => u.id), { field:this, side, preview });
  }
  recover() {
    for (const s of ['att', 'def']) this.pool[s] = this.recoveredPool(s);
  }
  recoveredPool(side) {
    const D=data(), q=Math.min(9,Math.floor(this.troops(side)/1000));
    const commander=this.side(side).find(u=>u.role===0);
    const gain=this.adjust('war.actionGain',D.rules.mobility_recover[q],commander,{side});
    const cap=this.adjust('war.actionCap',D.rules.mobility_cap[q],commander,{side});
    return Math.min(this.pool[side]+gain,cap);
  }
  cost(u, x, y) {
    const o = this.O(u.id), D = data();
    const t = this.villages.some((v) => v.x === x && v.y === y) ? PLAIN : this.terr(x, y);
    const cost = D.rules.move_cost[o.soldiers >= 600 ? 'large' : 'small'][o.army][t];
    return mods.has('war.moveCost') ? Math.max(1,this.adjust('war.moveCost',cost,u,{x,y,terrain:t})) : cost;
  }
  reach(u, budget = this.pool[u.side]) {
    const dist = new Map([[u.x + ',' + u.y, 0]]), prev = new Map(), open = u.stop || u.qimen ? [] : [[0, u.x, u.y]];
    while (open.length) {
      open.sort((a, b) => a[0] - b[0]);
      const [d, x, y] = open.shift();
      if (d > dist.get(x + ',' + y)) continue;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
        if (!this.inside(nx, ny) || this.unitAt(nx, ny)) continue;
        if (u.side === 'def' && false) continue;
        const nd = d + this.cost(u, nx, ny);
        if (nd > budget || nd >= (dist.get(k) ?? Infinity)) continue;
        dist.set(k, nd); prev.set(k, x + ',' + y); open.push([nd, nx, ny]);
      }
    }
    return { dist, prev };
  }
  path(reach, x, y) { const p = []; for (let k = x + ',' + y; reach.prev.has(k); k = reach.prev.get(k)) p.unshift(k.split(',').map(Number)); return p; }
  adjacentEnemies(u) {
    if (mods.has('war.attackRange')) {
      const range = this.adjust('war.attackRange',1,u);
      if (range !== 1) return this.alive.filter(e=>e.side!==u.side && Math.abs(u.x-e.x)+Math.abs(u.y-e.y)<=range);
    }
    return DIRS.map(([dx, dy]) => this.unitAt(u.x + dx, u.y + dy)).filter((e) => e && e.side !== u.side); }
  // --- Read-only forecasts for the war map's display (第 3 期, docs/战场3D重构与操作优化方案_2026-11-13.md §7). They change nothing
  // and roll nothing: reach() and cost() are pure, and a held general is read through a copy.
  // The pool a side will hold when it next acts, seen from the other side's turn: the defender acts later the same day with what
  // he has now; the attacker acts after the day turns, when both pools recover and are capped (recover(), endTurn()).
  poolWhenNext(side) {
    if (side === this.turn || side === 'def') return this.pool[side];
    return this.recoveredPool(side);
  }
  // The cells a side's generals could strike when it next acts: every cell beside one a general can walk to with the pool
  // less the cost of an attack (his own cell counts: he strikes without moving). The pool is shared, so this is how far any one of
  // them could reach alone, not all at once. A general held by 虚兵 / 连环 / 奇门 stays where he is unless the hold runs out with
  // the day that turns before his side acts; held, he is still counted as striking the cells beside him.
  // only: one general of that side. Returns a Set of 'x,y'.
  threat(side, only = null) {
    const out = new Set(), budget = this.poolWhenNext(side) - ATTACK_COST;
    if (budget < 0) return out;
    const dayTurns = side !== this.turn && side === 'att';
    for (const u of this.alive) {
      if (u.side !== side || (only && u !== only)) continue;
      const stop = Math.max(0, (u.stop || 0) - (dayTurns ? 1 : 0)), qimen = Math.max(0, (u.qimen || 0) - (dayTurns && u.qimen && this.qimenActive(u) ? 1 : 0));
      const from = stop || qimen ? [`${u.x},${u.y}`] : [...this.reach({ ...u, stop: 0, qimen: 0 }, budget).dist.keys()];
      for (const k of from) { const [x, y] = k.split(',').map(Number); for (const [dx, dy] of DIRS) if (this.inside(x + dx, y + dy)) out.add(`${x + dx},${y + dy}`); }
    }
    return out;
  }
  village(u) { return this.villages.find((v) => v.x === u.x && v.y === u.y); }
  // What a cell is to the player: a village (moved and judged as 平地) or its terrain's name.
  ground(x, y) { const v = this.villages.find((q) => q.x === x && q.y === y); return v ? t('field.ground_village', { kind: nameOf('village', v.kind) }) : terrainName(this.terr(x, y)); }

  // Move along a precomputed path; returns false if the move ends the war (castle).
  move(u, x, y, spent) {
    this.pool[u.side] -= spent; u.x = x; u.y = y;
    this.lastAmbush = this.ambushCheck(u);
    const [cx, cy] = this.castle();
    if (u.side === 'att' && x === cx && y === cy) this.end('def', 'castle');
  }

  // A duel involving the human side comes back pending; the renderer runs it and calls settle().
  // 白兵 (core/battle/tactical.js). With the human side involved it comes back pending: the renderer runs the
  // battle (player commands one side) and calls settle(); otherwise it is fought out by the AI.
  attack(a, d) {
    this.pool[a.side] -= ATTACK_COST;
    const humanIn = this.human && (a.side === this.human || d.side === this.human);
    const battle = new Tactical(this.g, a.id, d.id, this.terr(d.x, d.y), this.r, {
      human:humanIn ? (a.side === this.human ? 'a' : 'd') : null,
      field:this, attacker:a, defender:d,
    });
    if (mods.has('war.skirmishStart')) mods.emit('war.skirmishStart',this.g,{
      field:this, war:this.war, day:this.day, attacker:a, defender:d, battle,
    });
    const res = { battle };
    let settled=false;
    res.settle = () => {
      if (!settled) {
        settled=true;
        Object.assign(res,battle.result());
        delete res.pending;
        this.applySkirmish(a,d,res);
      }
      return res;
    };
    res.auto = () => { if (!settled) battle.runAuto(); return res.settle(); };
    if (humanIn) res.pending = battle; else res.auto();
    return res;
  }
  applySkirmish(a, d, res) {
    for (const [u, info] of [[a, res.a], [d, res.d]]) {
      const o = this.O(u.id);
      const before = o.hp;
      if (this.war.losses) this.war.losses[u.side] += Math.max(0,o.soldiers-info.soldiers);
      o.soldiers = info.soldiers; o.hp = info.hp;
      if (o.hp < before) mods.emit('officer.injured',this.g,{officer:o,before,loss:before-o.hp,source:'battle',war:this.war});
      // A general slain in the 白兵 or its 单挑 pays the one who faced him floor((武力 + 智力) / 2), whatever experience he had
      // (bank13 $C766 → $C799 → bank14 $A009 → bank15 $D8B0 → $D7FB, which halves its input; fanxibaby@devblog). One taken
      // alive pays nothing. tests/rules/killexp.test.mjs.
      if (info.fate === 'dead') { mods.emit('officer.beforeDeath',this.g,{officer:o,war:this.war}); o.status = DEAD; u.gone = true; u.fate = 'dead'; addExp(this.g, (u === a ? d : a).id, Math.floor((stat(this.g,o,'war') + stat(this.g,o,'int')) / 2)); }
      if (info.fate === 'captured') { u.gone = true; u.fate = 'captured'; u.capturedBy = u.side === 'att' ? 'def' : 'att'; }
      if (info.fate === 'defected') this.defect(u, u.side === 'att' ? 'def' : 'att');
    }
    this.checkCommanders();
    mods.emit('war.skirmishResolved',this.g,{field:this,war:this.war,attacker:a,defender:d,result:res});
  }
  // A change of side on the war map (`$C766` codes 4..7: 单挑说得 结果 4, 计略 倒戈): he stays where he stands with the men he
  // has, under the other banner, and his loyalty is recomputed at once by the new ruler's 人德 (`11:$CF3F`). A commander
  // who goes over is lost to his side (checkCommanders); he does not command the new one.
  defect(t, side) {
    const previous = this.faction(t.side);
    t.side = side; t.role = 4; t.commander = false;
    const o = this.O(t.id); o.loyalty = recruitLoyalty(stat(this.g,this.O(this.g.factions[this.faction(side)].ruler),'virtue'), o.loyalty);
    mods.emit('officer.defected',this.g,{officer:o,previous,faction:this.faction(side),source:'battle',war:this.war});
  }
  // 武将不战死 keeps a ruler from being lost to an overflow after the war: an AI ruler 退却s only to a city with room,
  // the AI's own 退却 city first, else any own or empty neighbour.
  roomTargets(u) {
    const g = this.g, f = this.faction(u.side);
    const ok = (c) => (g.cities[c].faction === f || g.cities[c].faction === NONE) && this.headcount(c) < 10;
    return [...new Set([...this.retreatTargets(u), ...exits(data(),this.war.city)])].filter(ok);
  }
  // A city's officers as the war stands: those who retreated to it have reached it (`$BC2A`), though they join its
  // list only when the war is settled. The room check and the 退却 map both go by this.
  headcount(c) { return this.g.cities[c].officers.length + this.units.filter((x) => x.fate === 'retreat' && x.to === c).length; }
  checkCommanders() {
    if (this.over) return;
    const lost = (s) => !this.units.some((u) => u.side === s && u.commander && !u.gone);
    if (lost('def')) this.end('def', 'commander');
    else if (lost('att')) this.end('att', 'commander');
  }

  // Retreat destinations. The player's 退却 menu (`bank12:$BB84`, M p37/48) offers every city on a road from
  // the battlefield that is the side's own or empty, attacker or defender alike — an attacker need not go
  // home. The AI (6.8 §4) is narrower: an attacker always heads for its source city; a defender takes its
  // own neighbour with room, else the last neutral one. The original moves a retreating unit into its city
  // at once (`$BC2A`), so units that already left for a city during this war count against its 10-officer room.
  // AI (`AF0D`): the attacker's source city is not checked for room; an overflow is settled after the war.
  retreatTargets(u) {
    const g = this.g, f = this.faction(u.side);
    const room = (c) => this.headcount(c) < 10;
    const ok = (c) => (g.cities[c].faction === f || g.cities[c].faction === NONE) && room(c);
    if (u.side === this.human) return exits(data(),this.war.city).filter(ok);
    if (u.side === 'att') return [this.war.from];
    const near = exits(data(),this.war.city), own = near.find((c) => g.cities[c].faction === f && room(c));
    if (own != null) return [own];
    const empty = near.filter((c) => g.cities[c].faction === NONE);
    return empty.length ? [empty[empty.length - 1]] : [];
  }
  retreat(u, city) {
    u.gone = true; u.fate = 'retreat'; u.to = city;
    const c = this.g.cities[city];
    if (c.faction === NONE) c.faction = this.faction(u.side); // empty city is taken at once (6.10 §1)
    if (u.commander) { this.commanderRetreat = { side: u.side, city }; this.end(u.side, 'retreat'); }
    else this.checkCommanders();
  }

  // Field services (6.7 §5–6). Hospital: 50 gold, +35..45 HP up to the template. Rice shop: buy q rice.
  hospital(u) {
    const ch = this.chest(u.side), o = this.O(u.id);
    if (ch.gold < 50) return t('field.no_chest_gold');
    ch.gold -= 50; const before = o.hp; o.hp = Math.min(maxHp(o), o.hp + 35 + this.r(11));
    if (o.hp > before) mods.emit('officer.healed',this.g,{officer:o,before,gain:o.hp-before,source:'battle',war:this.war});
    return t('field.hp_up', { n: o.hp - before });
  }
  // Field weapon shop (村落 slot 1, `$9BA4`): the battle city's own field stock (`$C525`, not the city
  // shop), paid from the side's war gold; 狼牙枪/圣者之衣 need 武力/人德 90 on this path.
  shopStock() { return (data().cities[this.war.city].field_shop || []).map((e) => data().equipment[e]); }
  buyEquip(u, eq) {
    if (this.village(u)?.kind !== 'weapon_shop' || !(data().cities[this.war.city].field_shop || []).includes(eq)) return { ok: false, msg: t('field.not_sold_here') };
    const block = equipBlock(this.g, u.id, eq, { field: true }), e = data().equipment[eq], ch = this.chest(u.side);
    if (block) return { ok: false, msg: t('rules.equip_block', { item: equipName(eq), why: block }) };
    if (ch.gold < e.price) return { ok: false, code: 'gold', msg: t('field.no_chest_gold') };
    ch.gold -= e.price;
    return { ok: true, msg: wearEquip(this.g, u.id, eq) };
  }
  buyRice(u, q) {
    const ch = this.chest(u.side), b = data().cities[this.war.city].rice_rate[1];
    if (!b) return t('field.cannot_buy_rice');
    q = Math.min(q, Math.floor((ch.gold * b) / 100), 9999 - ch.rice);
    if (q <= 0) return t('field.no_chest_gold');
    ch.gold -= Math.floor((q * 100) / b); ch.rice += q;
    return t('rules.buy_rice_done', { n: q });
  }
  // 卖米 at the same shop (bank9 `$C0BB` state 2 → `$C2C0`, settled at `$C2F2`): q rice leaves the side's 军粮 and
  // floor(q × s / 100) gold joins its 军资金, capped at 9999 (research/war-maps-movement-evidence.md §5). s is the city's
  // selling rate, the first byte of its pair; buying uses the second.
  sellRice(u, q) {
    const ch = this.chest(u.side), s = data().cities[this.war.city].rice_rate[0];
    if (!s || this.village(u)?.kind !== 'rice_shop') return t('field.cannot_sell_rice');
    q = Math.min(q, ch.rice);
    if (!(q > 0)) return t('field.no_army_rice');
    ch.rice -= q; ch.gold = Math.min(9999, ch.gold + Math.floor((q * s) / 100));
    return t('rules.sell_rice_done', { n: q });
  }

  // ---------- 计略 ----------
  dist(a, b) { return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }
  adjacent(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1; }
  enemyNeighbours(t, pred = () => true) { return DIRS.map(([dx, dy]) => this.unitAt(t.x + dx, t.y + dy)).filter((e) => e && e.side === t.side && pred(e)); }
  knows(u,spec) {
    return typeof spec?.cast==='function'
      && (!spec.skill || mods.hasSkill(u.id,mods.skillKey(spec.owner,spec.skill)))
      && (!spec.when || invoke(spec,'when',this,u,null,{},false));
  }
  originalStrategies(id,officer) {
    const list=STRATS.slice(0,stratCount(id,officer,this.g));
    for (const extra of grantedStrategies(id)) if (STRATS[extra] && !list.includes(STRATS[extra])) list.push(STRATS[extra]);
    return list;
  }
  strategies(u, prices = true) {
    const list=this.originalStrategies(u.id,this.O(u.id));
    for (const {value} of mods.entries('definition:strategies')) {
      if (this.knows(u,value)) list.push(strategy(value.key));
    }
    const custom = this.strategyCost !== Field.prototype.strategyCost || mods.has('war.strategyCost');
    return prices && custom ? list.map(s=>({...s,cost:this.strategyCost(u,s.id)})) : list;
  }
  // Terrain/adjacency gate `$AD80` plus casting range; target null for 十面埋伏.
  legal(u, id, t) {
    if (typeof id==='string') {
      const spec=mods.definition('strategies',id);
      return !!t && !t.gone && t.side!==u.side && this.knows(u,spec)
        && this.dist(u,t)<=this.strategyRange(u,id) && (!spec.legal || !!invoke(spec,'legal',this,u,t,{},false));
    }
    const T = (v) => this.terr(v.x, v.y);
    if (id === 11) return T(u) === FOREST && this.O(u.id).soldiers >= 100 && !this.ambush?.[u.side];
    if (!t || t.gone || t.side === u.side || this.dist(u,t) > this.strategyRange(u,id)) return false;
    switch (id) {
      case 0: return T(t) === FOREST || T(t) === PLAIN;
      case 1: case 2: case 3: return T(t) === FOREST || T(t) === MOUNT;
      case 4: return T(t) === RIVER;
      case 5: return t.commander;
      case 6: return T(t) === CASTLE && this.adjacent(u, t);
      case 7: return (T(t) === FOREST || T(t) === MOUNT) && (mods.has('war.strategyTargets')
        ? this.strategyTargets(u,id,t).length > 1 : this.enemyNeighbours(t).length > 0);
      case 8: return T(t) !== CASTLE;
      case 9: return (T(u) === MOUNT || T(u) === CASTLE) && this.adjacent(u, t) && T(t) !== CASTLE;
      case 10: case 12:
        if (T(t) !== RIVER) return false;
        if (id === 12 && mods.has('war.strategyTargets')) return this.strategyTargets(u,id,t).some(({unit}) => this.adjacent(t,unit));
        return this.enemyNeighbours(t, (e) => T(e) === RIVER).length > 0;
      case 13: return T(u) === CASTLE && this.adjacent(u, t);
      case 14: return T(t) !== CASTLE && (mods.has('war.strategyTargets')
        ? this.strategyTargets(u,id,t).length > 1 : this.enemyNeighbours(t, (e) => T(e) !== CASTLE).length > 0);
      case 15: return T(t) !== RIVER && T(t) !== CASTLE;
    }
    return false;
  }
  // Why this unit cannot cast this 计略 now, in words, or null when he can: the mobility, a condition on his own
  // place (十面埋伏, 落石, 连弩), else no foe within reach that meets the 计略's condition.
  whyNot(u, id) { return this.whyNotInfo(u, id)?.text ?? null; }
  // The same as { code, text }, or null: code says which reason it is ('mobility', 'need_forest', 'need_soldiers', 'ambush_set',
  // 'cannot', 'need_mount_castle', 'need_castle', 'no_target'), for a view that words it its own way; text is whyNot's.
  whyNotInfo(u, id) {
    const T = this.terr(u.x, u.y), o = this.O(u.id);
    const why = (code, vars) => ({ code, text: t(`field.why_${code}`, vars) });
    const need = this.strategyCost(u,id);
    if (this.pool[u.side] < need) return why('mobility', { need, left: this.pool[u.side] });
    if (id === 11) return T !== FOREST ? why('need_forest') : o.soldiers < 100 ? why('need_soldiers') : this.ambush?.[u.side] ? why('ambush_set') : this.legal(u, 11) ? null : why('cannot');
    if (id === 9 && T !== MOUNT && T !== CASTLE) return why('need_mount_castle');
    if (id === 13 && T !== CASTLE) return why('need_castle');
    if (this.side(u.side === 'att' ? 'def' : 'att').some((e) => this.legal(u, id, e))) return null;
    return why('no_target', { cond: TARGET_WHERE[id] ? t(TARGET_WHERE[id]) : strategyInfo(id).where });
  }
  hitChance(u, t) {
    // Range is checked by legal/strategyChance. Longer shots reuse the last
    // entry so custom chance callbacks can still use this base formula.
    const d = Math.min(STRATEGY_RANGE,this.dist(u,t));
    const a = this.O(u.id), b = this.O(t.id), D = u.side === this.human || !this.human ? 10 : [5, 10, 20][this.g.level];
    // Clamp the signed sum directly. Title bonuses can push a good roll
    // past 127, where interpreting the low byte as signed used to invert it.
    const s = [15, 10, 5, 0, -5, -10][d] + Math.max(stat(this.g,a,'int') - stat(this.g,b,'int'), 0)
      + 2 * Math.max(a.level - b.level, 0) + D;
    return Math.min(95, Math.max(5, s));
  }
  lureChance(u, t) {
    const a = this.O(u.id), b = this.O(t.id);
    if (b.loyalty >= 71) return 0;
    return (b.loyalty <= 30 ? 60 : b.loyalty <= 50 ? 30 : 10) + Math.floor(((stat(this.g,a,'int') + stat(this.g,a,'virtue')) & 255) / 10) + 2 * Math.max(a.level - b.level, 0);
  }
  // What the player is told: the chance the cast really has. hitChance / lureChance are the numbers the roll is
  // compared with; the original's roll (core/random/origrng.js) comes under them more often than that many times in 100.
  strategyProbability(unit,id,target,threshold = this.strategyChance(unit,id,target)) {
    const base = realChance(threshold);
    if (!mods.has('war.strategyProbability') || id === 11) return base;
    const percent = mods.modify('war.strategyProbability',this.g,base,{
      field:this, war:this.war, unit, id, target, threshold,
    });
    return Math.max(0, Math.min(100,percent));
  }
  // The retry is a second roll of the original paid command. Its chance is
  // quoted before payment, including any changes to the per-roll probability.
  strategyRetryChance(unit,id,target,ai,threshold,probability) {
    if (!target || id === 11 || !mods.has('war.strategyRetryChance')) return 0;
    const chance = mods.modify('war.strategyRetryChance',this.g,0,{
      field:this,war:this.war,unit,id,target,ai,threshold,probability,
    });
    return Math.min(10000,Math.max(0,Math.round(chance*100))) / 100;
  }
  odds(u, id, t, ai = u.side !== this.human) {
    if (!mods.has('war.strategyRetryChance')) return Math.round(this.strategyProbability(u,id,t));
    const threshold = this.strategyChance(u,id,t);
    const percent = this.strategyProbability(u,id,t,threshold);
    const retry = this.strategyRetryChance(u,id,t,ai,threshold,percent);
    if (!retry) return Math.round(percent);
    // Table outcomes are multiples of 1/256. Modified probabilities use
    // 1/65536 steps, so this conversion is exact for both kinds of roll.
    const p = Math.round(percent*65536/100)/65536;
    return Math.round(100*p + (1-p)*retry*p);
  }
  // Connected enemy component from t (right,left,down,up), castles excluded (`$B8A1`).
  component(t, diagonal = false) {
    const dirs = diagonal ? CHAIN_DIAGONALS : CHAIN_DIRS;
    const out = [t], seen = new Set([t]);
    for (let i = 0; i < out.length; i++) for (const [dx, dy] of dirs) {
      const n = this.unitAt(out[i].x + dx, out[i].y + dy);
      if (n && n.side === t.side && !seen.has(n) && this.terr(n.x, n.y) !== CASTLE) { seen.add(n); out.push(n); }
    }
    return out;
  }
  // Projection only. Check the primary target separately in legal(), which
  // also consults this list when a strategy needs a second affected enemy.
  strategyTargets(u,id,t) {
    if (!DIRECT_DAMAGE.has(id) || !t || t.gone || t.side === u.side) return [];
    const base = [];
    visitTargets(this,id,t,unit => base.push({unit,scale:1}));
    if (!mods.has('war.strategyTargets')) return base;
    const rows = mods.rule('war.strategyTargets',this.g,base,{field:this,war:this.war,unit:u,id,target:t});
    if (!Array.isArray(rows)) return base;
    const primary = {unit:t,scale:1}, targets = [primary], seen = new Set();
    for (const row of rows) {
      const unit = row?.unit ?? row, scale = row?.scale ?? 1;
      if (!this.units.includes(unit) || unit.gone || unit.side !== t.side || seen.has(unit)) continue;
      if (!Number.isFinite(scale) || scale <= 0) continue;
      if ((id === 14 || id === 9) && this.terr(unit.x,unit.y) === CASTLE) continue;
      if ((id === 4 || id === 12) && this.terr(unit.x,unit.y) !== RIVER) continue;
      seen.add(unit);
      if (unit === t) primary.scale = scale;
      else targets.push({unit,scale});
    }
    return targets;
  }
  // An expanded area may still reach soldiers through an empty primary.
  // Keep the original AI choice when a hook just observes a native area.
  strategyHasTroops(u,id,t) {
    if (this.O(t.id).soldiers) return true;
    if (!mods.has('war.strategyTargets')) return false;
    const targets = this.strategyTargets(u,id,t);
    if (targets.length < 2) return false;
    const original = new Set();
    visitTargets(this,id,t,unit => original.add(unit));
    return targets.some(({unit}) => !original.has(unit) && this.O(unit.id).soldiers);
  }
  // Whether the side to move may cast this 计略 now: one the unit knows, the mobility it costs still in the pool,
  // a legal target. The original admits a 计略 by its cost before it runs; a menu opened earlier does not count.
  canCast(u, id, t, cost) {
    return !!u && !u.gone && !this.over && u.side === this.turn && this.pool[u.side] >= (cost ?? this.strategyCost(u,id))
      && this.strategies(u,false).some((s) => s.id === id) && (id === 11 ? this.legal(u, 11) : this.legal(u, id, t));
  }
  cast(u, id, t, ai = false, quoted) {
    const plan = t && id !== 11 && mods.has('war.strategyRetryChance') ? {} : null;
    const result=this.resolveStrategy(u,id,t,ai,quoted,false,plan);
    if (!result.ok) return result;
    const ctx = {field:this,war:this.war,unit:u,id,target:t,ai,result,repeat:false,retry:false};
    mods.emit('war.strategyUsed',this.g,ctx);
    if (!t || this.over || u.gone || t.gone) return result;
    if (!result.hit) {
      if (!plan?.chance || t.side === u.side ||
          (plan.chance < 100 && this.r(10000) >= Math.round(plan.chance*100))) return result;
      // Keep both events separate. The UI and batch runner see the final
      // outcome, so a successful retry ends an until-hit run immediately.
      const retry = this.resolveStrategy(u,id,t,ai,0,false,{...plan,retry:true});
      mods.emit('war.strategyUsed',this.g,{...ctx,result:retry,retry:true});
      return {...retry,first:result,retry,lines:[...result.lines,tr('warui.recast'),...retry.lines]};
    }
    if (!mods.has('war.strategyRepeatChance')) return result;
    const chance = mods.modify('war.strategyRepeatChance',this.g,0,ctx);
    if (chance <= 0 || !this.canCast(u,id,t,0) || (chance < 100 && this.r(10000) >= Math.round(chance*100))) return result;
    // The second attempt is part of this one command. Roll and notify
    // separately, but keep the batch length and total payment unchanged.
    const repeat = this.resolveStrategy(u,id,t,ai,0,true);
    if (!repeat.ok) return result;
    mods.emit('war.strategyUsed',this.g,{...ctx,result:repeat,repeat:true});
    return {...result, repeat, hits:result.hits.concat(repeat.hits), lines:result.lines.concat(repeat.lines)};
  }
  resolveStrategy(u,id,t,ai,quoted,repeat=false,plan=null) {
    const S = strategy(id), r = this.r, a = this.O(u.id), U = (n) => r(n), lines = [], hits = [];
    if (!S) return {ok:false,hit:false,name:id,lines,hits};
    // As before, AI plugin tactics are checked at the player rate, then charged at the AI rate.
    const cost = quoted ?? this.strategyCost(u,id,ai && typeof id !== 'string');
    const retry = plan?.retry === true;
    if (!retry && (!ai || typeof id==='string') && !this.canCast(u, id, t, cost)) return { ok: false, hit: false, name: S.name, lines: [this.pool[u.side] < cost ? tr('field.no_mobility') : tr('field.cannot_cast', { name: S.name })], hits };
    // Project before spending, just as the target preview sees the board.
    const area = retry ? plan.area :
      mods.has('war.strategyTargets') && DIRECT_DAMAGE.has(id) ? this.strategyTargets(u,id,t) : null;
    const p = retry ? plan.threshold : id === 11 ? 100 : this.strategyChance(u,id,t);
    const percent = retry ? plan.percent :
      id !== 11 && mods.has('war.strategyProbability') ? this.strategyProbability(u,id,t,p) : null;
    if (plan && !retry) {
      const chance = this.strategyRetryChance(u,id,t,ai,p,percent ?? realChance(p));
      if (chance) Object.assign(plan,{chance,area,threshold:p,percent});
    }
    if (!repeat && !retry) this.pool[u.side] = Math.max(0, this.pool[u.side] - (ai && typeof id==='string' ? this.strategyCost(u,id,true) : cost));
    // Keep the hit roll separate from whether this cast changed the battle.
    let effective = false;
    const L = () => a.level - 1;
    const effect = (target,key,n) => this.adjust('war.strategyEffect',n,u,{id,target,primaryTarget:t,key,repeat,retry});
    const loss = (v, n) => {
      const o = this.O(v.id), d = Math.min(o.soldiers, effect(v,'soldiers',n));
      o.soldiers -= d;
      if (this.war.losses && d>0) this.war.losses[v.side] += d;
      // Level up between targets, paying only for this target's actual loss.
      if (d) { effective = true; addExp(this.g, u.id, Math.floor(d / 2)); }
      hits.push({ u: v, soldiers: -d });
      lines.push(tr('field.line_loss', { who: nm(v), n: d }));
    };
    const hp = (v, n) => { const o = this.O(v.id), d = Math.min(o.hp, Math.max(0, effect(v,'hp',n))); o.hp -= d;
      if (d) {
        effective = true;
        mods.emit('officer.injured',this.g,{officer:o,before:o.hp+d,loss:d,source:'strategy',war:this.war});
      }
      hits.push({ u: v, hp: -d }); lines.push(tr('field.line_hp', { who: nm(v), n: d })); if (o.hp <= 0) fall(v); };
    // 0 HP: slain, or under 武将不战死 taken by the caster's side at SPARED_HP (a ruler too).
    const fall = (v) => {
      const o = this.O(v.id);
      if (!spared(this.g, v.id)) { mods.emit('officer.beforeDeath',this.g,{officer:o,war:this.war}); o.status = DEAD; v.gone = true; v.fate = 'dead'; lines.push(tr('field.line_dead', { who: nm(v) })); return; }
      o.hp = SPARED_HP; v.gone = true; v.fate = 'captured'; v.capturedBy = u.side; lines.push(tr('field.line_captured', { who: nm(v) }));
    };
    const nm = (v) => name(v.id);
    if (id === 11) {
      a.soldiers -= 100; (this.ambush ||= {})[u.side] = { u, x: u.x, y: u.y, days: 5 };
      return { ok: true, hit: true, effective: false, name: S.name, lines: [tr('field.line_ambush_set', { who: nm(u) })], hits };
    }
    // Observing the probability preserves the original table draw. A changed
    // percentage still consumes a single draw and can use fractional values.
    if (percent !== null && percent !== realChance(p)
      ? r(65536) >= Math.round(percent*65536/100) : roll100(r) >= p)
      return { ok: true, hit: false, effective: false, name: S.name, lines: [tr('field.line_failed', { name: S.name })], hits };
    const stop = (v,days) => {
      const duration = effect(v,'stop',days);
      if (duration > Math.max(v.stop || 0,v.qimen || 0)) effective = true;
      v.stop = duration;
      v.stopBy = id;
    };
    if (typeof id==='string') {
      const sustain=(days,data={})=>{
        if (days >= 1) effective = true;
        (t.effects??=[]).push({id,caster:u.id,days:Math.floor(days),data});
      };
      invoke(mods.definition('strategies',id),'cast',this,u,t,{ai,repeat,retry,loss,hp,effect,lines,hits,sustain},null);
    } else if (DIRECT_DAMAGE.has(id)) {
      const strike = (v,scale=1) => {
        if (id === 1 || id === 9) {
          const amount = Math.floor((L() + Math.floor(((stat(this.g,a,'war') + stat(this.g,a,'int')) & 255) / 10)) * (5 + U(3)) / 10);
          hp(v,Math.floor(amount*scale));
          if (id === 1 || v.gone) return;
        }
        let amount;
        switch (id) {
          case 0: case 6: case 7:
            amount = ((Math.floor((stat(this.g,a,'int') * (9 + U(5))) / 10) + 10 * L()) & 255) + 30; break;
          case 3: case 9: amount = Math.floor((stat(this.g,a,'war') * (14 + U(7))) / 10); break;
          case 4: case 12: amount = Math.floor((stat(this.g,a,'int') * (20 + U(7))) / 10) + L() + 7; break;
          case 13: amount = 150 + U(200) + Math.floor(((stat(this.g,a,'war') + stat(this.g,a,'int')) & 255) / 2); break;
          case 14: amount = Math.floor((stat(this.g,a,'int') * (30 + U(6))) / 10); break;
        }
        loss(v,Math.floor(amount*scale));
      };
      if (area) for (const {unit,scale} of area) strike(unit,scale);
      else visitTargets(this,id,t,strike);
    } else switch (id) {
      case 2: stop(t,u.side === 'def' ? 2 : 3); lines.push(tr('field.line_decoy', { who: nm(t) })); break;
      case 5: {
        const ch = this.chest(t.side), d = Math.min(ch.rice, effect(t,'rice',Math.floor((ch.rice * (10 + U(5))) / 100) + Math.floor(stat(this.g,a,'int') / 5)));
        ch.rice -= d;
        effective = d > 0;
        hits.push({ u: t, rice: -d });
        lines.push(tr('field.line_rice_burnt', { n: d })); break;
      }
      case 8: {
        this.defect(t, u.side);
        effective = true;
        lines.push(tr('field.line_defect', { who: nm(t) })); break;
      }
      case 10: for (const v of this.component(t)) if (this.terr(v.x, v.y) === RIVER) {
        stop(v,3 + U(2) + (u.side === 'att' ? 1 : 0));
        lines.push(tr('field.line_chained', { who: nm(v) }));
      } break;
      case 15: {
        const days = effect(t,'qimen',5 + (r(256) & 3) + (u.side === 'att' ? 1 : 0));
        effective = days > 0 && (days > (t.qimen || 0) || !this.qimenActive(t));
        t.qimenCaster = u.id; t.qimen = days;
        lines.push(tr('field.line_qimen', { who: nm(t) })); break;
      }
    }
    this.checkCommanders();
    return { ok: true, hit: true, effective, name: S.name, lines, hits };
  }
  // 十面埋伏 trigger after a move ends (`$B933`): radius 2 around the ambush, target on forest.
  ambushCheck(mover) {
    const foe = mover.side === 'att' ? 'def' : 'att', am = this.ambush?.[foe];
    if (!am || am.u.gone || this.terr(mover.x, mover.y) !== FOREST || this.dist(mover, am) > 2) return null;
    const a = this.O(am.u.id), raw = (((a.level - 1) << 4) | (ARMY_IDX[a.army] << 2)) & 255;
    const x = (raw * 8) & 255, b = x + raw, offset = (b + raw + (b >= 256 ? 1 : 0)) & 255;
    this.r(101);
    const amount = Math.floor((stat(this.g,a,'int') * (30 + this.r(11))) / 10) + offset;
    const d = this.tickDamage(am.u,mover,11,amount);
    this.ambush[foe] = null; addExp(this.g, am.u.id, Math.floor(d / 2));
    mods.emit('war.ambushHit',this.g,{field:this,war:this.war,unit:am.u,target:mover,damage:d});
    return { by: am.u, damage: d };
  }

  // End of a side's turn (待机). After the defender: recover, day+1, ≥31 attacker loses, then rice.
  endTurn() {
    if (this.over) return;
    if (this.turn === 'att') { this.turn = 'def'; return; }
    this.dayEvent('war.dayEnd');
    this.recover(); this.day++; this.turn = 'att';
    if (this.day > MAX_DAY) return this.end('att', 'timeout');
    this.dayEvent('war.dayStart');
    for (const s of ['att', 'def']) {
      const ch = this.chest(s), use = this.foodCost(s, false);
      ch.rice = Math.max(0, ch.rice - use);
      if (ch.rice <= 0) return this.end(s, 'rice'); // a zero balance runs out even when the day's use is 0
    }
    // Day tick (bank9 $CE40): 虚兵/连环 counters; each trap ticks while its caster is on either side.
    // $CE94 adds the low byte of each target's soldiers left into a 16-bit sum; $D7FB halves it once per caster.
    const qimen = [], totals=new Map();
    for (const u of this.alive) {
      if (u.stop) u.stop--;
      if (u.qimen && this.qimenActive(u)) {
        const caster=this.qimenSource(u);
        u.qimen--; let v; do v = this.r(256); while (v >= 71);
        const o = this.O(u.id), d = this.tickDamage(this.units.find(v=>v.id===caster),u,15,80+v);
        if (d) mods.emit('war.strategyTick',this.g,{field:this,war:this.war,officerId:caster,target:u,id:15,damage:d});
        qimen.push({ u, loss: d }); totals.set(caster,(totals.get(caster)??0)+(o.soldiers & 255));
        if (!u.qimen) delete u.qimenCaster;
      }
      if (u.effects) this.tickEffects(u);
    }
    for (const [caster,sum] of totals) addExp(this.g,caster,Math.floor(sum/2));
    for (const s of ['att', 'def']) { const am = this.ambush?.[s]; if (am && --am.days <= 0) this.ambush[s] = null; }
    if (this.warEffects?.length) return {qimen, effectHits:tickWarEffects(this)};
    return { qimen };
  }
  qimenSource(u) { return u.qimenCaster??entityId('officers',legacyCaster); }
  tickDamage(unit,target,id,amount) {
    const o = this.O(target.id);
    const loss = mods.has('war.strategyTickDamage')
      ? this.adjust('war.strategyTickDamage',amount,unit,{id,target,key:'soldiers'}) : amount;
    const damage = Number.isFinite(loss) ? Math.min(o.soldiers,Math.max(0,Math.floor(loss))) : 0;
    o.soldiers -= damage;
    if (this.war.losses) this.war.losses[target.side] += damage;
    return damage;
  }
  legacyQimen(u) { return u.qimenCaster==null || u.qimenCaster===entityId('officers',legacyCaster); }
  kongmingOn() { return this.alive.some(u=>u.id===entityId('officers',legacyCaster)); }
  qimenActive(u) {
    return this.legacyQimen(u) ? this.kongmingOn() : this.alive.some(v=>v.id===u.qimenCaster);
  }
  tickEffects(target) {
    target.effects=target.effects.filter(record=>{
      const spec=mods.definition('strategies',record.id);
      const unit=this.alive.find(u=>u.id===record.caster);
      if (!unit || !spec) return true;
      if (record.days>0) {
        const before=this.O(target.id).soldiers;
        invoke(spec,'onDay',this,unit,target,{
          data:record.data,remaining:record.days,experience:n=>addExp(this.g,unit.id,n),
          loss:n=>this.tickDamage(unit,target,record.id,n),
        },null);
        const damage=before-this.O(target.id).soldiers;
        if (damage>0) mods.emit('war.strategyTick',this.g,{field:this,war:this.war,officerId:unit.id,target,id:record.id,damage});
      }
      return --record.days>0;
    });
    if (!target.effects.length) delete target.effects;
  }
  end(loser, why) { if (!this.over) this.over = { loser, why }; }

  // Build the write-back record for warcore.resolveWar.
  result() {
    const surv = { att: [], def: [] }, captured = { byAtt: [], byDef: [] }, dead = [], retreated = [];
    for (const u of this.units) {
      if (u.fate === 'dead') dead.push(u.id);
      else if (u.fate === 'captured') captured[u.capturedBy === 'att' ? 'byAtt' : 'byDef'].push(u.id);
      else if (u.fate === 'retreat') { retreated.push({ id: u.id, city: u.to }); surv[u.side].push(u.id); }
      else surv[u.side].push(u.id);
    }
    // The losing side's units still on the field are not captured here: the settlement queue (`bank8:$BDCD`)
    // takes them back with their own side, and only 白兵/单挑 produce prisoners (`$C766` code 3). The
    // draw100 ≥ loyalty lottery belongs to the auto battle only; using it here turned a day-31 timeout into
    // a mass capture of untouched officers.
    const loser = this.over.loser;
    this.war.day = this.day; // the occupation-loss tier in resolveWar reads the war's elapsed days
    return { loser, survivors: surv, dead, captured, retreated, chests: { att: this.war.att, def: this.war.def }, field: true };
  }

  // ---------- War AI (6.8) ----------
  // Returns a list of actions performed so the renderer can animate them: {type:'move',u,path,cost}|{type:'attack',a,d,res}|{type:'retreat',u,city}
  // Role adjustment before acting (6.8 §6). Missions: 5 buy rice, 6 seek the hospital; a finished
  // mission (7) restores the saved role. Gold is only reserved (100 per rice run, 50 per hospital run).
  adjustRoles(s) {
    const foe = s === 'att' ? 'def' : 'att', need = this.foodCost(s), foeNeed = this.foodCost(foe), left = MAX_DAY - this.day;
    const units = this.side(s), mine = units.filter((u) => !u.commander), ch = this.chest(s);
    for (const u of units) if (u.mission?.done) { u.role = u.mission.home; u.mission = null; }
    const missions = (k) => units.filter((u) => u.mission?.kind === k);
    for (;;) {
      const reserve = missions('rice').length * 100 + missions('heal').length * 50;
      if (reserve <= ch.gold) break;
      const drop = missions('heal')[0] || missions('rice')[0];
      drop.role = drop.mission.home; drop.mission = null;
    }
    const full = (u) => !u.mission && u.role >= 1 && u.role <= 4;
    const myRice = ch.rice, foeRice = this.chest(foe).rice;
    if (myRice >= need * left && foeRice < foeNeed * left && foeRice < foeNeed * 5) { for (const u of mine) if (full(u) && (u.role === 1 || u.role === 2)) u.role = 4; return; }
    const shop = this.villages.find((v) => v.kind === 'rice_shop'), hospital = this.villages.find((v) => v.kind === 'hospital');
    if (myRice < need * left && shop && ch.gold >= 100) {
      if (!missions('rice').length) {
        const pick = [2, 4, 1, 3].map((role) => mine.find((u) => full(u) && u.role === role)).find(Boolean);
        if (pick) { pick.mission = { kind: 'rice', x: shop.x, y: shop.y, home: pick.role }; pick.role = 5; }
      }
    } else if (myRice < need * 10) { for (const u of mine) if (full(u)) u.role = 1; return; }
    if (hospital && ch.gold >= 50 && missions('heal').length < 2) {
      for (const u of mine) {
        if (missions('heal').length >= 2) break;
        if (full(u) && this.O(u.id).hp < Math.floor(maxHp(this.O(u.id)) * 0.6)) { u.mission = { kind: 'heal', x: hospital.x, y: hospital.y, home: u.role }; u.role = 6; }
      }
    }
    if (this.troops(foe) < 1000 && this.troops(s) >= 5000) for (const u of mine) if (full(u)) u.role = 1;
  }
  // Mission arrival (6.8 §7): settled when the planned landing is within ±1 of the facility, before moving.
  missionAct(u) {
    const m = u.mission, ch = this.chest(u.side), r = this.r;
    const arrive = Math.abs(u.x - m.x) <= 1 && Math.abs(u.y - m.y) <= 1;
    if (!arrive) return this.approach(u, m) || null;
    const log = [];
    if (m.kind === 'rice') {
      const price = data().cities[this.war.city].rice_rate[1] || 1, need = this.foodCost(u.side), left = MAX_DAY - this.day;
      const cap = Math.floor((ch.gold * 7) / 10), gap = (need * left - ch.rice) & 65535, cost = Math.floor((gap * 100) / price);
      if (ch.gold >= cost) { ch.gold -= cost; ch.rice += gap; log.push(t('rules.buy_rice_done', { n: gap })); }
      else { ch.gold -= cap; const got = Math.floor((cap * price) / 100); ch.rice += got; log.push(t('rules.buy_rice_done', { n: got })); }
    } else if (ch.gold >= 50) {
      ch.gold -= 50; let v; do v = r(256) & 15; while (v >= 11);
      const o = this.O(u.id), before = o.hp; o.hp = Math.min(maxHp(o), o.hp + 35 + v);
      if (o.hp > before) mods.emit('officer.healed',this.g,{officer:o,before,gain:o.hp-before,source:'battle',war:this.war});
      log.push(t('field.line_treated', { n: o.hp - before }));
    }
    m.done = true; u.role = 7;
    return { type: 'mission', u, kind: m.kind, log };
  }
  // Dispatcher (`bank8:$A02D`, 6.8 §9): roles are adjusted once as the side's day begins (`$BE67`), then
  // the side's slots are scanned in slot order (commander first) and every non-wait decision is one action
  // (a move is a single cell), after which the scan continues from the next slot. A scan that reaches the
  // last slot starts over unless every unit in it waited, which ends the side's day. Units thus take turns
  // one action at a time, so the commander is not left with whatever mobility his officers did not walk off.
  *aiActions(s) {
    this.adjustRoles(s);
    const slots = this.units.filter((u) => u.side === s);
    for (let pass = 0; pass < 400; pass++) {
      let acted = false;
      for (const u of slots) {
        if (this.over || u.gone || u.side !== s) continue; // one won over mid-turn (说得, 倒戈) no longer acts for this side
        const act = this.aiDecide(u);
        if (!act) continue;
        acted = true; yield act;
        if (this.over) return;
      }
      if (!acted) return;
    }
  }
  aiDecide(u) {
    const o = this.O(u.id), s = u.side, foe = s === 'att' ? 'def' : 'att', isRuler = this.g.factions[this.faction(s)].ruler === u.id;
    // Retreat check (first matching identity only).
    let flee = false;
    if (isRuler) flee = o.soldiers < 301 && o.hp < 51;
    else if (u.commander) flee = (this.troops(s) < 1757 && this.troops(s) + 3499 < this.troops(foe)) || (o.soldiers < 101 && o.hp < 41);
    else flee = o.soldiers < 201 && o.hp < 100 && this.r(100) < 70;
    if (flee) {
      const targets = mods.rule('war.retreatTargets', this.g, null, { field:this, unit:u, ruler:isRuler });
      const [city] = targets ?? this.retreatTargets(u);
      if (city != null) { this.retreat(u, city); return { type:'retreat', u, city }; }
    }
    const way = u.giveWay; u.giveWay = null; // asked this day to step out of a walker's path (approach()); only an idle officer does
    if (u.mission && !u.mission.done) return this.missionAct(u);
    if (u.role === 7) return this.makeWay(u, way);
    const adj = this.adjacentEnemies(u);
    const commanderFoe = this.side(foe).find((e) => e.commander);
    const special = this.aiStrategy(u, true);
    if (special) return special;
    if (u.role === 0) {
      if (s === 'def') return this.aiStrategy(u, false);
      if (this.pool[s] >= ATTACK_COST && adj.length) return this.doAttack(u, adj);
      const n = this.aiStrategy(u, false); if (n) return n;
      if ((this.r(256) & 3) === 0) return null;
      return this.approach(u, commanderFoe);
    }
    if (u.role === 1) {
      const c = adj.find((e) => e.commander);
      if (c && this.pool[s] >= ATTACK_COST) return this.doAttack(u, [c]);
      if (s === 'def') return this.approach(u, commanderFoe);
      const [cx, cy] = this.castle(); return this.approach(u, { x: cx, y: cy });
    }
    if (this.pool[s] >= ATTACK_COST && adj.length) return this.doAttack(u, adj);
    const center = u.role === 3 ? this.side(s).find((x) => x.commander) || u : u, rad = u.role === 4 ? 3 : 2;
    const near = this.side(foe).filter((e) => Math.max(Math.abs(e.x - center.x), Math.abs(e.y - center.y)) <= rad)
      .map((e) => ({ e, sc: Math.abs(e.x - center.x) + Math.abs(e.y - center.y) + (Math.abs(e.y - center.y) === rad ? 1 : 0) }))
      .sort((a, b) => a.sc - b.sc)[0]?.e;
    if (near) {
      if (u.role === 3 && this.side(s).some((x) => !x.commander && x !== u && this.adjacent(x, near))) return this.aiStrategy(u, false);
      return this.approach(u, near);
    }
    if (u.role === 2) { if (s === 'def') return this.approach(u, commanderFoe); const [cx, cy] = this.castle(); return this.approach(u, { x: cx, y: cy }); }
    const n = this.aiStrategy(u, false); if (n) return n;
    // Remake deviation: an escort touching his commander (diagonals too) holds. A60C would square him up beside the
    // commander, which put him back in front of a commander who had just sidestepped him (see approach()).
    const lead = this.side(s).find((x) => x.commander);
    if (lead && lead !== u && Math.max(Math.abs(lead.x - u.x), Math.abs(lead.y - u.y)) <= 1) return this.makeWay(u, way);
    return this.approach(u, lead);
  }
  // An idle officer (an escort beside his commander, one whose errand is done) whom a walker of his own side could not
  // get round steps off the walker's line: one cell across it, the cheaper side first. Remake deviation, with approach().
  makeWay(u, way) {
    if (!way || way.day !== this.day || u.stop || u.qimen) return null;
    const to = [[u.x + way.dy, u.y + way.dx], [u.x - way.dy, u.y - way.dx]].filter(([x, y]) => this.inside(x, y) && !this.unitAt(x, y))
      .map(([x, y]) => ({ x, y, c: this.aiEstimate(u, x, y) })).sort((a, b) => a.c - b.c).find((c) => c.c <= this.pool[u.side]);
    if (!to) return null;
    this.move(u, to.x, to.y, to.c);
    return { type: 'move', u, path: [[to.x, to.y]], cost: to.c };
  }
  // AI strategy choice (6.8 §5): normal priority 6→5→8→9→7→random{2,1,3}→4→0; special 10→15 for listed strategists.
  aiStrategy(u, special) {
    const o = this.O(u.id), s = u.side, foe = s === 'att' ? 'def' : 'att';
    let order;
    if (special) {
      const n = stat(this.g,o,'int') < aiSpecialInt ? 0 : specialCount(u.id, o.level); // the AI alone asks for 知力 92
      const extra=grantedStrategies(u.id);
      order = [10, 11, 12, 13, 14, 15].filter(x=>x<n || extra.includes(x));
      const learned=[];
      for (const {value} of mods.entries('definition:strategies')) {
        if (value.ai && this.knows(u,value)) learned.push(value.key);
      }
      order.unshift(...learned);
      if (!order.length) return null;
    } else {
      const n = normalCount(this.g,o);
      order = [6, 5, 8, 9, 7, 'rnd', 4, 0].filter((x) => x === 'rnd' || x < n);
    }
    if (mods.has('ai.strategyDecision')) {
      const next=mods.rule('ai.strategyDecision',this.g,order.slice(),{field:this,unit:u,special});
      if (Array.isArray(next)) order=next.filter(id=>order.includes(id));
    }
    const extended=mods.has('war.strategyRange') || this.strategyRange !== Field.prototype.strategyRange
      || order.some(id=>typeof id==='string' && id!=='rnd');
    const targets = this.side(foe).filter(e=>extended || this.dist(u,e)<=STRATEGY_RANGE).sort((a, b) => this.O(b.id).soldiers - this.O(a.id).soldiers);
    const needTroops = [0, 3, 4, 6, 7, 9, 12, 13, 14];
    for (let id of order) {
      if (id === 11) { if (this.pool[s] >= this.strategyCost(u,11) && this.legal(u, 11)) return this.doCast(u, 11, null); continue; }
      // Before the random pick, skip enemies beyond every possible choice.
      // Otherwise an unrelated distant target could consume a draw or end the search.
      const range = !extended ? STRATEGY_RANGE : id === 'rnd'
        ? Math.max(...RANDOM_STRATEGIES.map(sid => this.strategyRange(u,sid))) : this.strategyRange(u,id);
      for (const t of targets) {
        if (extended && this.dist(u,t)>range) continue;
        if (typeof id==='string' && id!=='rnd') {
          const spec=mods.definition('strategies',id);
          if (this.canCast(u,id,t) && invoke(spec,'ai',this,u,t,{},false)) return this.doCast(u,id,t);
          continue;
        }
        let sid = id;
        if (id === 'rnd') {
          const tt = this.terr(t.x, t.y); if (tt !== FOREST && tt !== MOUNT) break;
          const k = this.r(256) & 3; if (!k) break;
          sid = RANDOM_STRATEGIES[k-1]; if (sid === 3 && !this.strategyHasTroops(u,sid,t)) break;
          if (sid >= (stat(this.g,o,'int') < 40 ? 2 : stat(this.g,o,'int') < 60 ? 4 : 10)) break;
        }
        if (this.pool[s] < this.strategyCost(u,sid) || !this.legal(u, sid, t)) continue;
        if (needTroops.includes(sid) && !this.strategyHasTroops(u,sid,t)) continue;
        if ((sid === 2 || sid === 10) && t.stop) continue;
        if (sid === 8 && this.O(t.id).loyalty >= 50) continue;
        if (sid === 15 && (t.qimen || !(stat(this.g,o,'war') >= 85 || stat(this.g,o,'int') >= 85) || o.soldiers < 700)) continue;
        return this.doCast(u, sid, t);
      }
    }
    return null;
  }
  doCast(u, id, t) { const res = this.cast(u, id, t, true); return { type: 'strategy', u, t, id, res }; }
  doAttack(u, targets) {
    const d = [...targets].sort((a, b) => this.O(a.id).soldiers - this.O(b.id).soldiers)[0];
    const res = this.attack(u, d);
    return { type: 'attack', a: u, d, res };
  }
  // AI movement (`A60C`, 6.8 §8): no path-finding. Candidates are the axis with the larger gap first
  // (ties: vertical first), sorted by the estimate table (small table when the troop LOW BYTE ≤2 — an
  // original quirk), first affordable free cell wins and the estimate is what gets paid. Role 1 units
  // attack an enemy blocking that first affordable step. One cell per decision; the dispatcher comes back.
  aiEstimate(u, x, y) {
    const o = this.O(u.id), t = this.villages.some((v) => v.x === x && v.y === y) ? PLAIN : this.terr(x, y);
    const big = [[3, 5, 5], [4, 4, 4], [2, 3, 3], [5, 6, 3], [5, 3, 6], [6, 6, 6]], small = [[2, 3, 3], [3, 3, 3], [1, 2, 2], [3, 5, 2], [3, 2, 4], [4, 4, 4]];
    return ((o.soldiers & 255) <= 2 ? small : big)[t][ARMY_IDX[o.army]];
  }
  approach(u, target) {
    if (!target || this.pool[u.side] <= 0 || u.stop || u.qimen) return null;
    const dx = target.x - u.x, dy = target.y - u.y;
    // A60C has no "stop beside the target": an occupied target cell blocks (or is attacked) below, an
    // empty one (a vacated castle, a village) is entered. Stop once standing on it.
    if (!dx && !dy) return null;
    const vert = [0, Math.sign(dy) || 1], horz = [Math.sign(dx), 0];
    let cands = Math.abs(dx) > Math.abs(dy) ? [horz, vert] : [vert, horz];
    if (!dx) cands = [vert]; else if (!dy) cands = [horz];
    // `u.detour` is the cell a sidestep (below) left, kept while he walks to the same target and until his next
    // ordinary step: he does not walk back onto it, though after the sidestep it is one of the two cells "toward the target".
    if (u.detour && (u.detour.tx !== target.x || u.detour.ty !== target.y)) u.detour = null;
    // A detour that would leave him no cell at all (the target now straight behind it) is forgotten.
    cands = cands.map(([sx, sy]) => [u.x + sx, u.y + sy]).filter(([x, y]) => this.inside(x, y));
    if (u.detour && cands.every(([x, y]) => u.detour.x === x && u.detour.y === y)) u.detour = null;
    const left = ([x, y]) => u.detour && u.detour.x === x && u.detour.y === y;
    cands = cands.filter((c) => !left(c))
      .map(([x, y]) => ({ x, y, c: this.aiEstimate(u, x, y) })).sort((a, b) => a.c - b.c);
    let first = cands.find((c) => c.c <= this.pool[u.side]);
    if (!first) return null;
    const occ = this.unitAt(first.x, first.y);
    if (occ && occ.side !== u.side) return u.role === 1 && this.pool[u.side] >= ATTACK_COST ? this.doAttack(u, [occ]) : null;
    // Remake deviation (player feedback N07): A60C waits when its own officer holds the first step, so two
    // officers queued on one axis (each walking toward the other) stood still until the day-31 timeout.
    // Here the other axis is tried instead; still one greedy step, no path-finding. The sidestep must not be undone
    // by the next decision (2026-11-17, a recording of 冀州: 曹丕 and his escort 田丰 stepped aside and back until the
    // day's mobility was gone, every day): the cell left is remembered in `u.detour`, an escort does not move back
    // in front of his commander (aiDecide), and an idle officer who still boxes a walker in steps aside (makeWay()).
    // tests/rules/aiwalk.test.mjs.
    const from = occ ? { x: u.x, y: u.y, tx: target.x, ty: target.y } : null;
    if (occ) {
      if (first.x === target.x && first.y === target.y) return null; // already beside the officer it walks to
      if (!dx || !dy) cands = [[u.x + (dx ? 0 : 1), u.y + (dy ? 0 : 1)], [u.x - (dx ? 0 : 1), u.y - (dy ? 0 : 1)]]
        .filter(([x, y]) => this.inside(x, y)).filter((c) => !left(c)).map(([x, y]) => ({ x, y, c: this.aiEstimate(u, x, y) })).sort((a, b) => a.c - b.c);
      const held = first;
      first = cands.find((c) => c !== first && c.c <= this.pool[u.side] && !this.unitAt(c.x, c.y));
      // No way round: the officer in the way is asked to step off this line, which he does if he is idle (makeWay()).
      if (!first) { occ.giveWay = { day: this.day, dx: held.x - u.x, dy: held.y - u.y }; return null; }
    }
    u.detour = from;
    this.move(u, first.x, first.y, first.c);
    return { type: 'move', u, path: [[first.x, first.y]], cost: first.c };
  }
});
