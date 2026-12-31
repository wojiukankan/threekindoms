import {singleBundle} from '../mods/bundle.mjs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const base=fileURLToPath(new URL('../../scenarios/',import.meta.url));
export function scenarioZip(id,out,root=base) {
  return singleBundle('scenarios',id,root,out);

}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [id,out]=process.argv.slice(2);
  if(id) console.log(scenarioZip(id,out??id+'.zip').length,'bytes');
  else console.log('build_scenario_zip.mjs <id> [file.zip]');
}
