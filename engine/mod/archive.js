// Files stay in memory. Never extract user-selected paths to the host filesystem.
import { components, validId } from './bundle.js';
import { parse, unzipSync } from './vendor/zip.js';
import { locale, t } from '../i18n/i18n.js';
import { hantLayer } from '../i18n/zh.js';

const text = bytes => new TextDecoder().decode(bytes);
const mime = { png:'image/png', jpg:'image/jpeg', webp:'image/webp', svg:'image/svg+xml', css:'text/css', js:'text/javascript', json:'application/json', mp3:'audio/mpeg' };
const relative = (path, from = '') => decodeURIComponent(new URL(path, 'https://mod.invalid/' + from).pathname.slice(1));
export function unpack(bytes) {
  let size = 0;
  const files = unzipSync(new Uint8Array(bytes), { filter(entry) {
    if (entry.name.startsWith('__MACOSX/') || entry.name.endsWith('/')) return false;
    size += entry.originalSize;
    if (size > 128 * 1024 * 1024) throw Error(t('plugins.large'));
    return true;
  } });
  const roots = Object.keys(files).filter(k => /^(?:[^/]+\/)?bundle\.json$/.test(k));
  if (roots.length !== 1) throw Error(t('plugins.manifest'));
  const meta = JSON.parse(text(files[roots[0]]));
  const prefix = roots[0].slice(0,-'bundle.json'.length);
  // README text stays in the archive until its own help button is pressed.
  const notes = new Map(Object.keys(files).filter(k => /(^|\/)readme\.md$/i.test(k))
    .map(k => [k.slice(0, k.lastIndexOf('/') + 1), k]));
  function attachReadme(item, dir) {
    const path = notes.get(dir);
    if (path) item.readme = async () => text(files[path]);
  }
  const path = meta?.i18n?.['zh-Hant'];
  const bytesHant = typeof path==='string' && files[prefix+path.replace(/^\.\//,'')];
  let table;
  function attachHant(owner,key) {
    if (!bytesHant) return;
    // Open the optional file only when a traditional Chinese UI needs it.
    Object.defineProperty(owner,'hant',{get() {
      if (table===undefined) {
        try { table=JSON.parse(text(bytesHant))??null; }
        catch { table=null; }
      }
      return hantLayer(table,key);
    }});
  }
  const items = components(meta).map(({root,id,kind}) => {
    const path = prefix + root;
    const item = readComponent(files,path,kind);
    if (item.id !== id) throw Error(path+' · '+item.id);
    attachReadme(item, path.slice(0, path.lastIndexOf('/') + 1));
    attachHant(item,kind+':'+id);
    return item;
  });
  if (!items.length) throw Error(t('plugins.manifest'));
  const bundle={id:meta.id,name:meta.name??meta.id,version:meta.version,author:meta.author,
    description:meta.description,items};
  attachHant(bundle);
  attachReadme(bundle, prefix);
  if (!bundle.readme && items.length === 1 && items[0].readme) bundle.readme = items[0].readme;
  return bundle;
}

function readComponent(files,root,kind) {
  const dir = root.slice(0, root.lastIndexOf('/') + 1);
  const get = path => files[dir + relative(path)];
  const json = path => get(path) ? JSON.parse(text(get(path))) : undefined;
  const meta = json(root.slice(dir.length));
  const pack=kind==='pack';
  if (!validId(meta?.id) || !meta.version ||
      (meta.dependencies != null && !Array.isArray(meta.dependencies)) ||
      (kind==='ruleset' && (meta.type!=='ruleset' || !get(meta.entry || 'main.js'))) ||
      (pack && !/^[a-z0-9][a-z0-9-]{0,39}$/.test(meta.id)) || (kind==='mod' && (!get(meta.entry || 'main.js') || meta.type === 'ruleset'))) throw Error(t('plugins.manifest'));
  if (kind==='scenario'||kind==='map') {
    const labels=meta.labels?json(meta.labels):{};
    return {id:meta.id,version:meta.version,kind,installed:true,meta,json,
      name:labels?.[meta.name]??meta.name??meta.id,description:labels?.[meta.description]??meta.description,author:meta.author,
      dependencies:meta.dependencies};
  }
  const tables = meta.labels ? json(meta.labels) : {};
  if (pack) {
    const labels = json('locales/' + locale() + '.json') ?? json('locales/zh-Hans.json');
    return { id:meta.id, version:meta.version, name:labels?.['pack.name'] ?? meta.name ?? meta.id,
      author:meta.author, description:labels?.['pack.description'] ?? '', installed:true, kind, pack, json };
  }
  const labels = tables?.[locale()] ?? tables?.['zh-Hans'] ?? tables?.en ?? {};
  const local = key => labels[key] ?? key;
  for (const spec of Object.values(meta.settings ?? {})) spec.name = local(spec.name);
  const urls = new Map(), loading = new Set();
  function resource(file) {
    const path = relative(file);
    if (urls.has(path)) return urls.get(path);
    const data = get(path);
    if (!data || loading.has(path)) throw Error(t('plugins.resource', { path }));
    loading.add(path);
    try {
      const ext = path.split('.').pop();
      let body = data;
      if (ext === 'css') {
        body = text(data).replace(/url\(\s*['"]?(\.{0,2}\/?[\w./-]+)['"]?\s*\)/g, (_, src) =>
          'url("' + resource(relative(src, path)) + '")');
      }
      if (ext === 'js' || ext === 'mjs') {
        body = text(data);
        // Built-in example mods use literal new URL('./file', import.meta.url).
        body = body.replace(/new URL\(\s*(['"])([^'"]+)\1\s*,\s*import\.meta\.url\s*\)/g,
          (_, quote, src) => 'new URL(' + JSON.stringify(resource(relative(src, path))) + ')');
        for (const spec of parse(body)[0].reverse()) {
          if (!spec.n?.startsWith('.')) continue;
          const url = resource(relative(spec.n, path));
          body = body.slice(0, spec.s) + (spec.d === -1 ? url : JSON.stringify(url)) + body.slice(spec.e);
        }
      }
      const url = URL.createObjectURL(new Blob([body], {type:mime[ext] ?? (ext === 'mjs' ? mime.js : 'application/octet-stream')}));
      urls.set(path, url);
      return url;
    } finally { loading.delete(path); }
  }
  const entry = meta.entry || 'main.js';
  return { ...meta, entry, labels, name:local(meta.name) || meta.id, author:local(meta.author) || '',
    description:local(meta.description) || '', installed:true, kind, enabledByDefault:true, pack, asset:resource,
    json, load:() => import(resource(entry)), release:() => { for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear(); } };
}
