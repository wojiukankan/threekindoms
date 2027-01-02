import { h,modal } from '../components/ui.js';
import { t,locale,table,formatYear } from '../../i18n/i18n.js';
import { scopedText } from '../../i18n/bundle-hant.js';
import { campaignPlan } from '../../mod/order.js';
import { rulesetId } from '../../core/ruleset.js';
import { missingCapabilities } from '../../mod/bundle.js';
import { assemble } from '../../core/entity/assembly.js';

export const label=value=>typeof value==='string'?value:value?.[locale()]??value?.['zh-Hans']??value?.en??'';
export function switchCampaign(id,action='') {
  const url=new URL(location.href);
  url.searchParams.set('scenario',id);
  url.searchParams.set('pack','none');
  if(action) url.searchParams.set('campaignAction',action);
  location.replace(url);
}

function preview(data,row) {
  const keyName=k=>data.strings?.[locale()]?.[k]??data.strings?.['zh-Hans']?.[k]??table(locale())[k]??table('zh-Hans')[k]??k;
  const houses=data.factions.filter(f=>f.ruler!=null);
  const canvas=h('canvas',{width:540,height:288,'aria-hidden':'true'});
  const ctx=canvas.getContext('2d');
  const coords=(key,span)=>{
    const values=data.cities.map(c=>c[key]), min=Math.min(...values), max=Math.max(...values);
    return value=>16+(value-min)*span/(max-min||1);
  };
  const x=coords('lon',508),y=coords('lat',256);
  const pos=c=>[x(c.lon),288-y(c.lat)];
  const color=f=>f===7?'#928978':'hsl('+((f*137+32)%360)+',65%,68%)';
  ctx.strokeStyle='#97845e';
  for(const c of data.cities) for(const n of c.roads) if(n>c.id) {
    ctx.beginPath(); ctx.moveTo(...pos(c)); ctx.lineTo(...pos(data.cities[n])); ctx.stroke();
  }
  for(const c of data.cities) {
    ctx.fillStyle=color(c.faction); ctx.beginPath(); ctx.arc(...pos(c),7,0,Math.PI*2); ctx.fill();
  }
  const legend=houses.map(f=>{
    const owned=data.cities.filter(c=>c.faction===f.id);
    const people=owned.reduce((n,c)=>n+c.officers.length,0);
    const ruler=keyName('officer.'+data.officers[f.ruler].key), house=keyName('faction.'+f.key);
    const display=house===ruler||house==='faction.'+f.key?ruler:house+' · '+ruler;
    return h('div',{},h('b',{style:{color:color(f.id)}},scopedText(row,display,'scenario')),
      h('small',{},t('campaign.troops',{cities:owned.length,people})));
  });
  return h('div',{class:'campaign-preview'},canvas,h('div',{},legend));
}

export function chooseCampaign(rows,current,read,catalog,prefs,rulesets) {
  let selected, pending;
  return modal(t('campaign.title'),close=>{
    const list=h('div',{class:'campaign-list'}),detail=h('div',{class:'campaign-detail'});
    const go=h('button',{class:'btn primary','data-campaign-go':1,onclick:()=>close(selected.id)},t('campaign.next'));
    async function show(row) {
      selected=row; go.disabled=true;
      for(const b of list.children) b.setAttribute('aria-pressed',String(b.dataset.campaign===row.id));
      detail.replaceChildren(h('h4',{},scopedText(row,label(row.name),'scenario')),h('p',{},scopedText(row,label(row.description),'scenario')));
      const {required,recommended,missing}=campaignPlan(row,catalog,prefs);
      if (row.author) detail.append(h('small',{},t('campaign.author',{who:label(row.author)})));
      const describe=id=>label(catalog.find(p=>p.id===id)?.name)||id;
      for(const [kind,ids] of Object.entries({required,recommended,missing})) {
        if(ids.length) detail.append(h('div',{},t('campaign.'+kind,{list:ids.map(describe).join(' · ')})));
      }
      const id=rulesetId(row.ruleset), rules=rulesets?.get(id);
      if (rulesets && !rules) {
        pending=null;
        detail.append(h('p',{},t('plugins.restoreRules',{id})));
        return;
      }
      if (rules) {
        detail.append(h('small',{},t('plugins.ruleset'),scopedText(rules,label(rules.name)||id,'ruleset')));
        for (const p of catalog) if (required.includes(p.id) || (prefs[p.id]?.enabled ?? p.enabledByDefault)) {
          const needs=missingCapabilities(p,rules);
          if (needs.length) detail.append(h('p',{},describe(p.id),' · ',t('plugins.capabilityGap',{list:needs.join(', ')})));
        }
      }
      const job=pending=assemble(read,{scenario:row.id});
      try {
        const {data}=await job;
        if(job!==pending) return;
        detail.append(h('small',{},t('campaign.detail',{year:formatYear(row.start.year),map:row.map?.id??row.map,
          houses:data.factions.filter(f=>f.ruler!=null).length,cities:data.cities.length})),preview(data,row));
        go.disabled=false;
      } catch(e) {
        if(job===pending) detail.append(h('p',{},t('campaign.error'),' · ',e.message));
      }
    }
    for(const row of rows) list.append(h('button',{class:'btn','data-campaign':row.id,onclick:()=>show(row)},
      scopedText(row,label(row.name),'scenario'),h('small',{},formatYear(row.start.year))));
    show(rows.find(row=>row.id===current)??rows[0]);
    return [h('div',{class:'campaign-columns'},list,detail),h('div',{class:'foot'},
      h('button',{class:'btn',onclick:()=>close(null)},t('ui.cancel')),go)];
  },{id:'campaign',wide:true});
}

export function pickCampaignRecord(entries) {
  return modal(t('campaign.records'),close=>[
    h('div',{class:'campaign-list',style:{maxHeight:'52vh'}},entries.map(({row,count,battle,missing})=>{
      const attrs={class:'btn','data-record-source':row.id};
      const slots=h('small',{},t('campaign.slots',{n:count}),battle?' · '+t('campaign.battle'):'');
      if (!missing) return h('button',{...attrs,onclick:()=>close(row.id)},scopedText(row,label(row.name),'scenario'),slots);
      const {scenario,map,pack,ruleset}=missing;
      return h('button',{...attrs,disabled:true,'data-record-missing':scenario?'scenario':ruleset?'ruleset':'pack',
        style:{opacity:1,overflowWrap:'anywhere'}},label(row.name),slots,
        ruleset && h('small',{},t('plugins.restoreRules',{id:ruleset})),
        scenario && h('small',{},t('campaign.restoreScenario',{scenario,map})),
        pack && h('small',{},t('campaign.restorePack',{pack})));
    })),
    h('div',{class:'foot'},h('button',{class:'btn',onclick:()=>close(null)},t('ui.cancel'))),
  ],{id:'campaign-records'});
}
