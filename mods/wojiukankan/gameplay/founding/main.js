import { readLibrary, saveOfficer, deleteOfficer } from './library.js';
import { foundingChoices, startFaction } from './opening.js';
import { stats } from './attributes.js';
import { officerEditor } from './editor.js';

export function register(mod) {
  mod.ui.menu('setup.actions', {
    id: 'found', label: mod.t('title'),
    async onClick({ G, ui, opening, launch }) {
      const scenario = opening();
      const picks = await foundingDialog(mod, G, ui, scenario);
      if (picks) startFaction(G, scenario, launch, picks);
    },
  });
}

function foundingDialog(mod, G, ui, opening) {
  const { name, nameMatches, cityName } = G;
  const { h, panel: modal, avatar } = ui;
  const { t } = ui;
  const label = pick => Number.isInteger(pick) ? name(pick) : pick.name;

  const { cities, officers } = foundingChoices(opening, G);
  const { editOfficer, portraitId, traitName } = officerEditor(mod, G, ui, opening);
  return modal(mod.t('title'), close => {
    const notice = h('div', { class: 'found-notice', role: 'status' });
    let library = [];
    try { library = readLibrary(); }
    catch { notice.textContent = mod.t('read_error'); }
    const team = new Set();
    let ruler = null;
    const city = h('select', { class: 'found-field', 'aria-label': mod.t('free_city') },
      ...cities.map(c => h('option', { value: c.id },
        cityName(c.id) + '  ·  ' + ['gold', 'rice', 'reserve'].map(k => t('game.stat_' + k) + ' ' + c[k]).join('   '))));
    const summary = h('div', { class: 'found-summary' });
    const list = h('div', { class: 'found-list' });
    const search = h('input', { class: 'found-field', type: 'search', placeholder: mod.t('officer_name'), oninput: draw });
    async function edit(current) {
      const entry = await editOfficer(current);
      if (!entry) return;
      // Preserve object identity so editing a selected ruler or retainer keeps the selection.
      const pick = current ?? {};
      Object.assign(pick, entry);
      delete pick.adjusted;
      try {
        Object.assign(pick, saveOfficer(pick));
        notice.textContent = mod.t('saved');
      } catch { notice.textContent = mod.t('write_error'); }
      if (!current) library.unshift(pick);
      search.value = '';
      if (!current) list.scrollTop = 0;
      draw();
    }
    function remove(pick) {
      const index = library.indexOf(pick);
      const wasRuler = ruler === pick, wasRetainer = team.has(pick);
      try { if (pick.key) deleteOfficer(pick); }
      catch { notice.textContent = mod.t('delete_error'); return; }
      library.splice(index, 1);
      if (wasRuler) ruler = null;
      team.delete(pick);
      const undo = h('button', { class: 'btn mini', onclick: () => {
        try { Object.assign(pick, saveOfficer(pick)); }
        catch { notice.textContent = mod.t('write_error'); }
        library.splice(index, 0, pick);
        if (wasRuler && ruler == null) ruler = pick;
        if (wasRetainer && team.size < 9) team.add(pick);
        if (pick.key && notice.contains(undo)) notice.replaceChildren();
        draw();
      } }, mod.t('undo'));
      notice.replaceChildren(mod.t('deleted', { name: pick.name }), undo);
      draw();
    }

    const create = h('button', { class: 'btn', onclick: () => edit() }, mod.t('create_officer'));
    const start = h('button', { class: 'btn primary', disabled: true, onclick: () =>
      close({ city: Number(city.value), ruler, officers: [...team] }) }, t('setup.start'));
    function row(pick) {
      const custom = !Number.isInteger(pick);
      const o = custom ? pick : opening.officers[pick];
      const actions = h('div', { class: 'found-actions' });
      if (custom) actions.append(
        h('button', { class: 'btn', onclick: () => edit(pick) }, mod.t('edit')),
        h('button', { class: 'btn', onclick: () => remove(pick) }, mod.t('delete')));
      if (cities.length) actions.append(
        h('button', { class: 'btn', 'aria-pressed': String(pick === ruler), onclick: () => {
          team.delete(pick); ruler = pick; draw();
        } }, mod.t('found_ruler')),
        h('button', { class: 'btn', 'aria-pressed': String(team.has(pick)),
          disabled: pick === ruler || (!team.has(pick) && team.size >= 9),
          onclick: () => { if (team.has(pick)) team.delete(pick); else team.add(pick); draw(); } }, mod.t('retainer')));
      return h('div', { class: 'found-row' }, avatar(custom ? portraitId(o) : pick),
        h('b', {}, label(pick),
          custom && o.adjusted ? h('small', { class:'found-trait' }, mod.t('adjusted')) : null,
          custom && o.peerlessTrait ? h('small', { class:'found-trait' }, traitName(o) ?? mod.t('offline')) : null),
        h('small', {}, stats.map(k => t('game.abbr_' + k) + ' ' + o[k]).join('   ')), actions);
    }
    function draw() {
      start.disabled = ruler == null;
      summary.textContent = mod.t('party', { ruler: ruler == null ? '—' : label(ruler), n: team.size })
        + (team.size ? '  ·  ' + [...team].map(label).join(t('io.list_sep')) : '');
      const q = search.value.trim().toLowerCase();
      const saved = library.filter(p => p.name.toLowerCase().includes(q));
      const free = cities.length ? officers.filter(o => nameMatches(o.id, q)) : [];
      list.replaceChildren(h('div', { class: 'found-heading' }, mod.t('library', { n: saved.length })),
        ...saved.map(row));
      if (!library.length) list.append(h('small', {}, mod.t('hint')));
      if (free.length) list.append(h('div', { class: 'found-heading' }, mod.t('free')), ...free.map(o => row(o.id)));
      if (q && !saved.length && !free.length) list.append(h('p', {}, mod.t('no_candidates')));
    }
    draw();
    return [h('style', {}, styles), cities.length ? h('label', { class: 'row' }, mod.t('free_city'), city)
      : h('p', {}, mod.t('no_free_city')),
      h('div', { class: 'row' }, search, create), notice, list, cities.length ? summary : null,
      h('div', { class: 'foot' }, h('button', { class: 'btn', onclick: () => close(null) }, t('ui.cancel')), cities.length ? start : null)];
  }, { id: 'found', wide: true });
}

