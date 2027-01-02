import { rule } from '../ruleset.js';
import { neighbours, firstHop } from '../entity/roads.js';
import { mods } from '../../mod/runtime.js';
import { assemble, overlayPack } from '../entity/assembly.js';
import { DEFAULT_SCENARIO } from '../entity/scenario.js';
import { withBaseMap } from '../entity/pack.js';
import { nameOf, namesOf, setExtra, t, locale } from '../../i18n/i18n.js';
import { NONE, houseColor, resolveEntity } from '../entity/identity.js';
export const entity = (kind,ref) => resolveEntity(D,kind,ref);
export const entityId = (kind,ref) => entity(kind,ref)?.id;
export const entityKey = (kind,ref) => {
  const row=entity(kind,ref);
  return row?.clone ? undefined : row?.key;
};
mods.officerKey=id=>entityKey('officers',id);
export const hasSkill=(ref,key)=>mods.hasSkill(ref,key.includes('/')?key:'vanilla/'+key);
export const skillsOf=ref=>mods.skillsOf(ref);
export { NONE }; // city owner value for "no faction"; with a pack's factions (8 on, core/entity/pack.js) its slot is a placeholder
export const DEAD = 3, SERVING = 2, UNAPPEARED = 1, RONIN = 0;
export const FACTION_COLORS = ['#5a5a66', '#c8402f', '#7a4ad0', '#e0a020', '#3f8f4f', '#c060a0', '#2f9fb0'];
// A faction's banner colour: the original seven's, a pack faction's own (core/entity/pack.js).
export const factionColor = (f) => D?.factions[f]?.colors?.flag ?? FACTION_COLORS[f] ?? (f>NONE ? houseColor(f) : undefined);
// A pack faction's 白兵 troop looks ({ soldier: 'ashigaru', … }, core/entity/pack.js TROOP_LOOKS), or null: the original kinds' looks.
export const factionTroops = (f) => D?.factions[f]?.troops ?? null;
// The troop looks of the squads an officer leads into a 白兵: his own (officers.json troops), kind by kind over those of the
// faction he fights for, or null: the original kinds' looks. Not bound to a house: a pack can dress an original officer's men.
export const officerTroops = (id, f) => {
  const t = { ...D?.factions[f]?.troops, ...D?.officers[id]?.troops };
  return Object.keys(t).length ? t : null;
};

