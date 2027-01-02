import { strategists } from './strategists.js';
import { generals } from './generals.js';
import { ministers } from './ministers.js';
import { registerRulers } from './rulers.js';
import { portraits } from './art/roster.js';

const illustrated=new Set(portraits);
const folders={portrait:'portraits',halfbody:'halfbody',face:'faces'};
const campaigns=new Set(['356','318','284','260','230','heroes'].map(s=>'zhanguo-'+s));
function zhanguo({game}) {
  return isZhanguo(game.content);
}
function isZhanguo(source) {
  const {scenario,map}=source ?? {};
  return campaigns.has(scenario) && (map?.id ?? map)==='china-zhanguo';
}

const owners={
  butcher:'bai_qi', patience:'wang_jian', yanmen:'li_mu', fortress:'lian_po',
  wuSoldiers:'wu_qi', conqueror:'yue_yi', fireOx:'tian_dan', pillar:'xiang_yan',
  mafu:'zhao_she', general:'pang_juan', frontier:'meng_tian', breaker:'wang_ben',
  rescue:'sun_bin', reform:'shang_yang', horizontal:'zhang_yi', vertical:'su_qin',
  nearAttack:'fan_ju', empire:'li_si', jade:'lin_xiang_ru', law:'han_fei',
  emperor:'ying_zheng', mounted:'zhao_wu_ling_wang', surprise:'qi_wei_wang', talent:'yan_zhao_wang',
};
const plus=new Set(['pillar','mafu','general','frontier','breaker','nearAttack','empire','jade','law']);

export function register(mod) {
  mod.ui.officer.art?.(({source,key,kind})=>{
    if (!isZhanguo(source) || !illustrated.has(key) || !folders[kind]) return;
    const file=`art/${folders[kind]}/${key}.webp`;
    return mod.asset ? mod.asset(file) : new URL(file,import.meta.url).href;
  });
  strategists(mod);
  const abilities={...generals(mod,zhanguo),...ministers(mod,zhanguo)};
  for (const [id,owner] of Object.entries(owners)) {
    mod.traits.register({id,name:mod.t(id),personal:true,when:zhanguo,...abilities[id]});
    mod.traits.assign('zg_'+owner,id);
  }
  registerRulers(mod,zhanguo);
  mod.ui.officer.tabs(ctx=>{
    if (!zhanguo(ctx)) return;
    const {officerId,traits,ui:{h}}=ctx;
    const held=Object.keys(owners).filter(id=>traits.has(officerId,id));
    if (!held.length) return;
    return {label:held.map(id=>mod.t(id)).join(' · '),render:()=>h('div',{'data-zhanguo-hero':officerId},
      held.map(id=>h('p',{},h('b',{},plus.has(id) ? 'A+' : 'S'),' · ',mod.t(id+'.effect'))))};
  });
}
