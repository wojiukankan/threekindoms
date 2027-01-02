// Promote the first free squad of each present kind. Keep the player's
// choices (including explicit vanilla troops) and other composition rules.
function promote({ base, previous, saved }, variants) {
  const next = previous.slice();
  for (const [kind, key] of variants) {
    if (previous.includes(key)) continue;
    const i = previous.findIndex((value, i) => value === kind && base[i] === kind && !saved[i]);
    if (i >= 0) next[i] = key;
  }
  return next;
}

function editor({ G, game, officer, live, ui, setComposition }, { id, t }, elite) {
  const { h } = ui;
  const own = (live?.faction ?? G.factionOf(game, officer.id)) === game.player;
  const options = { soldiers:live?.soldiers, side:live?.side };
  const names = key => G.troopInfo(key)?.name ?? key;
  const summary = h('div', { class:'live', 'aria-live':'polite', style:{ marginTop:0 } });
  const grid = h('div', { style:{
    display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(245px,1fr))', gap:'8px 20px',
  } });
  // Read the current template on every opening, even if the parent card
  // stayed open. Include empty positions so reinforcements keep their orders.
  const base = G.baseTroopComposition(game, officer, { soldiers:1000 });
  function refresh() {
    const actual = G.troopComposition(game, officer, options);
    const counts = new Map();
    for (const key of actual) counts.set(key, (counts.get(key) ?? 0) + 1);
    summary.textContent = Array.from(counts, ([key,n]) => names(key) + ' ×' + n).join(' · ') || t('empty');
    if (!own) return;
    const slots = G.savedTroopComposition(game, officer, id);
    grid.replaceChildren(...base.map((kind, i) => {
      const label = t('squad', { n:i+1, type:names(kind) });
      const choices = Object.keys(elite).filter(key => key === kind || G.canDowngradeTroop(kind, key))
        .flatMap(key => [key, elite[key]]);
      // An older order can outlive its troop definition or the current rank.
      if (slots[i] && !choices.includes(slots[i])) choices.push(slots[i]);
      const select = h('select', {
        'aria-label':label, 'data-elite-slot':i+1, style:{ minWidth:0, width:'58%', maxWidth:'none' },
        onchange: e => {
          slots[i] = e.target.value || null;
          setComposition(slots);
          refresh();
          grid.children[i].querySelector('select').focus({preventScroll:true});
        },
      }, h('option', { value:'' }, !slots[i] && actual[i] ? t('autoType',{type:names(actual[i])}) : t('auto')),
      choices.map(key => h('option', { value:key, selected:slots[i] === key }, names(key))));
      return h('label', { class:'mod-field', style:{ justifyContent:'space-between' } },
        h('span', { class:actual[i] ? '' : 'hint' }, label), select);
    }));
  }
  refresh();
  return h('div', { style:{ width:'min(600px, 82vw)', display:'grid', gap:'10px' } },
    summary, own ? h('div', { class:'hint' }, t('hint')) : null, own ? grid : null,
    own ? h('button', { class:'btn mini', style:{justifySelf:'end'}, onclick:() => {
      setComposition(null);
      refresh();
    } }, t('reset')) : null,
    h('div', { class:'hint' }, ['heavy','crossbow','horsebow'].map(key =>
      h('div', {}, h('b', {}, t(key)), ' · ', t(key+'Info')))));
}

export function register(mod) {
  const elite = {
    inf:mod.troops.register({ id:'heavy', spriteSheet:'sprites/heavy', name:mod.t('heavy'), base:'inf', attack:0.85, defense:1.25 }),
    arc:mod.troops.register({ id:'crossbow', spriteSheet:'sprites/crossbow', name:mod.t('crossbow'), base:'arc', range:3, attack:0.65,
      actions:1, maxMoves:1, maxAttacks:2, volley:true }),
    cav:mod.troops.register({ id:'horsebow', spriteSheet:'sprites/horsebow', name:mod.t('horsebow'), base:'cav', range:3,
      actions:2, maxRangedAttacks:1 }),
  };
  const variants = Object.entries(elite);
  mod.rules.register('battle.composition', ctx => promote(ctx, variants), { priority:10 });
  mod.modify('unit.attackPower', (n, { ranged }) => ranged ? n * 0.6 : n, { kinds:[elite.cav] });
  // Fast resolve uses sqrt(attack * defense). Credit a partial second shot
  // because the shorter range can leave a squad without a second shot.
  mod.modify('war.autoTroopStrength', (n, { troop }) => troop === elite.arc ? n * Math.sqrt(1.7) : n);
  mod.ui.officer.composition(ctx => ({ label:mod.t('panel'), render:() => editor(ctx,mod,elite) }));
}
