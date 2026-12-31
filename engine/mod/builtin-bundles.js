import { has, locale, t } from '../i18n/i18n.js';
import { components } from './bundle.js';
import { builtins } from './catalog.js';

const order = ['mod', 'scenario', 'map', 'ruleset', 'pack'];

// The manager needs only the manifest and its text. A missing summary must
// not hide the other entries or trigger a campaign load.
async function read(path, format = 'json') {
  try {
    const response = await fetch(path, { cache:'no-store' });
    if (response.ok !== false) return await response[format]();
  } catch { /* keep the ID in the list */ }
}

// File names are case-sensitive in the shipped directories. Read the document
// only when the player asks for it, never while building the component list.
const documentAt = path => async () => await read(path, 'text') ?? '';

async function item(path, { kind, id }, version, plugins) {
  const dir = path.slice(0, path.lastIndexOf('/') + 1);
  if (kind === 'mod') {
    const plugin = plugins.get(id) ?? { id, name:id, version };
    return { ...plugin, kind, readme:documentAt(dir + 'readme.md') };
  }
  const meta = await read(path) ?? { id };
  const lang = locale();
  const local = value => typeof value === 'string' ? value : value?.[lang] ?? value?.['zh-Hans'] ?? value?.en;
  let name = local(meta.name), description = local(meta.description);
  if (kind === 'pack') {
    const labels = await read(dir + 'locales/' + lang + '.json');
    const fallback = lang !== 'zh-Hans' && !labels?.['pack.name'] ? await read(dir + 'locales/zh-Hans.json') : null;
    name = labels?.['pack.name'] ?? fallback?.['pack.name'] ?? name;
    description = labels?.['pack.description'] ?? fallback?.['pack.description'] ?? description;
  } else if (meta.labels) {
    // Campaign summaries group translations by key, rulesets by language.
    const table = await read(dir + meta.labels);
    const label = key => local(table?.[key]) ?? table?.[lang]?.[key] ?? table?.['zh-Hans']?.[key] ?? table?.en?.[key];
    name = label(meta.name);
    description = label(meta.description);
  }
  const key = 'plugins.' + kind + '.' + id;
  const result = {
    kind, id, meta, version:meta.version ?? version, author:meta.author,
    name:name ?? (has(key) ? t(key) : id), description:description ?? '',
    dependencies:meta.dependencies, map:meta.map, ruleset:meta.ruleset, pack:kind === 'pack',
  };
  if (kind === 'pack') result.readme = documentAt(dir + 'readme.md');
  if (kind === 'scenario' && id !== 'vanilla-189') result.readme = documentAt(dir + 'README.md');
  return result;
}

export async function builtinBundles(gameplay) {
  const { rows } = await builtins().catch(() => ({ rows:[] }));
  const plugins = new Map(gameplay.map(p => [p.id, p]));
  return Promise.all(rows.map(async ({ folder, meta }) => {
    const { id, name, version, author, description } = meta;
    const entries = components(meta).sort((a,b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    const root = 'mods/' + folder + '/';
    const items = await Promise.all(entries.map(entry => item(root + entry.root, entry, version, plugins)));
    const readme = documentAt(root + (folder === 'vanilla' ? 'readme.md' : 'README.md'));
    return { id, name:name ?? id, version, author, description, items, readme };
  }));
}
