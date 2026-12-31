import {execFileSync} from 'node:child_process';
import {readdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const base=fileURLToPath(new URL('../../scenarios/',import.meta.url));
export function scenarioZip(id,out,root=base) {
  const dir=join(root,id);
  const files=readdirSync(dir,{recursive:true,withFileTypes:true})
    .filter(e=>e.isFile()&&!e.name.startsWith('.')).map(e=>relative(dir,join(e.parentPath,e.name))).sort();
  const bytes=execFileSync('zip',['-q','-X','-','-@'],{cwd:dir,input:files.join('\n')+'\n',maxBuffer:128*1024*1024});
  if(out) writeFileSync(out,bytes);
  return bytes;
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [id,out]=process.argv.slice(2);
  if(id) console.log(scenarioZip(id,out??id+'.zip').length,'bytes');
  else console.log('build_scenario_zip.mjs <id> [file.zip]');
}
