import { h } from '../../ui/components/ui.js';
import { locale, t } from '../../i18n/i18n.js';
import { scopedText } from '../../i18n/bundle-hant.js';

// The manager owns the draft. Updating a field, a preset or the defaults
// changes only that draft until the manager's existing Apply action.
export function settings(p,draft) {
  const entries = Object.entries(p.settings ?? {});
  if (!entries.length) return null;
  const text = value => typeof value === 'object' && value ?
    value[locale()] ?? value['zh-Hans'] ?? value.en ?? '' : p.labels?.[value] ?? String(value ?? '');
  const label = value => scopedText(p,text(value));
  const setters = new Map(), groups = new Map(), fields = [];
  const valueOf = key => draft.settings[key] ?? p.settings[key].default;

  function control(key,s) {
    const name = text(s.name) || key;
    const attrs = { 'aria-label':name, 'data-setting':key };
    let node, show;
    if (s.type==='boolean') {
      node = h('button',{class:'mod-switch',...attrs,onclick:()=>set(!valueOf(key))},
        h('span',{class:'mod-track','aria-hidden':'true'}));
      show = value => { node.setAttribute('aria-pressed',String(value)); return value; };
    } else if (s.type==='enum') {
      const options = (s.options ?? []).map(option =>
        typeof option === 'object' ? option : {value:option,name:option});
      node = h('select',{...attrs,onchange:()=>set(options[node.selectedIndex].value)},
        options.map(o=>h('option',{value:String(o.value)},label(o.name ?? o.value))));
      show = value => {
        const selected = options.findIndex(o=>o.value===value);
        node.selectedIndex = selected < 0 ? options.findIndex(o=>o.value===s.default) : selected;
        return options[node.selectedIndex]?.value ?? s.default;
      };
    } else {
      const range = s.type==='range' || s.type==='slider', percent = s.type==='percent';
      const min = s.min ?? (percent || range ? 0 : undefined);
      const max = s.max ?? (percent || range ? 100 : undefined);
      const input = h('input',{type:range?'range':'number',...attrs,min,max,step:s.step,value:valueOf(key)});
      const output = range && h('output');
      show = value => {
        input.value = Number.isFinite(value) ? value : s.default;
        const n = input.valueAsNumber;
        input.value = Number.isFinite(n) && !input.validity.stepMismatch
          ? Math.min(max ?? Infinity,Math.max(min ?? -Infinity,n)) : s.default;
        if (output) output.textContent = input.value;
        return input.valueAsNumber;
      };
      input.addEventListener(range?'input':'change',()=>set(input.valueAsNumber));
      const step = delta => h('button',{class:'mod-step','aria-label':name + (delta>0?' +':' −'),onclick:()=>{
        input.stepUp(delta);
        set(input.valueAsNumber);
      }},delta>0?'+':'−');
      node = range ? h('div',{class:'mod-slider'},input,output) :
        h('div',{class:'mod-number'},step(-1),input,percent && h('span',{},'%'),step(1));
    }
    function set(value) { draft.settings[key] = show(value); }
    setters.set(key,set);
    show(valueOf(key));
    return h('div',{class:'mod-field'+(s.description?' mod-described':'')},
      h('span',{},scopedText(p,name)),node,
      s.description && h('small',{},label(s.description)));
  }

  for (const [key,s] of entries) {
    const field = control(key,s);
    if (!s.group) { fields.push(field); continue; }
    const name = text(s.group);
    if (!groups.has(name)) {
      const group = h('div',{class:'mod-setting-group',role:'group','aria-label':name},
        h('b',{},scopedText(p,name)));
      fields.push(group);
      groups.set(name,group);
    }
    groups.get(name).append(field);
  }
  const presets = Array.isArray(p.presets) && p.presets.length ? h('div',{class:'mod-presets'},
    h('span',{},t('plugins.presets')),p.presets.map(preset=>h('button',{
      class:'btn mini','data-preset':preset.id,onclick:()=>{
        for (const [key,value] of Object.entries(preset.settings ?? {})) setters.get(key)?.(value);
      },
    },label(preset.name ?? preset.id)))) : null;
  return h('div',{class:'mod-settings',role:'group','aria-label':t('plugins.settings')},
    presets,...fields,h('button',{class:'mod-help',onclick:()=>{
      for (const [key,s] of entries) setters.get(key)(s.default);
    }},t('plugins.default')),
    h('small',{},t('plugins.configHint')));
}
