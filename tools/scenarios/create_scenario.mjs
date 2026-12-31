import {cpSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const base=fileURLToPath(new URL('../../scenarios/',import.meta.url));
export function createScenario(id,from='vanilla-189',out=base) {
  const dir=join(out,id);
  mkdirSync(dir);
  cpSync(join(base,from),dir,{recursive:true});
  const file=join(dir,'scenario.json'), m=JSON.parse(readFileSync(file));
  if(m.shared) for(const f of ['events.json','officers.json','strategy.json'])
    cpSync(join(base,m.shared,f),join(dir,f));
  delete m.shared; delete m.sample;
  if(m.labels) {
    const path=join(dir,m.labels), labels=JSON.parse(readFileSync(path));
    labels[m.name]={'zh-Hans':id,en:id};
    writeFileSync(path,JSON.stringify(labels,null,2)+'\n');
  }
  writeFileSync(file,JSON.stringify({...m,id,name:m.labels?m.name:id,author:'',version:'1.0.0'},null,2)+'\n');
  return dir;
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [id,from]=process.argv.slice(2);
  if(id) console.log(createScenario(id,from));
  else console.log('create_scenario.mjs <id> [template]');
}
