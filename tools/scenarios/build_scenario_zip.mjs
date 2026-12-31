import {singleBundle} from '../mods/bundle.mjs';
import {prepareBundleTables} from '../i18n/zh_hant_table.mjs';
import {resolve,join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {componentDir} from '../database/read_base.mjs';

export function scenarioZip(id,out,parent) {
  const dir=parent??dirname(componentDir('scenarios',id));
  return singleBundle('scenarios',id,dir,out);
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [id,out]=process.argv.slice(2);
  if(id) {
    await prepareBundleTables();
    const path=out??join('dist/mods','scenario-'+id+'.zip');
    console.log(path,scenarioZip(id,path).length,'bytes');
  }
  else console.log('build_scenario_zip.mjs <id> [file.zip]');
}
