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
  for (const meta of catalog) {
    if (!(prefs[meta.id]?.enabled ?? meta.enabledByDefault)) continue;
    try {
      await runtime.install(meta, await load(new URL(meta.entry, meta.base)));
    } catch (error) { runtime.report(meta.id, error); }
  }
}
