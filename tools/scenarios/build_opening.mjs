// Regenerate a release from the pinned source excerpt and the local design choices.
import {mkdirSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {componentDir,read as local} from '../database/read_base.mjs';
import {convertOpening,read,sourceDir} from './convert_openings.mjs';

const source=file=>read(join(sourceDir,file+'.json'));
export function buildOpening(id,out) {
  const info=source('source'),map=source('mapping'),extras=source('guests'),recipe=source(id);
  const row=source('selected').find(r=>info.openings[r.id]===id);
  const opening=convertOpening(row,map);
  const {start,aging,houses,positions}=opening;
  const dir=out ? join(out,'scenarios',id) : componentDir('scenarios',id);
  const version='1.0.1',author='Three Kingdoms HD-2D';
  const base=k=>local('scenarios/vanilla-189/'+k+'.json');
  const templates=local('database/officers/index.json'),territory=local('maps/vanilla-30/cities.json');
  const ranks=base('officers'),cities=base('cities'),strategy=base('strategy');
  const units=new Map(templates.map(o=>[o.key,o]));
  const names={};
  for (const lang of ['zh-Hans','en']) names[lang]=local('database/locales/'+lang+'/officer.json');
  const labels={'zh-Hans':{},en:{}};
  const addOfficers=[];
  for(const {key,like,name} of Object.values(map.officers)) {
    if(!like||!positions.some(p=>p.person===key)) continue;
    const {en,...stats}=extras[key];
    const extra={key,like,art:like,...stats};
    addOfficers.push(extra);
    units.set(key,extra);
    labels['zh-Hans']['officer.'+key]=name;
    labels.en['officer.'+key]=en;
  }
  const factions=houses.map(({ruler},i)=>{
    for(const lang of Object.keys(names)) {
      const key='officer.'+ruler;
      labels[lang]['faction.'+ruler]=labels[lang][key]??names[lang][key];
    }
    return {id:i,key:ruler,ruler,like:recipe.profiles[i]};
  });
  for(const [a,b,months] of recipe.alliances) (factions[a].alliance??={})[b]=months;
  const scenario={id,version,name:'name',description:'description',author,labels:'locales/summary.json',
    sample:true,start,map:'vanilla-30',ruleset:'vanilla',cityCount:territory.length,
    factions,addOfficers,houseOrder:factions.map(f=>f.id),balance:{aging},
    recommended:['corps','domestic-exp','growth-stats'],locales:{'zh-Hans':'locales/zh-Hans.json',en:'locales/en.json'}};
  const events={search_table:{},join_table:{},succession:Object.fromEntries(recipe.heirs.map((keys,i)=>[i,keys]))};
  strategy.turn_orders=factions.map((_,n)=>factions.map((f,i)=>(i+n)%factions.length));
  strategy.search_preference={};
  const roster=[],stationed=new Set();
  for(const c of cities) {
    const city=territory[c.id].key;
    const onsite=positions.filter(p=>(recipe.moves[p.person]??p.city)===city);
    const seat=houses.find(h=>h.capital===city);
    const owner=seat?.id??onsite[0]?.house??recipe.posts?.[city];
    const soldiers=[...onsite.map(p=>p.person),...(recipe.reinforcements[city]??[])];
    if(seat) {
      const index=soldiers.indexOf(seat.ruler);
      if(index>0) soldiers.unshift(...soldiers.splice(index,1));
    }
    c.faction=owner==null?7:houses.findIndex(h=>h.id===owner);
    c.officers=soldiers;
    if(owner==null) continue;
    c.gold=Math.max(c.gold,seat?360:190);
    c.rice=Math.max(c.rice,seat?650:350);
    for(const key of soldiers) {
      const template=units.get(key), rank=ranks[template.id], ruler=key===seat?.ruler;
      stationed.add(key);
      roster.push({key,appear:'initial',year:start.year,city,faction:c.faction,loyalty:ruler?100:Math.max(75,rank?.loyalty??90),
        level:rank?.level??3,exp:rank?.exp??2000,weapon:rank?.weapon??0,armor:rank?.armor??0,
        soldiers:ruler?1000:seat?600:500});
    }
  }
  // Remaining search candidates keep their local equipment, city and relative order.
  // No automatic transfers or heirs from a different historical lineup.
  for(const [city,ids] of Object.entries(base('events').search_table)) {
    const queue=[];
    for(const index of ids) {
      const {key,death}=templates[index];
      if(stationed.has(key)||death<start.year) continue;
      const r=ranks[index];
      const year=aging?Math.max(start.year,r.year):start.year;
      if(year>death) continue;
      queue.push(key);
      roster.push({...r,year});
    }
    if(queue.length) events.search_table[city]=queue;
  }
  const save=(file,data)=>writeFileSync(file,JSON.stringify(data,null,2)+'\n');
  mkdirSync(join(dir,'locales'),{recursive:true});
  for(const [name,data] of Object.entries({scenario,cities,officers:roster,events,strategy})) save(join(dir,name+'.json'),data);
  save(join(dir,'locales/summary.json'),{name:recipe.name,description:recipe.description});
  for(const [lang,strings] of Object.entries(labels)) save(join(dir,'locales',lang+'.json'),strings);
  const doc='# '+recipe.name['zh-Hans']+'\n\n'+recipe.description['zh-Hans']+'\n\n'+recipe.notes+
    '\n\n在「模组管理」导入 `ctxpilot-scenarios.zip` 或单独的 `'+id+'.zip`，点「应用并重新加载」，在「新的征程」选择本剧本。复用原版 30 城地图和规则，存档独立。可搭配军团自治、内政经验、成长强化。\n\n'+
    '## 来源\n\nCtxPilot · ['+info.project.split('/').pop()+']('+info.project+'/tree/'+info.commit+'/'+info.directory+') · MIT。参考 scenarios.json 第 '+row.id+' 号开局的人物与据点，按 officers.json 和 cities.json 编号对照。兵力、经济、继承与在野人才按本项目重配。没有移植其脚本、素材和事件链。许可原文见随剧本发布的 LICENSE。\n';
  // An explicit standalone export owns its manifest. Refreshing a component never replaces the collection.
  if (out && !existsSync(join(out,'bundle.json'))) {
    save(join(out,'bundle.json'),{id,version,author,name:recipe.name,description:recipe.description,scenarios:[id]});
    writeFileSync(join(out,'README.md'),doc);
  }
  writeFileSync(join(dir,'README.md'),doc);
  copyFileSync(join(sourceDir,'LICENSE'),join(dir,'LICENSE'));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) buildOpening(process.argv[2]);
