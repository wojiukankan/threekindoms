import { h, modal } from '../../ui/components/ui.js';
import { mods } from '../runtime.js';
import { t } from '../../i18n/i18n.js';

export function debugPanel() {
  const lines=[];
  for (const [type,entries] of mods.handlers) {
    lines.push(type);
    for (const {plugin,priority,stats} of entries) {
      const change = stats?.before == null ? '' : '   '+stats.before+' → '+stats.after;
      const timing = stats ? '   ×'+stats.count+'   '+stats.ms.toFixed(3)+' ms' : '';
      lines.push('  ['+priority+'] '+plugin.id+timing+change);
    }
  }
  const pages={
    plugins:[...mods.plugins.values()].map(p=>p.id+'  '+(p.version??'')).join('\n'),
    hooks:lines.join('\n'),
    errors:mods.errors.map(e=>e.id+' · '+e.message).join('\n'),
    data:JSON.stringify(mods.current?.mods??{},null,2),
  };
  return modal(t('plugins.debug'),close=>{
    const content=h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'50vh',overflow:'auto',textAlign:'left'}},pages.plugins||'—');
    return [h('div',{},...Object.entries(pages).map(([key,text])=>
      h('button',{class:'btn','data-debug':key,onclick:()=>{content.textContent=text||'—';content.scrollTop=0;}},t('plugins.debug_'+key)))),
      content,h('div',{class:'foot'},h('button',{class:'btn',onclick:()=>close(null)},t('plugins.back')))];
  },{wide:true,id:'mod-debug'});
}
