export function register(mod) {
  let stylesheet;
  mod.tactical.registerController({
    id:'manual', pad:'x',
    name:mod.t('button'), description:mod.t('description'),
    onEnter() {
      stylesheet = document.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = new URL('manual.css', import.meta.url).href;
      document.head.append(stylesheet);
      document.body.classList.add('tactical-manual');
    },
    onExit() {
      document.body.classList.remove('tactical-manual');
      stylesheet?.remove();
    },
    onUnitTurn({ battle, unit, view, panel, signal, ui, kindName, G }) {
      const moves = battle.getAvailableMoves(unit);
      const attacks = battle.getAvailableTargets(unit);
      const info = unit.troop !== unit.kind ? G.troopInfo(unit.troop) : null;
      const left = 1 + battle.queue.filter(u => u === unit).length;
      return new Promise(resolve => {
        panel.append(ui.h('b', {}, info?.name ?? kindName(unit.kind), mod.t('left', { n:left })));
        if (moves.length) panel.append(ui.h('span', { class:'move' }, mod.t('move')));
        if (attacks.length) panel.append(ui.h('span', { class:'attack' }, mod.t('attack')));
        panel.append(ui.h('button', { class:'tq-btn', 'data-manual-wait':'1', onclick:() => resolve({ type:'wait' }) }, mod.t('wait')));
        view.setActionChoices({ unit, moves, attacks }, (x,y) => {
          const target = attacks.find(({unit}) => unit.x === x && unit.y === y);
          resolve(target ? { type:'attack', target:target.unit } : { type:'move', x, y });
        });
        signal.addEventListener('abort', () => {
          view.clearActionChoices();
          resolve(null);
        }, { once:true });
      });
    },
  });
}
