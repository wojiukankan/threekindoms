import { ruleClass } from '../../../../../engine/core/ruleset.js';
import { mods } from '../../../../../engine/mod/runtime.js';
// 白兵 tactical battle on the original 16×10 grids (6.4, S01–S21). Ported: per-terrain grid maps and
// army passability (山军 class 2, 水军 class 3/4, arrows over 4/5), four formations plus the two castle
// tables, squad split and type cut-points, F factor, troop/HP ladder B, cavalry and general damage
// reduction, archers 60% melee / 70% ranged (range 2..4, 强弩 2..6, all four rays: the left-ray quirk is fixed), the round
// cadence (infantry→archers→cavalry→generals, attacker slots then defender, cavalry/generals twice),
// axis-greedy stepping with one alternate axis, four commands (前进/后退/待机/包围), six tactics with
// their costs and effects, AI command schedule and tactic priorities, capture and AI withdrawal.
// The engine is stepped by the UI (one event per call) or run to the end for AI-only battles.
import { stat, data, maxHp } from '../../../../../engine/core/game/context.js';
import { troopInfo, troopDamage } from '../../../../../engine/core/battle/troop-types.js';
import { troopComposition } from '../../../../../engine/core/battle/troops.js';
import { prepareActions, actionState, grantAction, available, spend } from './action-limits.js';
import { attackRay, attackTargets, rangedTargets } from './attack-targets.js';
import { addExp, spared, SPARED_HP } from '../officers.js';
import { Duel } from './skirmish.js';
import { effectEvent, addEffect, appendBadges, effectCooldown, effectValue, passiveStrength, removeEffect, tickEffects } from './effects.js';
import { t } from '../../../../../engine/i18n/i18n.js';

export const GW = 16, GH = 10, KINDS = ['inf', 'arc', 'cav', 'gen'];
// The four standing orders by id, each to its name in the language shown (tacticalcore.cmd_<id>, looked up when read).
export const COMMANDS = {
  get advance() { return t('tacticalcore.cmd_advance'); }, get retreat() { return t('tacticalcore.cmd_retreat'); },
  get wait() { return t('tacticalcore.cmd_wait'); }, get surround() { return t('tacticalcore.cmd_surround'); },
};
// The six tactics; name: tacticalcore.tactic_<id>, looked up when read.
export const TACTICS = [['bind', 3], ['taunt', 5], ['xbow', 7], ['morale', 8], ['fire', 10], ['blast', 12]]
  .map(([id, cost]) => ({ id, get name() { return t(`tacticalcore.tactic_${id}`); }, cost }));
const DURATION = { bind:4, xbow:3, morale:4, fire:3 };
// The four formations by index (D.formations 0-3), each its name in the language shown (tacticalcore.formation_<key>).
const FORMATION_KEYS = ['long_snake', 'wild_geese', 'wedge', 'fish_scale'];
export const FORMATIONS = FORMATION_KEYS.map(() => '');
FORMATION_KEYS.forEach((k, i) => Object.defineProperty(FORMATIONS, i, { get: () => t(`tacticalcore.formation_${k}`), enumerable: true }));
const B = (h) => (h < 15 ? 20 : h < 35 ? 40 : h < 60 ? 50 : h < 80 ? 70 : h < 90 ? 85 : h < 100 ? 95 : 100);
const C = (w) => (w < 65 ? 45 : w < 80 ? 50 : w < 87 ? 55 : w < 92 ? 60 : w < 97 ? 65 : 70);
const PASS = { plain: [0], mountain: [0, 2], water: [0, 3, 4] };
const CASTLE = 5;

// 单挑斩杀的宝物 (bank24 $C30E→$C35D, research/death-succession-events-evidence.md §5): only a death in a 单挑.
// The four named officers match by id, ruler or not, ahead of the ruler rule: 曹操 倚天剑 30%, 董卓 七星剑 if the
// winner is Lv1–2, 马腾 青釭剑, 刘备 龙鳞之铠. Any other ruler: 龙牙刀 50%, once a game ($6FE1 bit0, g.dragonFang).
// The treasure replaces what the winner wore, better or not. Returns the equipment id, or null.
export { duelLoot } from './equipment.js';
import { battleEquipment, duelLoot } from './equipment.js';

