import { displayName } from './library.js';
import { stats, total, budget, maximum } from './attributes.js';

export function officerEditor(mod, G, ui, opening) {
  const { h, panel, avatar, t } = ui;
  const portraits = opening.officers.filter(o => !o.clone && !o.placeholder && o.appear !== 'absent');
  const traits = mod.providers.get('peerless-officers.choices', null).flat();
  const traitName = pick => traits.find(x => x.id === pick.peerlessTrait)?.name;
  // Keep the numeric fallback for library entries made in a different scenario.
  const portraitId = pick => portraits.find(o => o.key === pick.artKey)?.id
    ?? portraits.find(o => G.artOf(o.id) === pick.art)?.id
    ?? opening.officers.find(o => !o.clone && G.artOf(o.id) === pick.art)?.id ?? portraits[0].id;

  function gallery(selected) {
    return panel(mod.t('portrait'), close => {
      const grid = h('div', { class:'found-gallery' });
      const search = h('input', { class:'found-field', type:'search', placeholder:mod.t('officer_name'), oninput:draw });
      function draw() {
        const rows = portraits.filter(o => G.nameMatches(o.id, search.value));
        grid.replaceChildren(...rows.map(o => {
          const img = avatar(o.id);
          img.loading = 'lazy';
          return h('button', { class:'btn', 'aria-pressed':String(o.id === selected),
            onclick:() => close(o) }, img, h('span', {}, G.name(o.id)));
        }));
        grid.scrollTop = 0;
        if (!rows.length) grid.append(h('p', {}, mod.t('no_candidates')));
      }
      draw();
      return [h('div', { class:'row' }, search), grid,
        h('div', { class:'foot' }, h('button', { class:'btn', onclick:() => close(null) }, t('ui.cancel')))];
    }, { id:'found-portraits', wide:true });
  }

  function editOfficer(current) {
    return panel(mod.t(current ? 'edit' : 'create_officer'), close => {
      let face = current ? portraitId(current) : portraits[0].id;
      let art = current?.art ?? G.artOf(face), artKey = current ? current.artKey : portraits[0].key;
      const portrait = h('button', { class:'btn found-portrait', onclick:async () => {
        const choice = await gallery(face);
        if (!choice) return;
        face = choice.id;
        art = G.artOf(face);
        artKey = choice.key;
        portrait.replaceChildren(avatar(face), mod.t('portrait'));
      } }, avatar(face), mod.t('portrait'));
      const field = h('input', { class:'found-field', value:current?.name ?? '', placeholder:mod.t('officer_name'),
        oninput:() => { save.disabled = !field.value.trim(); } });
      const values = {};
      const remaining = h('b', { class:'found-remaining', role:'status' });
      function refresh() {
        remaining.textContent = mod.t('remaining', { n:budget - total(values), budget });
      }
      const controls = stats.map(key => {
        const title = t('saveedit.' + key);
        const attrs = { min:1, max:maximum, value:current?.[key] ?? (key === 'hp' ? 70 : 60), 'aria-label':title };
        const slider = h('input', { ...attrs, type:'range', oninput:() => change(slider.valueAsNumber) });
        const number = h('input', { ...attrs, type:'number', class:'found-field',
          oninput:() => { if (number.value) change(number.valueAsNumber); },
          onblur:() => { number.value = slider.value; } });
        function change(value) {
          const available = budget - total(values) + values[key];
          values[key] = Math.max(1, Math.min(maximum, available, Math.round(value)));
          slider.value = values[key];
          if (number.valueAsNumber !== values[key]) number.value = values[key];
          refresh();
        }
        values[key] = slider.valueAsNumber;
        return h('div', { class:'found-stat' }, h('span', {}, title), slider, number);
      });
      refresh();
      const effect = h('small', { class:'found-effect' });
      const trait = h('select', { class:'found-field', 'aria-label':mod.t('trait'), onchange:describe },
        h('option', { value:'' }, mod.t('none')),
        ...traits.map(x => h('option', { value:x.id }, x.name + ' · ' + x.rank)));
      trait.value = current?.peerlessTrait ?? '';
      function describe() {
        effect.textContent = traits.find(x => x.id === trait.value)?.effect ?? '';
      }
      describe();
      const save = h('button', { class:'btn primary', disabled:!current, onclick:() =>
        close({ ...current, name:displayName(field.value.trim()), art, artKey, ...values,
          peerlessTrait:traits.length ? trait.value : current?.peerlessTrait }) }, mod.t('save'));
      return [h('div', { class:'row found-face' }, portrait, field),
        h('div', { class:'row' }, remaining, h('small', {}, mod.t('limits'))), ...controls,
        traits.length ? h('label', { class:'row' }, mod.t('trait'), trait) : h('p', {}, mod.t('inactive')),
        effect, h('div', { class:'foot' },
          h('button', { class:'btn', onclick:() => close(null) }, t('ui.cancel')), save)];
    }, { id:'create-officer' });
  }
  return { editOfficer, portraitId, traitName };
}
