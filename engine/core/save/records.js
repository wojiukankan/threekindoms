import { mods } from '../../mod/runtime.js';
import { t } from '../../i18n/i18n.js';
import { nextFactionId } from '../entity/identity.js';
import { NONE, D } from '../game/context.js';
import { SAVE_VERSION } from './version.js';
import { books } from '../rules.js';

// ---------- Save / load (localStorage, numbered slots) ----------
// The original kept a single record; here slots 1–SLOTS each hold a whole game. A record from before slots
// (stored under KEY itself) moves into the first empty slot the first time the slots are read.
// Each slot keeps the record it held before the last write under `:bak`, and a slot that no longer parses or
// checks out (a cut-off write, a hand edit) loads that one instead; restored() tells the game so it can say so.
// g.version is the record's layout: MIGRATIONS[n] lifts a version-n record to n + 1 when it loads, and a record
// written by a newer release is refused rather than misread.
export const SLOTS = 8;
export { SAVE_VERSION };
const MIGRATIONS = {
  // 1 → 2: the data went over to symbols (locales/); an officer's 兵种 is 'plain' / 'mountain' / 'water', no longer 平 / 山 / 水.
  1: (g) => { const A = { '平': 'plain', '山': 'mountain', '水': 'water' }; for (const o of g.officers ?? []) if (o && A[o.army]) o.army = A[o.army]; },
};
// A pack's records live under their own keys (`haou-hd2d-save@<pack>:1` …), so the original's slots never see them; a record
// carries its pack ({ id, version }) and loads while the pack's major version is the same (design §5.3).
import { storageKeys } from './source.js';
export { recordSource, storageKeys } from './source.js';
const majorOf = (v) => Number(String(v ?? '').split('.')[0]);
export const samePack = (g) => (g.pack?.id ?? null) === (D?.pack?.id ?? null) && (!g.pack || majorOf(g.pack.version) === majorOf(D.pack.version));
// Why a record cannot be played with the data in use, for the load screen and the editor (null when it can).
export function packMismatch(g) {
  if (!g || typeof g !== 'object' || samePack(g)) return null;
  if (!g.pack) return t('rules.save_base');
  if (!D?.pack || g.pack.id !== D.pack.id) return t('rules.save_other_pack', { pack: g.pack.id });
  return t('rules.save_pack_version', { pack: g.pack.id, version: g.pack.version, current: D.pack.version });
}
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const read = (k) => { try { return parse(localStorage.getItem(k)); } catch { return null; } };
// Lift a record to the current layout in place (MIGRATIONS in order). Every write goes through it before it stamps
// SAVE_VERSION, so a record read some other way (the editor's 导入 of an exported file) is never stamped current unmigrated.
function lift(g) { g.version ??= 1; while (g.version < SAVE_VERSION) MIGRATIONS[g.version++](g); }
export function upgrade(g) {
  if (!g || typeof g !== 'object') return null;
  try { lift(g); } catch { return null; }
  const ok = g.version === SAVE_VERSION && Number.isInteger(g.year) && Number.isInteger(g.month) && Number.isInteger(g.player)
    && Array.isArray(g.officers) && Array.isArray(g.factions) && Array.isArray(g.cities) && g.cities.length === (D?.cities.length ?? 30) && g.cities.every((c) => Array.isArray(c?.officers))
    && samePack(g);
  if (!ok) return null;
  if (!Number.isInteger(g.turnBooks) || g.turnBooks < 0) {
    g.turnBooks = Math.max(Number.isInteger(g.books) && g.books >= 0 ? g.books : 0, books(g, g.player));
  }
  return g;
}
const fromBak = new WeakSet();
export const restored = (g) => fromBak.has(g);
function migrate(game) {
  const {root:KEY,slot:slotKey}=storageKeys(game);
  try {
    const old = localStorage.getItem(KEY); if (!old) return;
    for (let n = 1; n <= SLOTS; n++) if (!localStorage.getItem(slotKey(n))) { localStorage.setItem(slotKey(n), old); localStorage.removeItem(KEY); return; }
  } catch {}
}
export function save(g, slot = g.slot ?? 1) {
  const {slot:slotKey,backup:bakKey}=storageKeys(g);
  try {
    const k = slotKey(slot), prev = localStorage.getItem(k);
    if (prev && upgrade(parse(prev))) localStorage.setItem(bakKey(slot), prev);
    lift(g); mods.notify('save', g); g.slot = slot; g.savedAt = Date.now(); localStorage.setItem(k, JSON.stringify(g));
    return true;
  } catch { return false; }
}
// The phone's 自动续玩 (engine/app.js): the campaign as it stood when the page went out of sight, kept apart from the eight records
// and the quick one. It is written when the page is hidden and dropped when the page comes back, so it only outlives a page the
// system threw away; continuing from it takes it. It is no record: nothing is spent, and it cannot be loaded a second time.
export function saveAuto(g) { const {auto:AUTO_KEY}=storageKeys(g); try { lift(g); mods.notify('save', g); localStorage.setItem(AUTO_KEY, JSON.stringify({ ...g, savedAt: Date.now() })); return true; } catch { return false; } }
export function loadAuto(game) { const {auto:AUTO_KEY}=storageKeys(game); const g = upgrade(read(AUTO_KEY)); if (g) { registerClones(g); g.auto = true; } return g; }
export function dropAuto(game) { const {auto:AUTO_KEY}=storageKeys(game); try { localStorage.removeItem(AUTO_KEY); } catch {} }
// Why a numbered slot that holds something gives no record (load returns null): another pack's, an older major version, or damaged.
// null for an empty slot. The load and save lists show it, so a record is never taken for an empty place and written over unawares.
export function unreadable(slot,game) {
  migrate(game);
  const {slot:slotKey}=storageKeys(game);
  let raw = null; try { raw = localStorage.getItem(slotKey(slot)); } catch {}
  if (!raw || load(slot,game)) return null;
  const g = parse(raw);
  return packMismatch(g) ?? (Number.isInteger(g?.version) && g.version > SAVE_VERSION ? t('rules.save_newer') : t('rules.save_damaged'));
}
export function load(slot,game) {
  migrate(game);
  const {slot:slotKey,backup:bakKey}=storageKeys(game);
  let raw = null; try { raw = localStorage.getItem(slotKey(slot)); } catch {}
  let g = upgrade(parse(raw));
  if (!g && raw && (g = upgrade(read(bakKey(slot))))) fromBak.add(g); // an empty slot stays empty
  if (g) { g.slot = slot; registerClones(g); }
  return g;
}
// The quick record is separate from the eight numbered records. Its owner identifies a campaign, not a
// ruler or a month: two games started with the same ruler must still ask before replacing one another.
const newQuickId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
// The title and editor immediately dereference the player's ruler and city. A parsed JSON object that
// lacks either is damaged, even if the generic legacy record check accepts its arrays.
function quickUpgrade(g) {
  g = upgrade(g); if (!g) return null;
  const originalOfficers = D?.officers?.filter((o) => o && !o.clone).length;
  if (!originalOfficers || g.officers.length < originalOfficers
    || !Number.isInteger(g.month) || g.month < 0 || g.month >= 12
    || !Number.isInteger(g.level) || !D.rules.income_ab[g.level]
    || !Number.isInteger(g.order) || !(g.realm?.turnOrder ?? D.rules.turn_orders?.[g.order])
    || !Number.isInteger(g.turnIdx) || g.turnIdx < -1 || g.turnIdx >= g.factions.length
    || (g.current != null && (!Number.isInteger(g.current) || !g.factions[g.current]))
    || !Number.isInteger(g.books) || g.books < 0
    || !Array.isArray(g.aiCursor) || g.aiCursor.length < g.factions.length || g.aiCursor.some((i) => !Number.isInteger(i) || i < 0 || i > g.cities.length)) return null;
  const f = g.factions[g.player], ruler = f?.ruler, city = f?.city;
  if (g.clones != null && !Array.isArray(g.clones)) return null;
  const clones = new Set(g.clones ?? []);
  const known = (id) => Number.isInteger(id) && !!g.officers[id] && !!(D?.officers?.[id] || clones.has(id));
  if (!known(ruler) || !Number.isInteger(city) || !g.cities[city]) return null;
  // The HUD, turn loop and editor iterate every officer/faction and dereference each city's roster.
  if (g.officers.some((o, i) => !o || o.id !== i || !known(i))) return null;
  const expected = g.realm?.customFaction === nextFactionId(D.factions)
    ? g.realm.customFaction + 1 : D.factions.length;
  if (g.factions.length !== expected || g.factions.some((fac, i) => !fac || fac.id !== i || !Array.isArray(fac.alliance) || fac.alliance.length < g.factions.length
    || (fac.ruler != null && (!known(fac.ruler) || !Number.isInteger(fac.city) || !g.cities[fac.city])) || (fac.fallen != null && !known(fac.fallen)))) return null;
  if (g.cities.some((c, i) => c.id !== i || !Number.isInteger(c.faction) || (c.faction !== NONE && !g.factions[c.faction]) || c.officers.some((id) => !known(id)))) return null;
  return g;
}
// The raw value is also a change token while an overwrite confirmation is open in another tab.
export function quickToken(game) { const {quick:QUICK_KEY}=storageKeys(game); try { return localStorage.getItem(QUICK_KEY); } catch { return undefined; } }
export function hasQuick(game) { return !!quickToken(game); }
export function saveQuick(g) {
  const {quick:QUICK_KEY}=storageKeys(g);
  try {
    const id = g.quickId || newQuickId();
    lift(g);
    mods.notify('save', g);
    const text = JSON.stringify({ ...g, quickId: id, savedAt: Date.now() });
    if (!quickUpgrade(parse(text))) return false;
    const prev = localStorage.getItem(QUICK_KEY);
    if (prev && quickUpgrade(parse(prev))) localStorage.setItem(QUICK_KEY+':bak', prev);
    localStorage.setItem(QUICK_KEY, text);
    g.quickId = id; // never change the running game or its current numbered slot on a failed write
    return true;
  } catch { return false; }
}
// Every game/editor writer checks and writes inside the same origin-wide lock. A token check outside
// the lock alone cannot protect two tabs that both see the empty slot at the same instant.
export async function saveQuickChecked(g, expected, { isCurrent = () => true, onSaved = () => {} } = {}) {
  const {quick:QUICK_KEY}=storageKeys(g);
  const locks = globalThis.navigator?.locks;
  if (!locks?.request) return 'unavailable';
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 5000);
  try {
    return await locks.request(QUICK_KEY, { signal: abort.signal }, () => {
      const token = quickToken(g);
      if (token === undefined) return 'failed';
      if (token !== expected) return 'changed';
      if (!isCurrent()) return 'cancelled';
      if (!saveQuick(g)) return 'failed';
      try { onSaved(quickToken(g)); } catch { /* the record was already written */ }
      return 'saved';
    });
  } catch (err) { return err?.name === 'AbortError' ? 'busy' : 'failed'; }
  finally { clearTimeout(timer); }
}
export function loadQuick(game) {
  const {quick:QUICK_KEY}=storageKeys(game);
  let raw = null; try { raw = localStorage.getItem(QUICK_KEY); } catch {}
  if (!raw) return null;
  const parsed = parse(raw);
  // An unknown future layout is not a damaged record: do not silently offer an older backup in its place.
  if (Number.isInteger(parsed?.version) && parsed.version > SAVE_VERSION) return null;
  let g = quickUpgrade(parsed), backup = false;
  if (!g && (g = quickUpgrade(read(QUICK_KEY+':bak')))) backup = true;
  // The numbered slot saved in the snapshot may since have been replaced by another campaign. A manual
  // save after loading must ask before overwriting it, just as for any other occupied slot.
  return g && loadSnapshot(g, { quick: true, backup });
}
// Reconstitute the record the player confirmed after a page restart, retaining backup diagnostics.
export function loadSnapshot(g, { quick = false, backup = false } = {}) {
  g = quick ? quickUpgrade(g) : upgrade(g); if (!g) return null;
  if (quick) g.slot = null;
  if (backup) fromBak.add(g);
  registerClones(g);
  return g;
}
// 阿会喃 copies made by the 原版漏洞 mode (core/turn/ahuinan.js) are officers past the original 237. Each borrows officer
// 0's static entry (name, portrait, army, appearance) under its own id, so every lookup by id keeps working.
export function registerClones(g) {
  if (D) for (const id of g.clones ?? []) {
    const o=g.officers[id];
    D.officers[id] = o?.localName
      ? { ...o, key:'local_'+id, clone:true, year:o.debut, city:o.origin, appear:'local', faction:null }
      : { ...D.officers[0], id, clone:true, year:o?.debut ?? g.year };
  }
  return g;
}
// Every slot in order, null where empty; latest() is the one saved most recently (a migrated record has no time).
export function saves(game) { return Array.from({ length: SLOTS }, (_, i) => load(i+1,game)); }
export function latest(list = saves()) { return list.filter(Boolean).sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))[0] ?? null; }
// A resumed game draws a fresh seed, so loading the same record and doing the same thing does not replay the
// same events. The original's random cursor drifted with idle frames instead (waiting changed the outcome);
// that is not copied, as it teaches load-wait-retry. The saved seed is kept for reproducing a report.
export function reseed(g, seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0) { g.savedSeed = g.seed; g.seed = seed; return g; }
