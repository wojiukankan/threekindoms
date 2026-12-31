import { locale, t } from '../i18n/i18n.js';
import { builtins, readCatalog } from './catalog.js';
import { plan } from './order.js';
import { mods } from './runtime.js';

const root = new URL('../../mods/', import.meta.url);
const read = async url => (await fetch(url, { cache: 'no-store' })).json();
export async function discover(runtime = mods, json = read) {
  const catalog = [];
  try {
    const shipped = json===read ? await builtins() : await readCatalog(
      path=>json(new URL('../'+path,root)), (error,id)=>runtime.report(id,error));
    const paths = shipped.index('mods/plugins.json');
    await Promise.all(paths.map(async (path, index) => {
      const id = path.split('/').at(-1);
      try {
        const base = new URL(path + '/', root);
        const meta = await json(new URL('mod.json', base));
        const tables = meta.labels ? await json(new URL(meta.labels, base)) : {};
        const labels = tables[locale()] ?? tables['zh-Hans'] ?? {};
        const local = key => labels[key] ?? key;
        for (const spec of Object.values(meta.settings ?? {})) spec.name = local(spec.name);
        catalog[index] = { ...meta, id, base, official:path.startsWith('vanilla/gameplay/'), labels, name:meta.gameLabels ? t(meta.name) : local(meta.name), description:meta.gameLabels ? t(meta.description) : local(meta.description), author:local(meta.author) };
      } catch (error) { runtime.report(id, error); }
    }));
  } catch (error) { runtime.report('mods/index.json', error); }
  return catalog.filter(Boolean);
}

// Only bundled modules and explicitly installed archives supply code.
export async function loadPlugins(catalog, prefs = {}, runtime = mods, load = url => import(url.href)) {
  runtime.dispose();
  const { ordered, unresolved } = plan(catalog, prefs);
  for (const p of unresolved) runtime.report(p.id, t('plugins.cycle'));
  for (const meta of ordered) {
    const missing = meta.dependencies?.find(id => !runtime.plugins.has(id));
    if (missing) { runtime.report(meta.id, t('plugins.missing') + missing); continue; }
    try {
      await runtime.install(meta, meta.installed ? await meta.load() : await load(new URL(meta.entry, meta.base)));
    } catch (error) { runtime.report(meta.id, error); }
  }
}