export const Tactical = ruleClass('Tactical', class Tactical {
  constructor(g, aId, dId, terrain, r, { human = null, field, attacker, defender } = {}) {
    const D = data();
    this.g = g; this.r = r; this.terrain = terrain; this.human = human; this.round = 1;
    this.map = D.skirmish_maps[terrain] || D.skirmish_maps[2];
    this.units = []; this.queue = []; this.log = []; this.over = null; this.duel = null;
    const mk = (id, key) => {
      const o = g.officers[id], eq = battleEquipment(g,o);
      return { key, id, o, F: Math.floor((C(stat(this.g,o,'war')) * stat(this.g,o,'war')) / 100) + 9 - r(9), eq, hp: o.hp, start: o.soldiers, tp: Math.floor((stat(this.g,o,'int') * 13) / 100), fx: {}, cmd: { gen: 'advance', cav: 'advance', arc: 'advance', inf: 'advance' }, formation: 0 };
    };
    this.side = { a: mk(aId, 'a'), d: mk(dId, 'd') };
    // Tactical sides follow the initiator, even when the besieged army strikes first.
    if (field) {
      this.field = field;
      this.war = field.war;
      for (const [side, unit] of [[this.side.a, attacker], [this.side.d, defender]]) {
        side.fieldUnit = unit;
        side.faction = field.faction(unit.side);
      }
    }
    this.side.a.foe = this.side.d; this.side.d.foe = this.side.a;
    this.castleDef = terrain === CASTLE;
    if (mods.has('battle.tacticPoints')) for (const side of Object.values(this.side))
      side.tp=Math.max(0,Math.floor(mods.modify('battle.tacticPoints',g,side.tp,{battle:this,side,officer:side.o})));
    if (!this.isHuman('a')) this.side.a.formation = r(4);
    if (!this.isHuman('d')) this.side.d.formation = r(4);
  }
  isHuman(s) { return this.human === s; }
  // Squads: k=ceil(N/100), even split, infantry→archers→cavalry by level × war band (S02/S03).
  deploy({ preview = false } = {}) {
    this.units = []; this.preview = preview;
    this.pendingActions = this.turnAwards = null;
    const opening = !preview && !this.deployed;
    if (opening) {
      this.deployed = true;
      mods.emit('battle.start', this.g, { battle:this, round:this.round });
    }
    const D = data();
    for (const s of ['a', 'd']) {
      const S = this.side[s], o = S.o, n = o.soldiers;
      const slots = troopComposition(this.g, o, { battle:this, side:s }), k = slots.length;
      const q = k ? Math.floor(n / k) : 0, rem = k ? n % k : 0, castle = s === 'd' && this.castleDef;
      const place = (idx, kind) => {
        const f = castle ? D.formations[kind === 'arc' ? 4 : 5] : D.formations[S.formation];
        const [ax, y, dx] = f[idx]; return [s === 'a' ? ax : castle ? 15 - ax : dx, y];
      };
      const [gx, gy] = place(0, 'gen'), face = s === 'a' ? [1, 0] : [-1, 0]; // B548: the attacker faces right, the defender left
      this.units.push({ side: s, kind: 'gen', troop:'gen', idx: 0, x: gx, y: gy, hp: S.hp, id: S.id, face });
      for (let i = 0; i < k; i++) {
        const troop = slots[i], kind = troopInfo(troop).base;
        const [x, y] = place(i + 1, kind);
        const hp = q + (i < rem ? 1 : 0);
        this.units.push({ side: s, kind, troop, idx: i + 1, x, y, hp, startHp:hp, face: [...face] });
      }
    }
    // Resolve requests in deployment order once the complete board is known.
    if (mods.has('battle.deployPosition')) for (const unit of this.units) {
      const side = this.side[unit.side];
      const point = mods.rule('battle.deployPosition',this.g,[unit.x,unit.y],{
        battle:this, unit, side, officer:side.o, faction:side.faction, preview,
      });
      if (Array.isArray(point) && Number.isInteger(point[0]) && Number.isInteger(point[1]) &&
          this.passable(unit,point[0],point[1])) [unit.x,unit.y] = point;
    }
    if (preview) return;
    if (opening) {
      for (const unit of this.units) {
        const info=troopInfo(unit.troop);
        if (!Array.isArray(info?.abilities)) continue;
        for (const ability of info.abilities) {
          const {id,...options}=typeof ability==='string'?{id:ability}:ability??{};
          if (!id) continue;
          const key=mods.definition('effects',info.owner+'/'+id) ? info.owner+'/'+id : id;
          this.addEffect(key,{permanent:options.duration==null,source:unit.troop,...options,unit});
        }
      }
      mods.emit('battle.deployed', this.g, { battle:this, round:this.round });
    }
    this.buildQueue();
  }
  get live() { return this.units.filter((u) => !u.dead && !u.out); }
  at(x, y) {
    for (const u of this.units) if (u.x === x && u.y === y && !u.dead && !u.out) return u;
  }
  gen(s) { return this.units.find((u) => u.side === s && u.kind === 'gen'); }
  // The men a side still has: a squad that left the board keeps its men, for the end of the battle and the HUD.
  troops(s) { return this.units.filter((u) => u.side === s && u.kind !== 'gen' && !u.dead).reduce((a, u) => a + u.hp, 0); }
  // The men on the board, all the AI's odds read (D32A skips a squad that has left; devblog #99, 2026-11-03).
  fielded(s) { return this.live.filter((u) => u.side === s && u.kind !== 'gen').reduce((a, u) => a + u.hp, 0); }
  inside(x, y) { return x >= 0 && y >= 0 && x < GW && y < GH; }
  // Where a unit faces, [dx, dy] (the high nibble of the original's $05C2): set by each step it marches (A5BD → AA0F) and
  // kept; a blow or a shot turns it for the stroke alone and the original writes the old byte back (A667 / A76C). 爆炎 flies
  // this way, and the AI weighs it by this way (D87, Angurvadel@bilibili).
  faceOf(u) { return u.face ?? (u.side === 'a' ? [1, 0] : [-1, 0]); }
  // 爆炎's landing: two cells along the general's facing (B25B, 32 px). Off the board the flight ends early at B440 and
  // nothing bursts, so null.
  blastAt(s) { const gu = this.gen(s), [dx, dy] = this.faceOf(gu), x = gu.x + 2 * dx, y = gu.y + 2 * dy; return this.inside(x, y) ? [x, y] : null; }
  passable(u, x, y) {
    if (!this.inside(x, y)) return false;
    const terrain = this.map[y][x];
    const custom = u.troop !== u.kind && u.troop ? troopInfo(u.troop) : null;
    const ok = (custom?.terrain ?? PASS[this.side[u.side].o.army]).includes(terrain);
    if (!mods.has('unit.canMove')) return ok && !this.at(x, y);
    return !this.at(x, y) && mods.rule('unit.canMove', this.g, ok, { battle:this, unit:u, x, y, terrain });
  }

  actionCount(u) {
    const count = troopInfo(u.troop)?.actions ?? (u.kind === 'cav' || u.kind === 'gen' ? 2 : 1);
    if (!mods.has('unit.actionCount')) return count;
    return Math.floor(mods.modify('unit.actionCount', this.g, count, { battle:this, unit:u },this.side[u.side].id));
  }
  actionState(unit) { return actionState(this,unit); }
  grantAction(unit, options) { return grantAction(this,unit,options); }
  // Round cadence (S06): by type, attacker slots then defender, cavalry/generals act twice.
  buildQueue() {
    // Deployment and the AI's opening tactics may already have awarded actions.
    this.queue = this.pendingActions?.length ? this.pendingActions.map(a => a.unit).reverse() : [];
    this.extraAction = this.actingUnit = null;
    const track = mods.has('troops') || mods.has('unit.*') || mods.has('ai.battleAction')
      || mods.has('battle.*') || mods.has('controller');
    this.actionRecords = track ? new Map() : null;
    for (const kind of KINDS) for (const s of ['a', 'd']) for (const u of this.units.filter((x) => x.side === s && x.kind === kind).sort((a, b) => a.idx - b.idx)) {
      const count = this.actionCount(u);
      const n = this.actionRecords ? prepareActions(this,u,count) : count;
      for (let k = 0; k < n; k++) this.queue.push(u);
    }
  }
  // AI command schedule (2.8): rounds 1–4 [gen wait, cav rnd, arc rnd, inf advance], then [rnd, adv, adv, adv].
  aiCommands(s) {
    this.defaultOrders(s);
    if (!mods.has('ai.battleOrders')) return;
    const S = this.side[s];
    const orders = mods.rule('ai.battleOrders',this.g,{ ...S.cmd },{
      battle:this, side:s, officer:S.o, round:this.round, units:this.live.filter(u => u.side === s),
    });
    for (const k of KINDS) if (orders?.[k] === 'rnd' || Object.hasOwn(COMMANDS,orders?.[k])) S.cmd[k] = orders[k];
  }
  defaultOrders(s) {
    const S = this.side[s], army = S.o.army, t = this.terrain, early = this.round <= 4;
    if (S.withdraw) { for (const k of KINDS) S.cmd[k] = 'retreat'; return; }
    if (this.castleDef) {
      if (s === 'a') { S.cmd.gen = early ? 'wait' : 'advance'; S.cmd.cav = S.cmd.arc = S.cmd.inf = 'advance'; }
      else {
        for (const k of KINDS) S.cmd[k] = 'wait';
        if (this.round > 6) S.cmd.cav = 'advance';
        if (!this.live.some((u) => u.side === 'a' && u.kind !== 'gen' && u.x < 8)) S.cmd.arc = 'advance';
      }
      return;
    }
    if ((army === 'mountain' && t === 4) || (army === 'water' && t === 3)) { Object.assign(S.cmd, early ? { gen: 'wait', cav: 'advance', arc: 'advance', inf: 'advance' } : { gen: 'rnd', cav: 'advance', arc: 'advance', inf: 'advance' }); return; }
    Object.assign(S.cmd, early ? { gen: 'wait', cav: 'rnd', arc: 'rnd', inf: 'advance' } : { gen: 'rnd', cav: 'advance', arc: 'advance', inf: 'advance' });
  }

  // One event per call; null when the battle is over.
  step(controlled = false) {
    if (this.over) return null;
    // Formation previews redeploy repeatedly. Only the live loop starts a round.
    if (this.startedRound !== this.round) {
      this.startedRound = this.round;
      mods.emit('battle.roundStart', this.g, { battle:this, round:this.round });
    }
    if (this.duel) return null; // UI resolves it, then calls resolveDuel()
    // Queued events go out first: an AI 挑发 arrives as its {ask} event, which the UI answers once via
    // answerTaunt(); only if nobody consumed it does the battle block on the pending challenge.
    if (this.events?.length) return this.events.shift();
    if (this.awaitTaunt) return null;
    if (!this.queue.length) return this.endRound();
    const u = this.queue.shift();
    // Keep the selected bonus with the current unit until performed or paused.
    const bonus = this.pendingActions?.at(-1);
    this.extraAction = bonus?.unit === u ? this.pendingActions.pop() : null;
    if (u.dead || u.out) {
      this.extraAction = null;
      return this.step(controlled);
    }
    this.actingUnit = u;
    const followUp = this.extraAction?.followUp;
    let event;
    // Resolve each shot in its own slot, after the preceding hit and any
    // counter. A surviving target stays locked even if the controller changes.
    if (followUp && !followUp.dead) {
      event = this.performChoice(u,{type:'attack',target:followUp});
    } else if (followUp && !this.getAvailableTargets(u).length) {
      event = this.wait(u);
    } else if (controlled && this.isHuman(u.side) && !(u.kind === 'gen' && this.side[u.side].brokeOff)) {
      this.currentUnit = u;
      return { type:'control', u };
    } else event = this.act(u);
    this.actingUnit = this.extraAction = null;
    return event;
  }
  // The HP a side's general must fall under to be taken (S19, by difficulty); null when he never surrenders.
  // The original (D067) only rolls for a side the computer runs ($0562/$0563 = 3): the general the player
  // commands is never taken by encirclement, even with 委任 on, as that only hands his orders to the AI
  // (feedback D213, 2026-12-12).
  captureGate(s) { return this.isHuman(s) || this.side[s].o.loyalty === 100 ? null : [45, 40, 30][this.g.level]; }
  closeRound(partial = false) {
    if (this.closedRound === this.round) return;
    this.closedRound = this.round;
    mods.emit('battle.roundEnd', this.g, { battle:this, round:this.round, partial });
  }
  endRound() {
    const ev = { type: 'round', round: this.round };
    // capture (S19): computer side only, from round 4, HP below the difficulty gate, ≥2 adjacent enemies, loyalty ≠100
    if (this.round >= 4) for (const s of ['a', 'd']) {
      const gu = this.gen(s), S = this.side[s];
      if (gu.dead || gu.out) continue;
      const adj = this.adjEnemies(gu).length, capT = this.captureGate(s), capP = [55, 50, 30][this.g.level];
      if (capT != null && S.hp < capT && adj >= 2 && this.r(100) < mods.modify('battle.captureChance',this.g,capP,{battle:this,side:S,officer:S.o})) { gu.dead = true; S.fate = 'captured'; this.over = { why: 'capture', side: s }; this.closeRound(); return { type: 'capture', u: gu }; }
    }
    // AI withdrawal (D32A/D067): troops <200 and enemy > own+400, from round 4, 30/40/45%.
    for (const s of ['a', 'd']) {
      if (this.isHuman(s) || this.side[s].withdraw || this.round < 4) continue;
      const mine = this.fielded(s), foe = this.fielded(s === 'a' ? 'd' : 'a');
      if (mine < 200 && foe > mine + 400 && this.r(100) < [30, 40, 45][this.g.level]) { this.side[s].withdraw = true; ev.withdraw = s; }
    }
    this.closeRound();
    tickEffects(this);
    // effect counters tick down at the round end; 士气 restores F when it lapses
    for (const S of Object.values(this.side)) for (const [k, v] of Object.entries(S.fx)) {
      if (v > 0) S.fx[k] = v - 1;
      if (k === 'morale' && S.fx[k] === 0 && S.baseF != null) { S.F = S.baseF; S.baseF = null; }
      if (v===1) effectEvent(this,{id:k,source:'tactic',remaining:0,side:S.key},'expired');
    }
    this.round++;
    if (this.round > 30) { this.over = { why: 'time' }; return ev; }
    this.turnAwards = null;
    for (const s of ['a', 'd']) { if (!this.isHuman(s)) { this.aiCommands(s); this.aiTactic(s); } }
    this.buildQueue();
    return ev;
  }
  cmdOf(u) {
    let c = this.side[u.side].cmd[u.kind];
    if (c === 'rnd') c = this.r(256) & 1 ? 'advance' : 'wait';
    return c;
  }
  adjEnemies(u) { return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => this.at(u.x + dx, u.y + dy)).filter((e) => e && e.side !== u.side); }

  act(u) {
    const S = this.side[u.side], cmd = this.cmdOf(u), foeGen = this.gen(u.side === 'a' ? 'd' : 'a');
    // general contact with the enemy general starts a duel (S19/A61D)
    // A general who broke off a duel gets his own next action to fall back before contact with him starts
    // another (otherwise the foe's next step re-enters the duel at once). Only that: a general under 退却 orders,
    // the AI's withdrawal among them, or one who is bound or boxed in once his action has passed, can be met
    // again, as in the original, where only the mover's own 退却 skips the contact (feedback R02, 2026-11-02).
    if (u.kind === 'gen') S.brokeOff = false;
    const fleeing = !!this.side[foeGen.side].brokeOff;
    if (mods.has('ai.battleAction') && cmd !== 'retreat') {
      const action = mods.rule('ai.battleAction',this.g,undefined,{
        battle:this, unit:u, round:this.round, cmd, remaining:this.actionState(u),
        moves:this.getAvailableMoves(u), attacks:this.getAvailableTargets(u),
      });
      if (action && !(fleeing && u.kind === 'gen' && action.target === foeGen)) return this.performChoice(u,action);
    }
    if (u.kind === 'gen' && !foeGen.dead && !foeGen.out && Math.abs(u.x - foeGen.x) + Math.abs(u.y - foeGen.y) === 1 && cmd !== 'retreat' && !fleeing && available(this,u,'melee')) return this.strike(u,foeGen,false);
    if (cmd !== 'retreat') {
      const t = this.pickTarget(u, cmd);
      if (t) return this.strike(u, t.unit, t.ranged);
    }
    if (cmd === 'wait' || !available(this,u,'move')) return { type: 'idle', u };
    // 咒缚 blocks the bound general's movement only (S15)
    if (u.kind === 'gen' && this.side[u.side === 'a' ? 'd' : 'a'].fx.bind > 0) return { type: 'idle', u, bound: true };
    const tx = cmd === 'retreat' ? (u.side === 'a' ? -1 : GW) : foeGen.x, ty = cmd === 'retreat' ? u.y : foeGen.y;
    return this.move(u, tx, ty, cmd === 'retreat');
  }
  // Enumerating choices must never roll dice or advance the action queue.
  getCurrentUnit() { return this.currentUnit ?? null; }
  getAvailableMoves(u) {
    if (!available(this,u,'move')) return [];
    if (u.kind === 'gen' && this.side[u.side].foe.fx.bind > 0) return [];
    return [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy]) => [u.x + dx, u.y + dy])
      .filter(([x,y]) => this.passable(u, x, y));
  }
  xbowBonus(u) {
    return (this.side[u.side].fx.xbow > 0 ? 2 : 0) + passiveStrength(this, 'xbow', u);
  }
  getAvailableTargets(u) {
    const melee = available(this,u,'melee') ? this.adjEnemies(u).map(unit => ({ unit, ranged:false })) : [];
    const targets = available(this,u,'ranged') ? melee.concat(this.rangedTargets(u)) : melee;
    const slot = this.actingUnit ? this.extraAction : this.pendingActions?.at(-1);
    const lock = slot?.unit === u ? slot.followUp : null;
    return lock && !lock.dead ? targets.filter(t => t.unit === lock) : targets;
  }
  attackRange(u) {
    const base = troopInfo(u.troop)?.range ?? (u.kind === 'arc' ? 4 : 1);
    const range = base + (u.kind === 'arc' ? this.xbowBonus(u) : 0);
    return mods.has('unit.attackRange') ? Math.max(1, Math.floor(mods.modify('unit.attackRange', this.g, range, { battle:this, unit:u },this.side[u.side].id))) : range;
  }
  rangedTargets(u, range = this.attackRange(u), first = false, skipGen = false) {
    return rangedTargets(this,u,range,first,skipGen);
  }
  attackRay(u, toward) { return attackRay(this,u,toward); }
  attackTargets(u, target, ranged = Math.abs(target.x-u.x) + Math.abs(target.y-u.y) > 1) {
    return attackTargets(this,u,target,ranged);
  }
  wait(u) { return { type:'idle', u }; }
  cancelChoice() {
    if (!this.currentUnit) return;
    if (this.extraAction) this.pendingActions.push(this.extraAction);
    this.queue.unshift(this.currentUnit);
    this.currentUnit = this.actingUnit = this.extraAction = null;
  }
  perform(action) {
    const u = this.currentUnit;
    this.currentUnit = null;
    const event = this.performChoice(u,action);
    this.actingUnit = this.extraAction = null;
    return event;
  }
  strike(u, target, ranged) {
    spend(this,u,ranged ? 'ranged' : 'melee',target);
    if (!ranged && u.kind === 'gen' && target.kind === 'gen') return this.startDuel(u.side);
    return this.attack(u,target,ranged);
  }
  performChoice(u, action) {
    if (!u || !action || u.dead || u.out) return this.wait(u);
    if (action.type === 'move' && this.getAvailableMoves(u).some(([x,y]) => x === action.x && y === action.y))
      return this.move(u, action.x, action.y, false);
    if (action.type === 'attack') {
      const target = this.getAvailableTargets(u).find(t => t.unit === action.target);
      if (target) return this.strike(u,target.unit,target.ranged);
    }
    return this.wait(u);
  }
  pickTarget(u, cmd) {
    const skipGen = cmd === 'surround';
    const range = this.attackRange(u);
    if (range > 1 && available(this,u,'ranged')) {
      const shot = this.rangedTargets(u, range, true, skipGen)[0];
      if (shot) return shot;
    }
    if (!available(this,u,'melee')) return null;
    const axes = this.r(2) ? [[1, 0], [0, 1]] : [[0, 1], [1, 0]], sg = this.r(2) ? 1 : -1;
    for (const [dx, dy] of [[axes[0][0] * sg, axes[0][1] * sg], [-axes[0][0] * sg, -axes[0][1] * sg], [axes[1][0] * sg, axes[1][1] * sg], [-axes[1][0] * sg, -axes[1][1] * sg]]) {
      const e = this.at(u.x + dx, u.y + dy);
      if (e && e.side !== u.side && !(skipGen && e.kind === 'gen') && !(u.kind === 'gen' && e.kind === 'gen')) return { unit: e, ranged: false };
    }
    return null;
  }
  // A squad's share at deployment includes any remainder and troops above 1000.
  // Only the survivors in result() are written back to the campaign.
  recoverTroops(unit, amount, source) {
    if (!unit || unit.kind === 'gen' || unit.dead || unit.out || unit.hp <= 0 ||
        !this.units.includes(unit) || !Number.isFinite(amount) || this.preview || this.reportedEnd ||
        (this.over && this.finishingSide !== unit.side)) return 0;
    const before = unit.hp, gain = Math.min(Math.floor(amount), unit.startHp - before);
    if (!(gain > 0)) return 0;
    unit.hp += gain;
    const side = this.side[unit.side];
    if (this.recoveryEvent) (this.recoveryEvent.recoveries ??= []).push({unit,gain});
    mods.emit('unit.troopsRecovered',this.g,{battle:this,round:this.round,side,unit,officer:side.o,before,gain,source});
    return gain;
  }
  recoverHp(s, amount, source) {
    const side = this.side[s], unit = this.gen(s);
    if (!side || !unit || this.preview || this.reportedEnd || (this.over && this.finishingSide !== s) ||
        unit.dead || unit.out || !Number.isFinite(amount)) return 0;
    const before = side.hp;
    const gain = Math.max(0, Math.min(Math.floor(amount), maxHp(side.o,side.id,this.g) - before));
    if (gain) {
      unit.hp = side.hp = before + gain;
      mods.emit('battle.hpRecovered',this.g,{battle:this,side,unit,officer:side.o,before,gain,source,round:this.round});
    }
    return gain;
  }
  attack(u, t, ranged, counter = false) {
    const hooks = mods.has('unit.*') || mods.has('battle.damage');
    // Resolve a single projection before casualties open new lines of sight.
    // Extra hits never enter strike(), spend an action or project another area.
    const targets = hooks && !counter && mods.has('unit.attackTargets') && this.attackTargets(u,t,ranged);
    const ev = this.#hit(u,t,ranged,counter,hooks,t,1);
    if (!hooks || counter) return ev;
    if (targets && !ev.miss) {
      for (let i=1; i<targets.length && !this.over && !u.dead && !u.out; i++) {
        const {unit,scale} = targets[i];
        if (unit.dead || unit.out) continue;
        const hit = this.#hit(u,unit,ranged,false,hooks,t,scale);
        (ev.secondaryHits ??= []).push(hit);
      }
    }
    // Only the primary melee defender can respond, after all targets resolve.
    if (!ranged && mods.has('unit.counterAttack') && !this.over &&
        !t.dead && !t.out && !u.dead && !u.out && Math.abs(t.x-u.x)+Math.abs(t.y-u.y) === 1 &&
        mods.rule('unit.counterAttack',this.g,false,{
          battle:this, unit:t, target:u, event:ev, hit:!ev.miss, damage:ev.dmg, critical:!!ev.critical, round:this.round,
        })) {
      ev.counter = this.attack(t,u,false,true);
    }
    return ev;
  }
  #hit(u, t, ranged, counter, hooks, primaryTarget, scale) {
    const S = this.side[u.side], T = this.side[t.side], secondary = t !== primaryTarget;
    const detail = hooks && {battle:this,attacker:u,target:t,ranged,counter,officer:S.o,targetOfficerId:T.id,
      primaryTarget,secondary,scale};
    if (hooks) mods.emit('unit.beforeAttack',this.g,detail);
    let F = S.F + passiveStrength(this, 'morale', u);
    const flames = u.kind === 'arc' && ranged ? (S.fx.fire > 0 ? 1 : 0) + passiveStrength(this, 'fire', u) : 0;
    const fire = flames > 0;
    if (u.kind === 'arc') {
      F = Math.floor(((ranged ? 70 : 60) * F) / 100);
      if (fire) F = Math.min(100, F + Math.floor(flames * this.r(10)));
    }
    if (hooks && mods.has('unit.basePower'))
      F = Math.max(0,Math.floor(mods.modify('unit.basePower',this.g,F,detail,S.id)));
    const H = u.kind === 'gen' ? S.hp : u.hp;
    let D = Math.floor(((F + (u.kind === 'gen' ? S.eq.atk : 0)) * B(H)) / 100);
    if (t.kind === 'cav') D = Math.floor(D / 2) + Math.floor(D / 4);
    if (t.kind === 'gen') D = Math.max(0, Math.floor(D / 2) - T.eq.def);
    if (hooks || mods.has('troops')) D = troopDamage(D, u, t, this, ranged, detail);
    let hit = true, critical = false;
    if (hooks) {
      D = mods.modify('battle.damage',this.g,D,detail,S.id);
      if (secondary) D = mods.modify('unit.secondaryDamage',this.g,D*scale,detail,S.id);
      // A certain result must not consume the next draw.
      const roll = chance => chance>=100 || (chance>0 && this.r(100)<chance);
      hit = roll(mods.modify('unit.hitChance',this.g,100,detail));
      critical = hit && roll(mods.modify('unit.criticalChance',this.g,0,detail));
    }
    D = hit ? Math.max(0, Math.floor(D)) : 0;
    if (critical) D=Math.max(0,Math.floor(mods.modify('unit.criticalDamage',this.g,D*2,detail)));
    const before = t.kind === 'gen' ? T.hp : t.hp, dealt = Math.min(before, D);
    if (t.kind === 'gen') { T.hp -= dealt; t.hp = T.hp; } else t.hp -= dealt;
    if (hit) addExp(this.g, S.id, Math.floor((t.hp <= 0 && !ranged && !secondary ? D : dealt) / 2));
    const ev = { type: 'attack', u, t, dmg: dealt, ranged, fire, kill: false };
    if ((t.kind === 'gen' ? T.hp : t.hp) <= 0) {
      t.dead = true; ev.kill = true;
      if (t.kind === 'gen') { const how = this.fell(t.side); if (how !== 'dead') { ev.kill = false; ev.spared = how; } }
    }
    if (!hooks) return ev;
    if (secondary) Object.assign(ev,{secondary,primaryTarget,scale});
    if (counter) ev.isCounter = true;
    if (!hit) ev.miss=true;
    if (critical) ev.critical=true;
    Object.assign(detail,{event:ev,damage:dealt,hit,critical,source:fire?'fire':ranged?'ranged':'melee'});
    const previousEvent = this.recoveryEvent;
    this.recoveryEvent = ev;
    mods.emit('unit.attack',this.g,detail);
    // A final hit already set the loser's fate. Its attacker still resolves
    // on-hit healing before the first read of the battle result.
    if (this.over) this.finishingSide = u.side;
    mods.emit('unit.afterAttack',this.g,detail);
    if (this.over) this.finishingSide = null;
    if (ev.kill) mods.emit('unit.killed',this.g,detail);
    this.recoveryEvent = previousEvent;
    return ev;
  }
  // Axis-greedy step with one alternate try (S07).
  move(u, tx, ty, retreat) {
    const dx = tx - u.x, dy = ty - u.y, rs = () => (this.r(2) ? 1 : -1);
    let horizFirst;
    if (u.kind === 'cav' && Math.abs(dx) >= 2) horizFirst = true;
    else if (u.kind === 'arc' && Math.abs(dy) >= 2) horizFirst = false;
    else horizFirst = Math.abs(dx) === Math.abs(dy) ? !!this.r(2) : Math.abs(dx) > Math.abs(dy);
    const h = [Math.sign(dx) || rs(), 0], v = [0, Math.sign(dy) || rs()];
    for (const [sx, sy] of horizFirst ? [h, v] : [v, h]) {
      if (!sx && !sy) continue;
      const nx = u.x + sx, ny = u.y + sy;
      if (retreat && (nx < 0 || nx >= GW)) {
        spend(this,u,'move');
        u.out = true; const ev = { type: 'exit', u, from: [u.x, u.y] };
        if (u.kind === 'gen') { this.side[u.side].fate = 'retreat'; this.over = { why: 'retreat', side: u.side }; ev.pursuit = this.pursue(u.side); }
        mods.emit('unit.retreat',this.g,{battle:this,unit:u,event:ev});
        return ev;
      }
      if (this.passable(u, nx, ny)) {
        spend(this,u,'move');
        const from = [u.x, u.y]; u.x = nx; u.y = ny; u.face = [sx, sy];
        const event = { type:'move', u, from, to:[nx, ny] };
        mods.emit('unit.move', this.g, { battle:this, event });
        return event;
      }
    }
    return { type: 'idle', u };
  }

  // null distinguishes an empty native battle from a ruleset with its own storage.
  get effectRecords() { return this.modEffects ?? null; }
  addEffect(id, options) { return addEffect(this,id,options); }
  removeEffect(id, target) { return removeEffect(this,id,target); }
  hasEffect(id, target) { return this.getEffectStacks(id,target) > 0; }
  getEffectStacks(id, target) { return effectValue(this,id,target); }
  getEffectStrength(id, target) { return effectValue(this,id,target,'strength'); }
  getEffectCooldown(id, target) { return effectCooldown(this,id,target); }

  // ---------- Tactics (S14–S18; AI order 2.8) ----------
  // The original lets no tactic through while one of the side's own runs (AAF0), and aiTactic keeps to that by asking
  // without an id. The player's 爆炎, an instant blow with no duration, may be thrown over a running effect (devblog #131).
  canTactic(s, id) { const S = this.side[s]; return (id === 'blast' || !Object.values(S.fx).some((v) => v > 0)) && !S.usedThisRound; }
  tacticValue(name, base, s, id, ai) {
    if (!mods.has(name)) return base;
    const side = this.side[s];
    return Math.max(0, Math.floor(mods.modify(name, this.g, base, {
      battle:this, round:this.round, side, officer:side.o, id, ai,
    })));
  }
  tacticCost(s, id, ai = false) {
    const T = TACTICS.find(t => t.id === id);
    return T ? this.tacticValue('battle.tacticCost', T.cost, s, id, ai) : Infinity;
  }
  tacticDuration(s, id, ai = false) {
    return DURATION[id] ? this.tacticValue('battle.tacticDuration', DURATION[id], s, id, ai) : 0;
  }
  tactic(s, id, ai = false) {
    const cost = this.tacticCost(s, id, ai);
    const S = this.side[s], F = S.foe, T = TACTICS.find((t) => t.id === id), r = this.r;
    if (!T || S.tp < cost || !this.canTactic(s, id)) return { type: 'tactic', side: s, id, ok: false, msg: t('tacticalcore.cannot_use') };
    const duration = this.tacticDuration(s, id, ai);
    S.tp -= cost;
    const ev = { type: 'tactic', side: s, id, name: T.name, ok: true };
    switch (id) {
      case 'bind': ev.ok = !!(r(256) & 1); if (ev.ok) S.fx.bind = duration; break;
      case 'xbow':
      case 'fire': S.fx[id] = duration; break;
      case 'morale':
        if (duration) {
          S.fx.morale = duration; S.baseF = S.F;
          S.F += mods.modify('battle.morale', this.g, 5 + r(5), { battle:this, side:S, officer:S.o });
        }
        break;
      case 'taunt': {
        if (!ai && s === 'a' && this.castleDef) { ev.ok = false; break; }
        const p = 32 + 2 * Math.max(0, S.o.level - F.o.level) - Math.floor(stat(this.g,F.o,'int') / 10);
        ev.ok = !(s === 'a' && this.castleDef) && r(100) < p;
        if (ai && this.isHuman(F.key)) {
          ev.ask = ev.ok;
          if (ev.ok) this.awaitTaunt = s;
        } else if (ev.ok) { ev.duel = true; Object.assign(ev, this.startDuel(s)); }
        break;
      }
      case 'blast': {
        // off the board (ev.center null) the points are spent and nothing bursts, as in the original; the player's console
        // warns of it first (tacticalhud.js)
        const at = this.blastAt(s), gu = this.gen(s), [fx, fy] = this.faceOf(gu);
        ev.center = at; ev.toward = [fx, fy]; ev.hits = [];
        const [cx, cy] = at ?? [NaN, NaN];
        for (const e of at ? this.live.filter((e) => e.side !== s && Math.abs(e.x - cx) <= 1 && Math.abs(e.y - cy) <= 1) : []) {
          const d = Math.max(0, stat(this.g,S.o,'int') - r(10) - 2) + 1, dmg = e.kind === 'gen' ? Math.floor(d / 2) : e.kind === 'cav' ? 2 * Math.floor(d / 3) : d;
          const before=e.hp;
          if (e.kind === 'gen') { F.hp = Math.max(0, F.hp - dmg); e.hp = F.hp; if (!F.hp) this.fell(e.side); }
          else { e.hp = Math.max(0, e.hp - dmg); if (!e.hp) e.dead = true; }
          addExp(this.g, S.id, Math.floor(dmg / 2)); ev.hits.push({ u: e, dmg });
          if (e.dead && (e.kind!=='gen' || F.fate==='dead'))
            mods.emit('unit.killed',this.g,{battle:this,attacker:gu,target:e,source:'blast',damage:before-e.hp});
        }
        break;
      }
    }
    if (ev.ok && duration) effectEvent(this,{id,side:s,source:'tactic',remaining:duration,stacks:1},'applied');
    mods.emit('battle.tacticUsed', this.g, {
      battle:this, round:this.round, side:S, officer:S.o, id, ai, cost,
      duration:ev.ok ? duration : 0, success:ev.ok, event:ev,
    });
    return ev;
  }
  // What works on side s this round, for the views' badges: the foe's 咒缚 on its general (the counter is kept on the caster,
  // act() reads it from there), its own 强弩 / 火矢 on its archers and 士气向上 on every unit. n: rounds left, this one included.
  // An AI cast is settled at the round's end and told later, by its queued event (aiTactic → this.events): until that event has
  // gone out its effect is not listed, so no badge gives a 咒缚's roll away before its banner.
  untold(s, id) { return !!this.events?.some((e) => e.type === 'tactic' && e.side === s && e.id === id); }
  effects(s) {
    const S = this.side[s], F = S.foe, out = [];
    if (F.fx.bind > 0 && !this.untold(F.key, 'bind')) out.push({ id: 'bind', n: F.fx.bind, on: 'gen', bad: true });
    for (const [id, on] of [['xbow', 'arc'], ['fire', 'arc'], ['morale', 'all']]) if (S.fx[id] > 0 && !this.untold(s, id)) out.push({ id, n: S.fx[id], on });
    if (this.modEffects) appendBadges(this,s,out);
    return out;
  }
  aiTactic(s) {
    const S = this.side[s], F = S.foe, r = this.r, gu = this.gen(s);
    if (!this.canTactic(s) || gu.dead || gu.out) return;
    const foeUnits = this.live.filter((e) => e.side !== s);
    const tryT = (id, p) => {
      const cost = this.tacticCost(s, id, true);
      if (S.tp < cost || r(100) >= p) return false;
      (this.events ||= []).push(this.tactic(s, id, true)); return true;
    };
    if (mods.has('ai.battleTactic')) {
      const selected=mods.rule('ai.battleTactic',this.g,undefined,{
        battle:this,side:s,round:this.round,officer:S.o,units:this.live.filter(u=>u.side===s),enemies:foeUnits,
      });
      // Two mod-proposed taunts in the same round share the first pending duel.
      if (selected===null || (selected==='taunt' && (this.duel || this.awaitTaunt))) return;
      if (TACTICS.some(row=>row.id===selected) && S.tp>=this.tacticCost(s,selected,true)) {
        (this.events ||= []).push(this.tactic(s,selected,true));
        return;
      }
    }
    // 爆炎: the foes in the nine cells one to three ahead of the general, three wide (the original's tables at D4AA, by his
    // facing). The original's tables for up and down are swapped: facing up it counts the nine cells below him, and the
    // bomb still flies up (B25B). Kept as found (tools/replay_skirmish_blast_facing_probes.py).
    const [fx, fy] = this.faceOf(gu), [cx, cy] = fy ? [fx, -fy] : [fx, fy];
    const n = foeUnits.filter((e) => {
      const ahead = cx ? (e.x - gu.x) * cx : (e.y - gu.y) * cy, side = cx ? e.y - gu.y : e.x - gu.x;
      return ahead >= 1 && ahead <= 3 && Math.abs(side) <= 1;
    }).length;
    if (n >= 2 && tryT('blast', n === 2 ? 40 : n === 3 ? 70 : 100)) return;
    const archers = this.live.filter((u) => u.side === s && u.kind === 'arc');
    const ordinary = S.fx.xbow > 0 ? 6 : 4;
    let shots = 0;
    for (const a of archers) {
      const range = this.attackRange(a);
      if (range !== ordinary) { shots += this.rangedTargets(a,range).length; continue; }
      // Keep the original three-ray estimate for every unchanged archer.
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0]]) for (let d = 2; d <= 4; d++) {
        if (foeUnits.some((e) => e.x === a.x + dx * d && e.y === a.y + dy * d)) shots++;
      }
    }
    if (shots >= 2 && tryT('fire', shots === 2 ? 40 : shots === 3 ? 70 : 100)) return;
    if (tryT('morale', 20)) return;
    if (archers.length && tryT('xbow', [0, 0, 48, 80, 128][Math.min(archers.length, 4)])) return;
    if (S.eq.atk >= F.eq.atk && S.hp >= F.hp && tryT('taunt', 40)) return;
    if (this.fielded(s === 'a' ? 'd' : 'a') < 200 && this.fielded(s) > this.fielded(s === 'a' ? 'd' : 'a') + 400) tryT('bind', 50);
  }

  // ---------- Duel bridge (CA3F/CD69/CDCF) ----------
  startDuel(starter) {
    const duel = new Duel(this.side, this.r, this.g, this.human);
    this.duel = duel; this.duels = (this.duels || 0) + 1;
    mods.emit('duel.start', this.g, { battle:this, duel, starter });
    return { type: 'duel', duel, starter };
  }
  // After the UI (or autoDuel) finished: apply the outcome.
  resolveDuel() {
    const d = this.duel; if (!d) return null;
    this.duel = null;
    const res = d.result || {};
    for (const s of ['a', 'd']) this.gen(s).hp = this.side[s].hp;
    if (res.dead != null) {
      const id = res.dead, how = this.fell(this.side.a.id === id ? 'a' : 'd');
      if (how === 'captured') { res.dead = null; res.captured = id; }
      else { const eq = duelLoot(this.g, res.winner, id, this.r); if (eq != null) res.loot = { id: res.winner, eq }; }
    } else if (res.defected != null) { // 说得 结果 4: he leaves the 白兵 to change side on the war map (Field.applySkirmish)
      const s = this.side.a.id === res.defected ? 'a' : 'd'; this.gen(s).dead = true; this.side[s].fate = 'defected'; this.over = { why: 'defect', side: s };
    } else if (res.surrendered != null) { const s = this.side.a.id === res.surrendered ? 'a' : 'd'; this.gen(s).dead = true; this.side[s].fate = 'captured'; this.over = { why: 'capture', side: s }; }
    else if (res.endSkirmish) this.over = { why: 'parley' };
    // A retreat and 说得's 结果 2 both leave result code 1 on the general who goes: his order turns to 退却, and he gets his
    // own next action to fall back before contact with him starts another duel (else the next step re-enters it at once).
    else if ((res.retreated ?? res.withdrew) != null) { const id = res.retreated ?? res.withdrew, s = this.side.a.id === id ? 'a' : 'd'; this.side[s].cmd.gen = 'retreat'; this.side[s].brokeOff = true; }
    mods.emit('duel.end', this.g, { battle:this, result:res,officerId:res.winner });
    return { type: 'duelEnd', res };
  }
  autoDuel() { const d = this.duel; for (let t; (t = d.next()); ) d.act(t, d.aiCommand(t)); return this.resolveDuel(); }

  // Our general at 0 HP: slain, or under 武将不战死 taken (a ruler too), and the 白兵 ends.
  fell(s) {
    const S = this.side[s], gu = this.gen(s), how = spared(this.g, S.id) || 'dead';
    gu.dead = true;
    S.fate = how; S.spared = how !== 'dead';
    this.over = { why: how === 'dead' ? 'dead' : 'capture', side: s };
    return how;
  }
  // 追击 (bank14 $A407–$A4F6): once a general has left over his edge, U(100) < 32 lets him get away untouched;
  // otherwise he takes 5+U(10), HP clamped at 0, and at 0 his 退却 becomes a death (武将不战死 as fell() rules).
  // No distance, troop, equipment or side test: both sides, AI or player, run the same draw, once per exit.
  // docs/原版白兵撤退追击逻辑与修复交接_2026-11-07.md.
  pursue(s) {
    const S = this.side[s], gu = this.gen(s);
    if (this.r(100) < mods.modify('battle.escapeChance',this.g,32,{battle:this,side:S,officer:S.o})) return (S.pursuit = { hit: false, dmg: 0 });
    const rolled = 5 + this.r(10), dmg = Math.min(S.hp, rolled);
    S.hp -= dmg; gu.hp = S.hp;
    const p = (S.pursuit = { hit: true, dmg, rolled, from: S.hp + dmg });
    if (S.hp <= 0) p.fell = this.fell(s);
    return p;
  }
  answerTaunt(accept) {
    const s = this.awaitTaunt; if (!s) return null; // already answered
    this.awaitTaunt = null;
    return accept ? this.startDuel(s) : { type: 'refuse', side: s };
  }
  // One standing order for every troop type at once (the console's 全军待机 / 全军包围 / 全军撤退).
  commandAll(s, c) { if (!(c in COMMANDS)) throw new Error(`unknown command ${c}`); for (const k of KINDS) this.side[s].cmd[k] = c; }
  // Withdraw everything (player 撤退).
  withdrawAll(s) { this.commandAll(s, 'retreat'); }

  result() {
    const out = (s) => {
      const S = this.side[s];
      const soldiers = this.units.filter((u) => u.side === s && u.kind !== 'gen' && !u.dead).reduce((a, u) => a + u.hp, 0);
      return { soldiers, hp: S.spared ? Math.max(S.hp, SPARED_HP) : S.hp, fate: S.fate === 'retreat' ? null : S.fate || null };
    };
    const res = { a: out('a'), d: out('d'), rounds: this.round, why: this.over?.why, duels: this.duels || 0 };
    res.lossA = this.side.a.start - res.a.soldiers; res.lossD = this.side.d.start - res.d.soldiers;
    // The UI and Field.settle both read the result. Only the first final read notifies MODs.
    if (this.over && !this.reportedEnd) {
      this.reportedEnd = true;
      if (this.startedRound === this.round) this.closeRound(true);
      mods.emit('battle.end', this.g, { battle:this, round:this.closedRound ?? this.round, result:res });
    }
    return res;
  }
  // Run to the end with AI on both sides (AI-only wars and tests).
  runAuto(max = Infinity) {
    if (!this.units.length || this.preview) this.deploy();
    for (const s of ['a', 'd']) { this.aiCommands(s); }
    for (let i = 0; i < max && !this.over; i++) {
      if (this.awaitTaunt) this.answerTaunt(true);
      const ev = this.step();
      if (this.duel) this.autoDuel();
      else if (!ev && !this.over) break;
    }
    if (!this.over) this.over = { why: 'time' };
    return this.result();
  }
});
