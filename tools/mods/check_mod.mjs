#!/usr/bin/env node
// Inspect files without importing or running the author's code.
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parse } from '../../engine/mod/vendor/zip.js';

const root = fileURLToPath(new URL('../../mods/',import.meta.url));
const index = join(root,'plugins.json');
const json = file => JSON.parse(readFileSync(file,'utf8'));
const usage = '用法：node tools/mods/check_mod.mjs <模组 ID 或 official/ID>\n      node tools/mods/check_mod.mjs --all [--index]';
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const errors = new Set();
function check(condition,message) {
  if (!condition) throw Error(message);
}

function scan(dir, prefix = '') {
  const found = [];
  for (const d of readdirSync(dir,{withFileTypes:true})) {
    if (!d.isDirectory() || d.name.startsWith('.')) continue;
    const path = join(dir,d.name), key = prefix + d.name;
    if (existsSync(join(path,'mod.json'))) found.push(key);
    else if (!existsSync(join(path,'pack.json'))) found.push(...scan(path,key+'/'));
  }
  return found;
}

function inspect(key,meta) {
  const dir = join(root,key);
  check(meta.id === basename(key),'mod.json 的 id 应为 '+basename(key));
  check(/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(meta.id) && !Object.hasOwn(Object.prototype,meta.id),'无效的 id');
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
  const catalog = new Map(), paths = scan(root).sort();
  for (const key of paths) {
    const id = basename(key);
    if (catalog.has(id)) errors.add('模组 ID 重复：'+catalog.get(id).key+' 和 '+key);
    catalog.set(id,{key});
  }
  const visiting = new Set(), checked = new Set();
  function visit(id) {
    if (checked.has(id)) return;
    const {key} = catalog.get(id);
    if (visiting.has(id)) return errors.add('依赖循环：'+[...visiting,id].join(' → '));
    visiting.add(id);
    try {
      const meta = json(join(root,key,'mod.json'));
      if (meta.type === 'ruleset') {
        catalog.get(id).ruleset = true;
        check(key === 'vanilla' && meta.id === id && statSync(join(root,key,meta.entry)).isFile(),'基础规则入口无效');
      } else {
        inspect(key,meta);
        for (const dep of meta.dependencies ?? []) {
          check(catalog.has(dep) && dep !== 'vanilla','找不到可加载的依赖 '+dep);
          visit(dep);
        }
      }
    } catch (error) { errors.add(key+'：'+error.message); }
    visiting.delete(id);
    checked.add(id);
  }
  if (all) for (const id of catalog.keys()) visit(id);
  else {
    const id = basename(args[0]);
    check(catalog.has(id) && [id,catalog.get(id).key].includes(args[0]),'未找到模组 '+args[0]);
    visit(id);
  }
  if (errors.size) throw Error([...errors].join('\n'));
  console.log('检查通过，共 '+checked.size+' 个模组（含所检查的依赖）。');
  if (!all) return;
  // Keep the existing order for same-priority plugins; append new entries deterministically.
  const previous = existsSync(index) ? json(index) : [];
  const pending = new Set([...catalog.values()].filter(p => !p.ruleset).map(p => p.key));
  const next = previous.filter(key => pending.delete(key)).concat([...pending]);
  if (JSON.stringify(previous) === JSON.stringify(next)) return console.log('索引已是最新。');
  if (!update) return console.log('索引有变化，运行 node tools/mods/check_mod.mjs --all --index 更新。');
  const tmp = index+'.'+process.pid+'.tmp';
  writeFileSync(tmp,JSON.stringify(next,null,2)+'\n',{flag:'wx'});
  renameSync(tmp,index);
  console.log('已更新 mods/plugins.json，共 '+next.length+' 个玩法模组。');
}
try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