let D = null, BASE = null; // BASE is the opening before any data pack or session changes.
export const data = () => D;
let origin;
export const contentSource = () => ({...origin});
import { builtins } from '../../mod/catalog.js';
const readJson = async path => {
  const catalog = await builtins();
  return catalog.index(path) ?? (await fetch(catalog.resolve(path))).json();
};
export async function loadData(url,scenario=DEFAULT_SCENARIO,read=readJson) {
  // The former built-in URL still selects the original pair without shipping a duplicate export.
  if (url === undefined || url === 'data/game-data.json' || url === './data/game-data.json') {
    const content=await assemble(read,{scenario,legacy:url!==undefined});
    D=content.data;
    origin=content.source;
  } else {
    // Keep callers that explicitly supply the original two-file export working.
    const [data, map] = await Promise.all([url, url.replace(/game-data\.json$/, 'base-map.json')].map(readJson));
    D = withBaseMap(data, map);
    origin={scenario:DEFAULT_SCENARIO,pack:null};
  }
  BASE = {data:structuredClone(D),source:origin};
  nameCities();
  return D;
}
export function setData(d,source={scenario:DEFAULT_SCENARIO,pack:d.pack?.id??null}) {
  D=d; origin=source; nameCities(); return D;
}
// The data holds symbols only (core/entity/pack.js, locales/): what each one is called in the language shown is i18n/i18n.js's.
// A pack's own names go over the base tables while its data is in play.
// 地名 原版／考据 (佛砸米兰@qq, 2026-11-18): thirteen of the original thirty are named after a 州 or a 关 (幽州, 荆州, 西平关…); with
// the switch on each shows a more particular name (maps/vanilla-30/base-map.json `hist`): for most the 郡 or 县 its seat stands in (南郡, 金城, 寿春…), for three the better known name of a place one or two hundred km off (北平 for 蓟, 陈留 for 昌邑, 许昌 for 谯). The name shown
// is all that changes: seats, roads, tables and records go by id, and a pack is still read against the original names (BASE is
// never renamed), so a pack written with either setting loads with both. A pack's own city of the same name keeps it: the
// original city then stays under its original name.
export const PLACE_NAMES = 'hd2d-place-names';
let histNames = false, packKeys = new Set(), packNames = { loc: null, set: null };
export const placeNames = () => histNames;
export function setPlaceNames(on) { histNames = !!on; nameCities(); }
// The symbol whose name a city shows: its own key, or its `hist` key while the switch is on (unless a pack city has that key).
function nameCities() {
  if (!D) return;
  packKeys = new Set(D.cities.filter((c) => c.mod).map((c) => c.key));
  packNames = { loc: null, set: null };
  setExtra(D.strings ?? null);
}
// What the pack's own cities are called in the language shown (a pack city may be named as a 考据 name is without having its key).
const packCityNames = () => {
  if (packNames.loc !== locale()) packNames = { loc: locale(), set: new Set(D.cities.filter((c) => c.mod).map((c) => nameOf('city', c.key))) };
  return packNames.set;
};
const shownKey = (c) => (histNames && c.hist != null && !c.mod && !packKeys.has(c.hist) && !(packKeys.size && packCityNames().has(nameOf('city', c.hist))) ? c.hist : c.key);
// The original name of a city shown under another, null when it shows its own.
export const cityOrigName = (cid) => { const c = D.cities[cid]; return shownKey(c) !== c.key ? nameOf('city', c.key) : null; };
// [original, 考据] of every city the switch renames, in city order (the 说明 lists them whichever way the switch stands).
export const placeNamePairs = () => D.cities.filter((c) => c.hist != null && !c.mod).map((c) => [nameOf('city', c.key), nameOf('city', c.hist)]);
// Play on a data pack (mods/<id>/, core/entity/pack.js): merged over the unchanged base data, so nothing of an earlier pack or of a
// session's 阿会喃 copies stays behind. Returns the problems found; on any, the data is left as it was.
export async function usePack(id, { regions, fetchJson = fetchOptional } = {}) {
  if (!BASE) throw Error('loadData first');
  const content=id && id!=='none' ? await overlayPack(BASE,id,fetchJson,regions) : structuredClone(BASE);
  if (content.errors?.length) return content.errors;
  setData(content.data,content.source);
  return [];
}
// The pack the page plays on: ?pack=<id> (?pack=none for none), else the one chosen on the title screen (kept in the browser).
// { pack, errors }: errors when it would not load, the data then being the base game's.
export const PACK_CHOICE = 'haou-hd2d-pack';
export async function loadWithPack(search = globalThis.location?.search ?? '', reader, read=readJson) {
  try { histNames = localStorage.getItem(PLACE_NAMES) === '1'; } catch {}
  const params = new URLSearchParams(search), requested = params.get('scenario');
  const scenario = requested && (await read('scenarios/index.json')).includes(requested) ? requested : DEFAULT_SCENARIO;
  await loadData(undefined,scenario,read);
  let id = params.get('pack');
  if (scenario!==DEFAULT_SCENARIO && !id) id='none';
  if (id == null) { try { id = localStorage.getItem(PACK_CHOICE); } catch {} }
  if (!id || id === 'none') return { pack: null, errors: [] };
  const errors = await usePack(id, { fetchJson:reader?.(id), regions: await loadRegions() });
  return { pack: errors.length ? id : D.pack?.id ?? null, errors };
}
// The official extension regions that are open to packs (design §5.5): assets/maps/sandtable/regions/index.json, { name: { lon, lat } }.
export async function loadRegions() {
  try { return (await fetchOptional(D?.geography?.resources.regions ?? 'assets/maps/sandtable/regions/index.json')) ?? {}; } catch { return {}; }
}
const fetchOptional = async (u) => { const r = await fetch((await builtins()).resolve(u), { cache: 'no-store' }); if (r.status === 404) return undefined; if (!r.ok) throw Error(`${u}: ${r.status}`); return r.json(); };
// The officer whose pictures and sprites an officer uses: a pack's officer borrows a whole set (core/entity/pack.js `like`), an 阿会喃
// copy is 阿会喃's own.
// A pack officer's woman-general battle look (core/entity/pack.js HEROINE_LOOKS), or null: he fights in his art officer's look.
export const lookOf = (id) => D?.officers[id]?.look ?? null;
export const artOf = (id) => D?.officers[id]?.art ?? (D?.officers[id]?.clone ? 0 : id);
// The original city whose painted battlefield a city's war uses (a pack's city borrows one whole, core/entity/pack.js `like`).
export const fieldArtOf = (cid) => D?.cities[cid]?.like ?? cid;
// 体力上限: the ROM template's hp, unless the save editor set one on the record (o.maxHp). id for copies of a record.
export function maxHp(o, id = o.id, game = mods.current) {
  const base = o.maxHp ?? D.officers[id].hp;
  if (!game || !mods.has('officer.maxHp')) return base;
  return Math.max(1,Math.floor(mods.modify('officer.maxHp',game,base,{officer:o,base})));
}

