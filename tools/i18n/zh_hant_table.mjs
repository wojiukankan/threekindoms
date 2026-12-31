// Builds engine/i18n/zhtable.js, the 简体 → 繁體（台湾标准）table behind 系统 → 文字 (engine/i18n/lang.js, engine/i18n/zh.js).
//   node tools/i18n/zh_hant_table.mjs            regenerate after adding text (static_check says when a character is missing)
//   node tools/i18n/zh_hant_table.mjs --names    also print every proper noun with its conversion, for review
// Source: OpenCC's dictionaries (s2twp: STPhrases + STCharacters, then TWPhrases, then TWVariants), pinned to OPENCC_TAG and
// cached in ~/.cache/hd2d-opencc (downloaded once; only the dictionary text is read, no OpenCC code runs). Only the phrases and
// characters the shipped text uses go into the table, so it stays small and the phone build's font cut grows by those
// characters alone. tools/i18n/zh_hant_overrides.json wins over OpenCC: the proper nouns (于禁 stays 于, 钟会 is 鍾會) and the few
// words OpenCC turns into Taiwan vocabulary that does not fit a 三国 game.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeConverter } from '../../engine/i18n/zh.js';
import { readTables, sources } from './i18n_build.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const MVP = resolve(HERE, '../..');
const OPENCC_TAG = 'ver.1.2.0';
const DICTS = ['STCharacters', 'STPhrases', 'TWPhrases', 'TWVariants', 'TSCharacters'];
const CACHE = join(homedir(), '.cache', 'hd2d-opencc', OPENCC_TAG);
export const TABLE = join(MVP, 'engine', 'i18n', 'zhtable.js');
// Regenerating the base must also work if the previous output is missing.
const regenerate = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const BASE = regenerate ? null : (await import('../../engine/i18n/zhtable.js')).default;
const OVERRIDES = join(HERE, 'zh_hant_overrides.json');
// Every 简体 character 繁體 writes differently, so static_check can tell a new character that needs the table rebuilt from
// one that stays the same, without the dictionaries.
export const ST_KEYS = join(HERE, 'zh_hant_st_keys.txt');

const CJK = /[㐀-鿿豈-﫿]+/g;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
// Only the engine, shared data and vanilla belong to the base table. Other bundles
// bring their own conversions even when they are checked into the repository.
export function shippedText() {
  const files = [
    ...walk(join(MVP, 'engine')).filter((f) => /\.(js|css)$/.test(f) && !f.endsWith(`${sep}zhtable.js`)),
    join(MVP, 'index.html'), join(MVP, 'tools/editor/save-editor.html'),
    ...sources.map(dir => join(dir, 'zh-Hans')).filter(existsSync).flatMap(walk).filter((f) => f.endsWith('.json')),
    join(MVP, 'tools/legacy', 'game-data.json'),
    ...walk(join(MVP, 'mods', 'vanilla')).filter((f) => f.endsWith('.json') && !f.endsWith(`${sep}zh-Hant.json`)),
  ];
  return files.map((f) => {
    const t = readFileSync(f, 'utf8');
    return f.endsWith('.js') ? strip(t) : f.endsWith('.html') || f.endsWith('.css') ? t.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '') : t;
  }).join('\n');
}
export const runs = (text) => [...new Set(text.match(CJK) ?? [])];

