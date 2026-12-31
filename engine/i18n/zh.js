// 简体 → 繁體（台湾标准）: the converter behind 系统 → 文字 (engine/i18n/lang.js). Pure, no DOM, so tools/i18n/zh_hant_table.mjs builds the
// table with this same function and the game converts exactly as the table was checked.
// table: { chars: { 简: 繁 }, phrases: { 简词: 繁詞 } } (engine/i18n/zhtable.js). A phrase wins over its characters, the longest
// phrase at a place wins (forward maximum matching, as OpenCC's segmentation), and a character with no entry stays as it is.
export function makeConverter({ chars, phrases }) {
  const ph = new Map(Object.entries(phrases)), ch = new Map(Object.entries(chars));
  let max = 1; const starts = new Set();
  for (const k of ph.keys()) { max = Math.max(max, k.length); starts.add(k[0]); }
  const cache = new Map();
  const run = (s) => {
    let out = '';
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (starts.has(c)) {
        let hit = 0;
        for (let n = Math.min(max, s.length - i); n > 1; n--) if (ph.has(s.substr(i, n))) { hit = n; break; }
        if (hit) { out += ph.get(s.substr(i, hit)); i += hit; continue; }
      }
      out += ch.get(c) ?? c; i++;
    }
    return out;
  };
  return (s) => {
    if (typeof s !== 'string' || !/[\u3400-\u9fff]/.test(s)) return s; // any CJK ideograph
    if (s.length > 400) return run(s);
    let v = cache.get(s);
    if (v === undefined) { if (cache.size > 4000) cache.clear(); v = run(s); cache.set(s, v); }
    return v;
  };
}

// Search full spellings first (a custom name need not be the same length),
// then try character-by-character conversion for a partial name.
export function makeReverse({ chars, phrases }) {
  const back = new Map(), names = new Map();
  for (const [s, t] of Object.entries(chars)) if (!back.has(t)) back.set(t, s);
  for (const [s, t] of Object.entries(phrases)) {
    if (!names.has(t)) names.set(t,s);
    if (s.length === t.length) for (let i = 0; i < s.length; i++) if (s[i] !== t[i] && !back.has(t[i])) back.set(t[i], s[i]);
  }
  return (s) => (typeof s === 'string' ? names.get(s) ?? [...s].map((c) => back.get(c) ?? c).join('') : s);
}

// A bundle can supply a common table and optional per-component overrides.
// These values reach markup as well as plain text. Only take text mappings,
// never HTML, metadata or an invalid table as a reason to drop the bundle.
export function hantLayer(table, key) {
  if (!table || typeof table !== 'object') return;
  const layer = {chars:{}, phrases:{}};
  let used = false;
  for (const part of [table, key && table.components?.[key]]) {
    for (const field of ['chars','phrases']) {
      const rows = part?.[field];
      if (!rows || typeof rows !== 'object' || Array.isArray(rows)) continue;
      for (const [from,to] of Object.entries(rows)) {
        if (typeof to !== 'string' || !to || !/[\u3400-\u9fff\uf900-\ufaff]/.test(from) || /[<>&"']/.test(from+to)) continue;
        if ((field==='chars') !== (from.length===1)) continue;
        layer[field][from] = to;
        used = true;
      }
    }
  }
  return used ? layer : undefined;
}

export function mergeHant(base, layers) {
  const extra = layers.filter(Boolean);
  if (!extra.length) return base;
  const merge = field => Object.assign({},base[field],...extra.map(t=>t[field]));
  return {chars:merge('chars'),phrases:merge('phrases')};
}
