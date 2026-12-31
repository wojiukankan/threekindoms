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
  const bundles = [];
  try {
    const archives = globalThis.desktop?.readMods ? await desktop.readMods()
      : await transact('readonly',store=>store.getAll(IDBKeyRange.bound('bundle.','bundle.\uffff')));
    for (const bytes of archives) {
      try { bundles.push(unpack(bytes)); }
      catch (error) { report(error); }
    }
  } catch (error) { report(error); }
  return bundles;
}

export function activeComponents(bundles) {
  // Resolve from the surviving archives, never delete another bundle's copy.
  // A fixed tie-break keeps staged installs and disk reloads identical.
  const byKey = new Map();
  for (const bundle of [...bundles].sort((a,b)=>a.id<b.id ? -1 : a.id>b.id ? 1 : 0)) {
    for (const item of bundle.items) {
      const key = contentKey(item), current = byKey.get(key);
      if (!current || String(item.version).localeCompare(String(current.version),'en',{numeric:true})>0)
        byKey.set(key,item);
    }
  }
  return [...byKey.values()];
}

export const contentKey = p => p.kind && p.kind!=='mod' ? p.kind+'.'+p.id : p.id;

export function overlay(builtin, installed) {
  const byId = new Map(builtin.map(p => [contentKey(p), p]));
  for (const p of installed) byId.set(contentKey(p), p);
  return [...byId.values()];
}

export function packReader(installed, catalog) {
  return id => {
    const pack = installed.find(p => p.pack && p.id === id);
    if (pack) return path => pack.json(path.slice(('mods/' + id + '/').length));
    if (catalog) return async path => {
      const url=catalog.resolve(path);
      const response=await fetch(url,{cache:'no-store'});
      if (response.status===404) return;
      if (!response.ok) throw Error(url+': '+response.status);
      return response.json();
    };
  };
}

// A zip owns its directory. Shared art and battle templates can still point
// to another map. Reparse every read so previews cannot mutate later games.
export function contentReader(installed,read=async path=>(await fetch(path)).json()) {
  const sources=new Map();
  for(const p of installed) if(['map','scenario'].includes(p.kind))
    sources.set(p.kind+'s/'+p.id,p);
  return async path=>{
    const [folder,id,...parts]=path.split('/');
    if ((folder==='maps'||folder==='scenarios') && id==='index.json') {
      const ids=new Set(await read(path));
      for(const [prefix,p] of sources) if(prefix.startsWith(folder+'/')) ids.add(p.id);
      if(folder==='scenarios' && sources.size) {
        const maps=new Set(await read('maps/index.json'));
        for(const p of sources.values()) if(p.kind==='scenario') {
          const map=p.meta.map?.id??p.meta.map;
          if(map && !maps.has(map) && !sources.has('maps/'+map)) ids.delete(p.id);
        }
      }
      return [...ids];
    }
    const p=sources.get(folder+'/'+id);
    if(!p) return read(path);
    const file=parts.join('/'), d=p.json(file);
    if(file==='scenario.json' && d) delete d.sample;
    if(file==='map.json' && d?.files) for(const [key,src] of Object.entries(d.files)) {
      if(!src.includes('/')||src.startsWith('./')) d.files[key]=folder+'/'+id+'/'+src.replace(/^\.\//,'');
    }
    return d;
  };
}