const cached = name => join(CACHE, `${name}.txt`);
async function download(name) {
  const file = cached(name);
  if (existsSync(file)) return;
  mkdirSync(CACHE, { recursive: true });
  const url = `https://raw.githubusercontent.com/BYVoid/OpenCC/${OPENCC_TAG}/data/dictionary/${name}.txt`;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  writeFileSync(file, await r.text());
}
function dict(name) {
  const m = new Map();
  for (const line of readFileSync(cached(name), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [k, v] = line.split('\t'); if (!v) continue;
    if (!m.has(k)) m.set(k, v.trim().split(' ')[0]);
  }
  if (!m.size) throw new Error(`Empty OpenCC dictionary: ${name}`);
  return m;
}

// The phrases' second stage (TWPhrases, then TWVariants character by character), on 繁體 text.
const twStage = (t, twp, twv, twMax) => {
  let out = '';
  for (let i = 0; i < t.length;) {
    let hit = 0;
    for (let n = Math.min(twMax, t.length - i); n > 1; n--) if (twp.has(t.substr(i, n))) { hit = n; break; }
    if (hit) { out += twp.get(t.substr(i, hit)); i += hit; } else { out += twv.get(t[i]) ?? t[i]; i++; }
  }
  return out;
};

function readDictionaries() {
  const [stc, stp, twp, twv, tsc] = DICTS.map(dict);
  const twMax = Math.max(...[...twp.keys()].map((k) => k.length));
  const over = JSON.parse(readFileSync(OVERRIDES, 'utf8'));
  const charOf = (c) => over.chars?.[c] ?? twStage(stc.get(c) ?? c, twp, twv, 1);
  // Full phrase dictionary in 简体 keys: STPhrases, then TWPhrases (繁體 keys taken back to 简体 through TSCharacters, so a
  // 简体 run can meet them), then the overrides.
  const all = new Map();
  for (const [k, v] of stp) all.set(k, twStage(v, twp, twv, twMax));
  for (const [k, v] of twp) { const s = [...k].map((c) => tsc.get(c) ?? c).join(''); if (!all.has(s)) all.set(s, v); }
  for (const [k, v] of Object.entries(over.phrases ?? {})) if (!k.startsWith('_')) all.set(k, v);

  let max = 1; for (const k of all.keys()) max = Math.max(max, k.length);
  return { all, max, charOf, stc, over };
}

function extract(rs, {all, max, charOf, over}, base) {
  const used = new Set(), chars = new Set();
  // Forward maximum matching over each run, recording the phrases it lands on: the table then segments the same way.
  for (const r of rs) for (let i = 0; i < r.length;) {
    let hit = 0;
    for (let n = Math.min(max, r.length - i); n > 1; n--) if (all.has(r.substr(i, n))) { hit = n; break; }
    if (hit) { used.add(r.substr(i, hit)); i += hit; } else i++;
  }
  for (const r of rs) for (const c of r) chars.add(c);
  const phrases = {};
  // Every phrase the runs land on is kept, as is every explicit override. This preserves identity phrases even when a longer
  // contextual override wins in the shipped text.
  if (!base) for (const k of Object.keys(over.phrases ?? {})) if (!k.startsWith('_')) used.add(k);
  for (const k of [...used].sort()) if (all.get(k) !== base?.phrases[k]) phrases[k] = all.get(k);
  const charMap = {};
  for (const c of [...chars].sort()) { const v = charOf(c); if (v !== c && v !== base?.chars[c]) charMap[c] = v; }
  return { chars: charMap, phrases };
}

// Bundle builders are synchronous and may run repeatedly in one process. Only
// an explicit CLI preparation may fetch the pinned dictionary text.
let dictionaries, cacheError, warned = false;
export function bundleTablesReady() {
  if (!dictionaries && !cacheError) {
    try { dictionaries = readDictionaries(); }
    catch (error) { cacheError = error; }
  }
  return !!dictionaries;
}
function warnMissing() {
  if (warned) return;
  warned = true;
  console.warn('OpenCC 字典暂不可用，跳过自动简繁转换，保留已有词条。', cacheError.message);
}
export async function prepareBundleTables() {
  if (bundleTablesReady()) return true;
  try {
    await Promise.all(DICTS.map(download));
    dictionaries = readDictionaries();
    cacheError = null;
    return true;
  } catch (error) {
    cacheError = error;
    warnMissing();
    return false;
  }
}

export function bundleTable(text, overrides = {}) {
  const rs = runs(text);
  if (rs.length && !bundleTablesReady()) warnMissing();
  const auto = rs.length && dictionaries ? extract(rs, dictionaries, BASE) : {};
  // Keep explicit overrides, including unchanged spellings like a proper name.
  return {
    chars: { ...auto.chars, ...overrides.chars },
    phrases: { ...auto.phrases, ...overrides.phrases },
  };
}

async function build({ names }) {
  await Promise.all(DICTS.map(download));
  const data = readDictionaries();
  const {stc, charOf} = data;
  const rs = runs(shippedText()), table = extract(rs, data);
  const head = `// Generated by tools/i18n/zh_hant_table.mjs (OpenCC ${OPENCC_TAG} s2twp + tools/i18n/zh_hant_overrides.json): 简体 → 繁體（台湾标准）\n`
    + '// for the characters and phrases the shipped text uses. Do not edit by hand: change the overrides and run the tool again.\n';
  writeFileSync(TABLE, `${head}export default ${JSON.stringify(table, null, 0).replace(/","/g, '",\n"')};\n`);
  const changing = [...stc.keys()].filter((k) => k.length === 1 && charOf(k) !== k).sort().join('');
  writeFileSync(ST_KEYS, `# The 简体 characters 繁體 writes differently (OpenCC ${OPENCC_TAG} + overrides), for tools/validation/static_check.mjs. Generated by tools/i18n/zh_hant_table.mjs.\n${changing}\n`);
  console.log(`engine/i18n/zhtable.js: ${Object.keys(table.chars).length} characters, ${Object.keys(table.phrases).length} phrases (${rs.length} runs)`);

  if (names) {
    const zh = makeConverter(table);
    const D = JSON.parse(readFileSync(join(MVP, 'tools/legacy', 'game-data.json'), 'utf8'));
    // The data names things by key; their names are the display tables' (the original's Japanese names are the ja table's).
    const { tables } = readTables(), nm = (l, ns, k) => tables[l][`${ns}.${k}`];
    const list = [...D.officers.map((o) => ['武将', nm('zh-Hans', 'officer', o.key), nm('ja', 'officer', o.key)]), ...D.cities.map((c) => ['城', nm('zh-Hans', 'city', c.key)]),
      ...D.equipment.map((e) => ['装备', nm('zh-Hans', 'equip', e.key)])];
    for (const [k, s, jp] of list) { const t = zh(s); if (t !== s) console.log(`${k}\t${s}\t${t}${jp ? `\t原版 ${jp}` : ''}`); }
  }
}

if (regenerate) await build({ names: process.argv.includes('--names') });
