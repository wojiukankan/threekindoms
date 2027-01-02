import { fitAttributes, stats } from './attributes.js';

// One key per officer so two open games can save different officers independently.
// Only the initial attributes are shared across scenarios, never game progress.
const prefix = 'hd2d-founding-officer-v1:';

export function readLibrary(storage = localStorage) {
  const entries = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    let data;
    try { data = JSON.parse(storage.getItem(key)); }
    catch { continue; }
    if (typeof data?.name !== 'string' || !Number.isInteger(data.art) ||
        !['war', 'int', 'virtue'].every(k => Number.isInteger(data[k]))) continue;
    const entry = { hp:80, ...data, name:data.name.replaceAll('<', '＜'), key };
    const values = fitAttributes(entry);
    if (stats.some(k => values[k] !== entry[k])) entry.adjusted = true;
    entries.push(Object.assign(entry, values));
  }
  return entries.sort((a, b) => b.created - a.created);
}

export function saveOfficer(officer, storage = localStorage) {
  const { name, art, artKey, peerlessTrait, created = Date.now() } = officer;
  const key = officer.key ?? prefix + created + '-' + Math.random().toString(36).slice(2);
  const entry = { name, art, ...fitAttributes(officer), created };
  if (artKey) entry.artKey = artKey;
  if (peerlessTrait) entry.peerlessTrait = peerlessTrait;
  storage.setItem(key, JSON.stringify(entry));
  return { ...entry, key };
}

export function deleteOfficer(officer, storage = localStorage) {
  storage.removeItem(officer.key);
}
