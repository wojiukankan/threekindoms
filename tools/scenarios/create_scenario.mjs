import {cpSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root,componentDir} from '../database/read_base.mjs';
import {addComponent} from '../database/content.mjs';

export function createScenario(id,from='vanilla-189',out) {
  const project=join(root,'mods',id);
  const parent=out??join(project,'scenarios');
  mkdirSync(parent,{recursive:true});
  const dir=join(parent,id);
  mkdirSync(dir);
  cpSync(componentDir('scenarios',from),dir,{recursive:true});
  const file=join(dir,'scenario.json'), m=JSON.parse(readFileSync(file));
  if(m.shared) for(const f of ['events.json','officers.json','strategy.json'])
    cpSync(join(componentDir('scenarios',m.shared),f),join(dir,f));
  delete m.shared; delete m.sample;
  if(m.labels) {
    const path=join(dir,m.labels), labels=JSON.parse(readFileSync(path));
    labels[m.name]={'zh-Hans':id,en:id};
    writeFileSync(path,JSON.stringify(labels,null,2)+'\n');
  }
  writeFileSync(file,JSON.stringify({...m,id,name:m.labels?m.name:id,author:'',version:'1.0.0'},null,2)+'\n');
  if (!out) addComponent(project,'scenarios',id);
  return dir;
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [id,from]=process.argv.slice(2);
  if(id) console.log(createScenario(id,from));
  else console.log('create_scenario.mjs <id> [template]');
}
