#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../mods/', import.meta.url));
const [id, name = id, ...extra] = process.argv.slice(2);
const help = '用法：node tools/mods/create_mod.mjs my-mod "模组名称"';
function create() {
  if (id === '--help') return console.log(help);
  if (!id || extra.length || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id) || Object.hasOwn(Object.prototype,id))
    throw Error(help + '\nID 以字母或数字开头，最多 64 位，可含短横线和下划线。');
  const dir = join(root,id);
  if (existsSync(dir) || existsSync(join(root,'official',id,'mod.json')))
    throw Error('已有同名目录或原版模组，未修改任何文件：' + id);
  mkdirSync(dir);
  mkdirSync(join(dir,'locales'));
  const write = (file,content) => writeFileSync(join(dir,file),content,{flag:'wx'});
  const json = (file,data) => write(file,JSON.stringify(data,null,2)+'\n');
  json('mod.json',{
    id,name:'name',description:'description',author:'author',version:'1.0.0',apiVersion:1,
    entry:'main.js',enabledByDefault:false,labels:'locales/strings.json',dependencies:[],
  });
  json('locales/strings.json',{
    'zh-Hans':{name,description:'点击战略地图上的模组按钮，查看本局打开次数。',author:'',count:'本局已打开 {n} 次',ok:'知道了'},
    en:{name:id,description:'Open the strategy map button to see the visit count.',author:'',count:'Visits this campaign: {n}',ok:'OK'},
  });
  write('main.js',`export function register(mod) {
  mod.ui.menu('faction', {
    id:'example',
    label:mod.t('name'),
    onClick({ state, ui }) {
      const n = (state.get('visits') ?? 0) + 1;
      state.set('visits',n);
      return ui.dialog({title:mod.t('name'),text:mod.t('count',{n}),choices:[mod.t('ok')]});
    },
  });
}
`);
  write('readme.md',`# ${name}

这个示例在战略地图上增加一个按钮，按存档记录点击次数。

在标题画面打开「模组管理」，启用「${name}」，应用并重新加载。开新局或读档后，点战略地图顶部的「${name}」。记录游戏并重新读档，计数会保留。
`);
  console.log('已创建 mods/'+id+'。检查并加入模组管理：node tools/mods/check_mod.mjs --all --index');
}
try { create(); } catch (error) { console.error(error.message); process.exitCode = 1; }
