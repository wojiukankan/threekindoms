import { mods } from '../runtime.js';
import { h, modal } from '../../ui/components/ui.js';

export function slot(name,game,detail) {
  if (!mods.has(name)) return [];
  return mods.provide(name,game,detail).flat().filter(Boolean).map(item=>{
    if (item instanceof Node || typeof item === 'string') return item;
    if (item.render) return h('button',{class:'btn mini',onclick:()=>modal(item.label,close=>[
      item.render(close), h('div',{class:'foot'},h('button',{class:'btn',onclick:()=>close(null)},'OK')),
    ])},item.label);
    return h('span',{class:'tagc'},item.label,' ',item.value);
  });
}

// Resolve providers once per HUD refresh. Only the projection depends on camera movement.
export function mapLayer(game,strategy) {
  if (!mods.has('map.*')) return null;
  const layer=h('div',{class:'mod-map',style:{position:'fixed',inset:'0',pointerEvents:'none'}},
    ...slot('map.overlays',game,{strategy}));
  const markers=[];
  for (const m of mods.provide('map.markers',game,{strategy}).flat()) {
    if (!game.cities[m?.cityId]) continue;
    const el=h('span',{class:'tagc',style:{position:'absolute',left:'0',top:'0'}},m.label);
    layer.append(el);
    markers.push({el,id:m.cityId});
  }
  function project() {
    if (!layer.isConnected) return;
    for (const {el,id} of markers) {
      const {x,y,off}=strategy.screenOfCity(id);
      el.hidden=off;
      el.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-180%)';
    }
    requestAnimationFrame(project);
  }
  if (markers.length) requestAnimationFrame(project);
  return layer;
}
