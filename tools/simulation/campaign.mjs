import {readContent,read} from '../database/read_base.mjs';
import {scenarioCatalog} from '../../engine/core/entity/scenario.js';
import {setData} from '../../engine/core/game/game.js';

export async function loadCampaign(args=process.argv.slice(2)) {
  if(args.includes('--list')) {
    const catalog=await scenarioCatalog(read,{samples:true});
    for(const row of catalog) console.log(row.id,row.start.year,row.map?.id??row.map,row.name?.['zh-Hans']??row.name);
    process.exit(0);
  }
  const index=args.indexOf('--scenario');
  const scenario=index<0?undefined:args.splice(index,2)[1];
  const {data,source}=await readContent({scenario});
  setData(data,source);
  return {args,data,source};
}
