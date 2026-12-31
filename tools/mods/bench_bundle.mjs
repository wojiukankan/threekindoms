// Node-only CPU measurements. No disk reads, module execution or rendering in timed loops.
import {readFileSync} from 'node:fs';
import {unpack} from '../../engine/mod/archive.js';
import {activeComponents} from '../../engine/mod/library.js';

const bytes=readFileSync(new URL('../../docs/mod/examples/ten-cities/ten-cities.zip',import.meta.url));
const bundles=Array.from({length:20},(_,i)=>({...unpack(bytes),id:'copy-'+i}));
function profile(label,run) {
  for(let i=0;i<30;i++) run();
  const samples=Array.from({length:300},()=>{
    const start=performance.now();
    run();
    return performance.now()-start;
  }).sort((a,b)=>a-b);
  console.log(label,'median',samples[149].toFixed(3),'ms, p95',samples[284].toFixed(3),'ms');
}
console.log(process.version,process.platform,process.arch,bytes.length,'bytes');
profile('unpack one bundle',()=>unpack(bytes));
profile('resolve 20 bundles with 4 shared components',()=>activeComponents(bundles));
