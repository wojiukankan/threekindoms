import { SERVING, RONIN, rng } from '../../../../engine/core/game/context.js';
import { registerClones } from '../../../../engine/core/save/records.js';
import { mods } from '../../../../engine/mod/runtime.js';

export function warring(g) {
  const {map,scenario}=g.content??{};
  const key=map?.id??map;
  return (key==='china-zhanguo' && /^zhanguo-(356|318|284|260|230|heroes)$/.test(scenario))
    || (key==='japan-sengoku' && /^japan-sengoku-(1551|1560|1570|1582|1600)$/.test(scenario));
}
const active = g => g.officers.reduce((n,o)=>n+Number(o.status===SERVING),0);
const tier = n => n>=180 ? 0 : n>=150 ? 1 : n>=120 ? 2 : n>=90 ? 3 : 4;
export const mortality = g => warring(g) ? [1,.8,.5,.25,.1][tier(active(g))] : 1;

const families = ['杜 田 申 孟 石 季 公孙 司马 景 邢 陈 武 韩 赵 吴 林 郑 伍 唐 易 蒋 邓 吕 余',
  '木村 川田 青山 小松 池田 山口 松井 中野 平井 高田 大川 林 下村 水野 岩井 森 奥村 井口 堀内 西川 三浦 北村 大野 山本'];
const given = ['承 达 宣 彦 弘 绍 之 德 安 博 景 信 修 文 明 毅 廉 昭 成 平 贤 敬 远 宁',
  '信 宗 景 义 政 直 兼 盛 胜 忠 秀 康 利 行 元 贞 光 正 清 广 长 重 為 良'];
function localName(g,serial) {
  const jp=Number(g.content.scenario.startsWith('japan-'));
  const a=families[jp].split(' '), b=given[jp].split(' ');
  const i=(serial*521+37)%(a.length*b.length*b.length);
  const first=Math.floor(i/a.length)%b.length;
  const last=(first+1+Math.floor(i/a.length/b.length))%b.length;
  return a[i%a.length]+b[first]+b[last];
}

const hasRoom = c => c.officers.length<10;
const canReceive = cities => cities.some(hasRoom);

// Use the existing save-local extra officer slots. No scenario roster or debut queue is changed.
export function replenish(g) {
  const joined=[];
  if (!warring(g)) return joined;
  const r=rng(g), count=[0,4,8,12,20][tier(active(g))];
  if (!count) return joined;
  const houses=g.factions.filter(f=>f.ruler!=null).map(f=>g.cities.filter(c=>c.faction===f.id && hasRoom(c))).filter(cs=>cs.length);
  let pool=[];
  for (let i=0;i<count && houses.length;i++) {
    // Other allocations can fill a house while it waits in this rotation.
    pool=pool.filter(canReceive);
    if (!pool.length) pool=houses.filter(canReceive);
    if (!pool.length) break;
    const [cities]=pool.splice(r(pool.length),1);
    const c=cities.reduce((a,b)=>a.officers.length<b.officers.length ? a : b);
    const id=g.officers.length, level=1+r(3), age=18+r(13), hp=70+r(21);
    const recruit=i%3!==2;
    const o={id,localName:localName(g,g.clones?.length??0),art:1+r(220),debut:g.year,origin:c.id,birth:g.year-age,death:g.year-age+60+r(21),
      hp,maxHp:hp,war:35+r(44),int:35+r(44),virtue:40+r(46),loyalty:65+r(21),level,exp:(level-1)*1000,
      soldiers:0,weapon:0,armor:0,army:'plain',loc:c.id,status:RONIN};
    g.officers.push(o);
    (g.clones??=[]).push(id);
    registerClones({officers:g.officers,clones:[id]});
    mods.emit('officer.created',g,{officer:o,source:'local'});
    if (recruit && hasRoom(c)) {
      mods.emit('officer.beforeRecruit',g,{officer:o,city:c,source:'auto'});
      // If the last slot was taken during the hook, the newcomer stays local and available.
      if (!hasRoom(c)) continue;
      if (c.faction===g.player) joined.push(id);
      o.status=SERVING;
      c.officers.push(id);
      mods.emit('officer.recruited',g,{officer:o,city:c});
    }
  }
  return joined;
}