const styles = `
/* New game · found a faction */
[data-modal=create-officer] { width: min(470px, 94vw); }
.found-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(82px, 1fr)); gap: 6px; max-height: 51vh; overflow: auto; }
.found-gallery .btn { display: flex; flex-direction: column; align-items: center; padding: 5px; gap: 4px; white-space: normal; font-size: 14px; overflow-wrap: anywhere; }
.found-gallery .avatar { width: 70px; height: 70px; object-fit: cover; }
.found-gallery [aria-pressed=true] { border-color: #ffdf9e; background: #724423; }
.found-portrait { display: flex; align-items: center; gap: 8px; }
.found-stat { display: grid; grid-template-columns: 4em minmax(60px,1fr) 64px; align-items: center; gap: 8px; margin: 6px 0; }
.modal .found-stat input[type=range] { width: 100%; min-width: 0; }
.found-effect, .found-trait { display: block; line-height: 1.5; color: #ffdf9e; }
.found-field { font: inherit; color: var(--ink); background: #241e19; border: 1px solid var(--rule); border-radius: 4px; padding: 7px; flex: 1; min-width: 0; }
.found-list { height: min(39vh, 370px); overflow: auto; border-block: 1px solid var(--rule); }
.found-row { display: grid; grid-template-columns: 42px minmax(75px, 1fr) minmax(125px, 1.35fr) auto; align-items: center; gap: 8px; padding: 5px 2px; border-bottom: 1px solid #fff1; }
.found-row b, .found-summary { overflow-wrap: anywhere; }
.found-row > small { color: var(--dim); white-space: pre-wrap; }
.found-row .avatar, .found-face .avatar { width: 42px; height: 42px; object-fit: cover; }
.found-actions { display: flex; gap: 5px; }
.found-remaining { color: #ffdf9e; }
.found-heading { color: #ffdf9e; padding: 8px 0; }
.found-notice { color: var(--dim); overflow-wrap: anywhere; }
.found-notice button { margin-left: 8px; }
.found-row .btn { padding: 6px 9px; }
.found-row [aria-pressed=true] { background: #724423; border-color: #e6ba73; color: #ffdf9e; }
.found-summary { margin-top: 10px; color: #ffdf9e; }
@media (max-width: 620px) {
  .found-row { grid-template-columns: 42px 1fr auto; gap: 4px; }
  .found-row > small { grid-area: 2 / 2; }
  .found-row > :is(.avatar,.found-actions) { grid-row: 1 / 3; }
  .found-actions { display: grid; grid-template-columns: repeat(2, auto); }
  .found-row .btn { padding: 5px; }
}
`;