// Read a temporary bonus only for calculations. Never put it back in the record.
export function stat(g, officer, key) {
  const rows=mods.statIndex?.get(key) ?? mods.statRows;
  return rows.length ? mods.officerStat(g,officer,key,rows) : officer[key];
}

// ---------- RNG ----------
export function rng(g) {
  // mulberry32 over g.seed; returns 0..n-1
  return (n) => {
    let t = (g.seed = (g.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

// ---------- Queries ----------
export const officerCity = (g, id) => g.cities.find((c) => c.officers.includes(id));
export const factionOf = (g, id) => officerCity(g, id)?.faction ?? NONE;
export const playableFactions = opening => opening.factions.filter(f =>
  f && f.id!==NONE && !f.placeholder && f.ruler!=null);
export const activeCities = g => g.cities.filter(c=>c && !c.placeholder);
export const servingOfficers = (g,f) => activeCities(g)
  .filter(c=>f==null || c.faction===f)
  .flatMap(c=>c.officers.map(id=>g.officers[id]).filter(o=>o?.status===SERVING));
export const unified = rule('unified', function(g,f=g.player) {
  if (f===NONE || f<0) return false;
  let any=false;
  for (const c of g.cities) {
    if (!c || c.placeholder) continue;
    if (c.faction!==f) return false;
    any=true;
  }
  return any;
});
export const citiesOf = (g, f) => g.cities.filter((c) => c.faction === f);
export function cityKnown(g, id) {
  const owner = g.cities[id].faction, seen = g.scouted?.[id];
  return owner === g.player || owner === NONE || (seen != null && seen >= g.year * 12 + g.month - 3);
}
export const alive = (g, f) => g.factions[f].ruler != null;
export const isRuler = (g, id) => g.factions.some((f) => f.ruler === id);
export const roads = cid => neighbours(D,cid);
export const routeStep = (from,to,allowed = () => true) => firstHop(roads,from,to,allowed);
export const name = (id) => D.officers[id].localName ?? nameOf('officer', D.officers[id].key);
// A search box finds an officer by his name in any language (曹操, Cao Cao, the Japanese release's 韋康), case, accents and the
// apostrophe's form aside ('Lu Bu' finds Lü Bu, "Hu Che'er" finds Hu Che’er).
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();
export const nameMatches = (id, typed) => { const q = fold(typed).trim(); return !q || fold(D.officers[id].localName).includes(q) || namesOf('officer', D.officers[id].key).some((n) => fold(n).includes(q)); };
export const cityName = (cid) => nameOf('city', shownKey(D.cities[cid]));
export const equipName = (eq) => (D.equipment[eq] ? nameOf('equip', D.equipment[eq].key) : '');
export const armyName = (army) => nameOf('army', army);
export const villageName = (kind) => nameOf('village', kind);
// A city's seat as the 说明 shows it (locales seat.<key>), or its name when the data has none (a pack city written without).
// The pack in play by its name in the language shown (its locales' pack.name), or its id.
export const packName = () => (D?.pack ? (t('pack.name') === 'pack.name' ? D.pack.id : t('pack.name')) : '');
// A pack in the title's list (mods/index.json): its name is { locale: text } (format 2) or text (format 1).
export const listedPackName = (p) => (p?.name && typeof p.name === 'object' ? p.name[locale()] ?? p.name['zh-Hans'] ?? Object.values(p.name)[0] ?? p.id : p?.name ?? p?.id);
export const seatName = (cid) => { const c = D.cities[cid]; return c.seat != null ? nameOf('seat', c.seat) : cityName(cid); };
// A house goes by its ruler of the day; a fallen one by the ruler it fell under (the scenario's name for an older
// record that has no note of him).
export const factionName = (g, f) => {
  if (f == null || f === NONE) return t('rules.no_owner');
  const override='faction.'+D.factions[f]?.key;
  const local=D.strings?.[locale()]?.[override]??D.strings?.['zh-Hans']?.[override];
  if (origin?.scenario!==DEFAULT_SCENARIO && local) return local;
  const who = g.factions[f].ruler ?? g.factions[f].fallen;
  return who != null ? name(who) : nameOf('faction', D.factions[f].key);
};
export const troopsOf = (g, c) => c.officers.reduce((a, id) => a + g.officers[id].soldiers, 0);

// Live binding for the active campaign data, including pack switches.
export { D };

// Rebuild lookup entries for copied officers and locally recruited officers.
export function registerClones(g) {
  if (D) for (const id of g.clones ?? []) {
    const o=g.officers[id];
    D.officers[id] = o?.localName
      ? { ...o, key:'local_'+id, clone:true, year:o.debut, city:o.origin, appear:'local', faction:null }
      : { ...D.officers[0], id, clone:true, year:o?.debut ?? g.year };
  }
  return g;
}
