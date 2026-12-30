import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import { suspend, peekSuspend } from '../../engine/core/save/suspend.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData(JSON.parse(readFileSync(new URL('../../data/game-data.json', import.meta.url))));
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k),
} });

test('independent campaign state survives all record paths, disable and migration', async () => {
  const g = G.newGame(4,1,7), meta = { id:'test', version:'1', settings:{ cap:{ default:85 } } };
  const module = { register(m) {
    m.lifecycle({
      save({ state }) { state.set('n', (state.get('n') ?? 0) + 1); },
      migrate(data) { return { ...data, updated:true }; },
    });
  } };
  await mods.install(meta, module);
  mods.start(g, false, { test:{ settings:{ cap:90 } } });
  G.save(g, 1); G.saveAuto(g); G.saveQuick(g);
  suspend(g, { city:1 }, { snapshot: () => ({ units:[] }) }, { side:'att', start:{}, after:{ kind:'att' } });
  const records = [G.load(1), G.loadAuto(), G.loadQuick(), peekSuspend()?.g];
  assert.deepEqual(records.map(r => r?.mods.test.data.n), [1,2,3,4]);
  mods.dispose();
  G.save(records[0], 2);
  const restored = G.load(2);
  await mods.install({ ...meta, version:'2' }, module);
  mods.start(restored, true);
  assert.equal(restored.mods.test.settings.cap, 90);
  assert.deepEqual(restored.mods.test.data, { n:1, updated:true });
  const fresh = G.newGame(4,1,7);
  mods.start(fresh, false);
  assert.deepEqual(fresh.mods.test.data, {});
  mods.dispose();
});

test('setup selections are per campaign and survive a change to defaults', async () => {
  await mods.install({ id:'demo', version:'1' }, { register(m) {
    m.secrets.register({ id:'rule', default:false });
  } });
  const a = {}, b = {};
  mods.start(a, false, {}, { demo:{ rule:true } });
  mods.start(b, false);
  mods.start(a, true);
  assert.equal(a.mods.demo.secrets.rule, true);
  assert.equal(b.mods.demo.secrets.rule, false);
  mods.dispose();
});
