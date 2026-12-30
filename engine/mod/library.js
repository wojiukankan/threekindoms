import { unpack } from './archive.js';

function transact(mode, run) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('hd2d-local-mods', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('zips');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('zips', mode);
      tx.onabort = () => reject(tx.error);
      const result = run(tx.objectStore('zips'));
      tx.oncomplete = () => resolve(result?.result);
      db.close();
    };
  });
}

export async function updateLibrary(changes) {
  if (!changes.size) return;
  if (globalThis.desktop?.writeMods) return desktop.writeMods([...changes]);
  return transact('readwrite', store => {
    for (const [id, bytes] of changes) bytes ? store.put(bytes,id) : store.delete(id);
  });
}

export async function library(report = console.warn) {
  const installed = [];
  try {
    const archives = globalThis.desktop?.readMods ? await desktop.readMods()
      : await transact('readonly', store => store.getAll());
    for (const bytes of archives) {
      try { installed.push(unpack(bytes)); } catch (error) { report(error); }
    }
  } catch (error) { report(error); }
  return installed;
}

export function overlay(builtin, installed) {
  const byId = new Map(builtin.map(p => [p.id, p]));
  for (const p of installed) byId.set(p.id, p);
  return [...byId.values()];
}

export function packReader(installed) {
  return id => {
    const pack = installed.find(p => p.pack && p.id === id);
    if (pack) return path => pack.json(path.slice(('mods/' + id + '/').length));
  };
}
