import { plan } from './order.js';
import { mods } from './runtime.js';

const root = new URL('../../mods/', import.meta.url);
const read = async url => (await fetch(url, { cache: 'no-store' })).json();
export async function discover(runtime = mods, json = read) {
  const catalog = [];
  try {
    for (const id of await json(new URL('plugins.json', root))) {
      try {
        const base = new URL(id + '/', root);
        const meta = await json(new URL('mod.json', base));
        catalog.push({ ...meta, id, base });
      } catch (error) { runtime.report(id, error); }
    }
  } catch (error) { runtime.report('plugins.json', error); }
  return catalog;
}

// Only the bundled catalog supplies code paths. Saves and preferences contain IDs.
export async function loadPlugins(catalog, prefs = {}, runtime = mods, load = url => import(url.href)) {
  runtime.dispose();
  const { ordered, unresolved } = plan(catalog, prefs);
  for (const p of unresolved) runtime.report(p.id, '依赖未启用或存在循环依赖');
  for (const meta of ordered) {
    const missing = meta.dependencies?.find(id => !runtime.plugins.has(id));
    if (missing) { runtime.report(meta.id, '依赖加载失败 ' + missing); continue; }
    try {
      await runtime.install(meta, await load(new URL(meta.entry, meta.base)));
    } catch (error) { runtime.report(meta.id, error); }
  }
}
