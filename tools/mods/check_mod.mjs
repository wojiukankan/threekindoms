#!/usr/bin/env node
// Inspect files without importing or running the author's code.
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { components, validId, missingCapabilities } from '../../engine/mod/bundle.js';
import { parse } from '../../engine/mod/vendor/zip.js';

const root = fileURLToPath(new URL('../../mods/',import.meta.url));
const index = join(root,'index.json');
const json = file => JSON.parse(readFileSync(file,'utf8'));
const usage = '用法：node tools/mods/check_mod.mjs <模组目录名或玩法 ID>\n      node tools/mods/check_mod.mjs --all [--index]';
const object = v => v && typeof v === 'object' && !Array.isArray(v);
function check(condition,message) {
  if (!condition) throw Error(message);
}

// Scan the source tree rather than the game index so new projects are discoverable.
export function scanBundles() {
  return readdirSync(root,{withFileTypes:true})
    .filter(d => d.isDirectory() && !d.name.startsWith('.') && existsSync(join(root,d.name,'bundle.json')))
    .map(d => d.name).sort().map(folder => {
      const file = join(root,folder,'bundle.json'), meta = json(file);
      return {folder,meta,items:components(meta)};
    });
}

export function updateIndex(bundles,update) {
  // Keep player-visible order. Only entirely new projects are appended alphabetically.
  const previous = existsSync(index) ? json(index) : [];
  const pending = new Set(bundles.map(b => b.folder));
  const next = previous.filter(key => pending.delete(key)).concat([...pending]);
  if (JSON.stringify(previous) === JSON.stringify(next)) return console.log('索引已是最新。');
  if (!update) return console.log('索引有变化，运行 node tools/mods/check_mod.mjs --all --index 更新。');
  const tmp = index+'.'+process.pid+'.tmp';
  writeFileSync(tmp,JSON.stringify(next,null,2)+'\n',{flag:'wx'});
  renameSync(tmp,index);
  console.log('已更新 mods/index.json，共 '+next.length+' 个模组。');
}

function inspect(key,meta) {
  const dir = join(root,key);
  check(meta.id === basename(key),'mod.json 的 id 应为 '+basename(key));
  check(validId(meta.id),'无效的 id');
  check(meta.apiVersion === 1,'apiVersion 应为 1');
  check(typeof meta.version === 'string' && meta.version.trim(),'缺少版本号 version');
  check(typeof meta.name === 'string' && meta.name.trim(),'缺少名称 name');
  check(meta.enabledByDefault == null || typeof meta.enabledByDefault === 'boolean','enabledByDefault 应为布尔值');
  check(Array.isArray(meta.dependencies ?? []) && (meta.dependencies ?? []).every(id => typeof id === 'string' && id),'dependencies 应为模组 ID 数组');
  const local = file => {
    check(typeof file === 'string' && file.trim(),'缺少文件名');
    const path = resolve(dir,file);
    check(path.startsWith(dir+sep) && existsSync(path) && statSync(path).isFile(),'找不到模组文件 '+file);
    return path;
  };
  const entry = local(meta.entry);
  const modules = new Set([entry]);
  for (const file of modules) {
    const src = readFileSync(file,'utf8');
    const syntax = spawnSync(process.execPath,['--input-type=module','--check'],{input:src,encoding:'utf8'});
    check(syntax.status === 0,basename(file)+' '+(syntax.stderr || syntax.error));
    const [imports,exports] = parse(src);
    if (file === entry) check(exports.some(e => e.n === 'register'),'入口需要导出 register');
    for (const spec of imports) {
      if (!spec.n?.startsWith('.')) continue;
      const path = resolve(dirname(file),spec.n);
      check(existsSync(path) && statSync(path).isFile(),basename(file)+' 引用了不存在的 '+spec.n);
      if (path.startsWith(dir+sep)) modules.add(path);
    }
  }
  check(object(meta.settings ?? {}),'settings 应为对象');
  for (const [name,s] of Object.entries(meta.settings ?? {})) {
    if (s?.type === 'boolean' && typeof s.default === 'boolean') continue;
    if (s?.type === 'enum' && Array.isArray(s.options) &&
        s.options.some(option => (object(option) ? option.value : option) === s.default)) continue;
    check(object(s) && Number.isFinite(s.default) && (s.min == null || Number.isFinite(s.min) && s.min <= s.default)
      && (s.max == null || Number.isFinite(s.max) && s.max >= s.default),'检查设置 '+name+' 的 default、min 和 max');
  }
  if (meta.labels) {
    const tables = json(local(meta.labels));
    check(object(tables) && object(tables['zh-Hans']),'语言表缺少 zh-Hans');
    for (const [lang,table] of Object.entries(tables)) {
      for (const name of [meta.name,meta.description,meta.author,...Object.values(meta.settings ?? {}).map(s => s.name)])
        if (name) check(typeof table?.[name] === 'string',lang+' 缺少文字 '+name);
    }
  }
}

function main(args) {
  if (args.includes('--help')) return console.log(usage);
  const all = args.includes('--all'), update = args.includes('--index');
  check(all ? args.every(a => ['--all','--index'].includes(a)) : args.length === 1 && !args[0].startsWith('-'),usage);
  const errors = new Set(), bundles = scanBundles(), scripts = new Map();
  const rulesets=bundles.flatMap(b=>b.items.filter(i=>i.kind==='ruleset').map(i=>json(join(root,b.folder,i.root))));
  for (const {folder,items} of bundles) for (const item of items) {
    if (item.kind !== 'mod') continue;
    const key = join(folder,dirname(item.root));
    if (scripts.has(item.id)) errors.add('玩法 ID 重复：'+scripts.get(item.id)+' 和 '+key);
    scripts.set(item.id,key);
  }

  const visiting = new Set(), checked = new Set();
  function visit(id) {
    if (checked.has(id)) return;
    const key = scripts.get(id);
    if (visiting.has(id)) return errors.add('依赖循环：'+[...visiting,id].join(' → '));
    visiting.add(id);
    try {
      const meta = json(join(root,key,'mod.json'));
      inspect(key,meta);
      for (const rules of rulesets) {
        const needs=missingCapabilities(meta,rules);
        if (needs.length) console.warn(id+' · '+rules.id+' 缺少能力 '+needs.join(', '));
      }
      for (const dep of meta.dependencies ?? []) {
        check(scripts.has(dep),'找不到可加载的依赖 '+dep);
        visit(dep);
      }
    } catch (error) { errors.add(key+'：'+error.message); }
    visiting.delete(id);
    checked.add(id);
  }

  const selected = all ? bundles : bundles.filter(b=>b.folder===args[0] || b.meta.id===args[0]);
  if (!selected.length && !all) {
    const id = basename(args[0]);
    check(scripts.has(id) && [id,scripts.get(id),'official/'+id].includes(args[0]),'未找到模组 '+args[0]);
    visit(id);
  }
  for (const b of selected) for (const {kind,id,root:file} of b.items) {
    if (kind==='mod') { visit(id); continue; }
    const path = join(root,b.folder,file);
    try {
      const meta = json(path);
      check(meta.id===id,'id 应为 '+id);
      if (kind==='ruleset') check(meta.type==='ruleset' && statSync(join(dirname(path),meta.entry || 'main.js')).isFile(),'基础规则入口无效');
    } catch (error) { errors.add(path+'：'+error.message); }
  }
  if (errors.size) throw Error([...errors].join('\n'));
  console.log('检查通过，共 '+checked.size+' 个玩法（含所检查的依赖）。');
  if (all) updateIndex(bundles,update);
}
if (process.argv[1]===fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
