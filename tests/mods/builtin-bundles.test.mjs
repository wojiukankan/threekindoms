import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { locale, setLocale, t } from '../../engine/i18n/i18n.js';
import { builtinBundles } from '../../engine/mod/builtin-bundles.js';
import { discover } from '../../engine/mod/loader.js';

function fixtures(ctx, lang, missing = []) {
  const previous = locale();
  setLocale(lang);
  ctx.after(() => setLocale(previous));
  const requests = [];
  ctx.mock.method(globalThis, 'fetch', async path => {
    requests.push(path);
    if (missing.includes(path)) throw Error(path);
    return { json:() => JSON.parse(readFileSync(path)), text:() => readFileSync(path, 'utf8') };
  });
  return requests;
}

const gameplay = () => discover(undefined, url => JSON.parse(readFileSync(url)));

test('built-in bundles preserve manifest order, gameplay metadata and same-ID entries of different kinds', async ctx => {
  const requests = fixtures(ctx, 'zh-Hans');
  const plugins = await gameplay();
  const bundles = await builtinBundles(plugins);
  assert.deepEqual(bundles.map(b => b.id), ['vanilla', 'gameplay', 'jicki', 'examples', 'ctxpilot-scenarios']);
  const [base, collection, jicki, examples, campaigns] = bundles;
  assert.deepEqual(collection.items.slice(8).map(p=>p.id), ['japan-sengoku-heroes', 'founding', 'zhanguo-troops', 'zhanguo-heroes', 'zhanguo-leagues', 'japan-sengoku-1551', 'japan-sengoku-1560', 'japan-sengoku-1570', 'japan-sengoku-1582', 'japan-sengoku-1600', 'zhanguo-260', 'zhanguo-356', 'zhanguo-318', 'zhanguo-284', 'zhanguo-230', 'zhanguo-heroes', 'japan-sengoku', 'china-zhanguo']);
  assert.equal(collection.items[8].enabledByDefault,false);
  assert.ok(collection.items.some(p=>p.kind==='map' && p.id==='china-zhanguo'));
  assert.deepEqual(base.items.slice(-3).map(p => p.id), ['vanilla-189', 'vanilla-30', 'vanilla']);
  assert.equal(base.items.at(-3).name, '群雄并起');
  assert.equal(base.items.at(-2).name, t('plugins.map.vanilla-30'));
  assert.equal(base.items.at(-1).name, t('plugins.ruleset.vanilla'));
  assert.deepEqual(examples.items.map(p => p.kind + '/' + p.id), [
    'mod/skill-demo', 'scenario/sample-10', 'scenario/sample-32', 'scenario/five-cities',
    'map/sample-10', 'map/sample-32', 'ruleset/short-war', 'pack/sample-cities',
  ]);
  assert.equal(examples.items.at(-2).name, '速战规则');
  assert.equal(examples.items.at(-1).name, '加城样例');
  assert.equal(campaigns.items.length, 8);
  assert.equal(campaigns.items[0].meta.id, 'heroes-gathering');
  assert.equal(campaigns.items[0].version, '1.0.1');
  assert.equal(collection.name['zh-Hans'], '我就看看 · 玩法与剧本合集');
  assert.deepEqual(collection.items.slice(4,8).map(p=>p.name),['我就看看 · 讨伐联盟','我就看看 · 无双名将','我就看看 · 精锐兵种','我就看看 · 武将封号']);
  assert.equal(jicki.name['zh-Hans'],'jicki · 君主列传');
  assert.deepEqual(jicki.items.map(p=>p.name),['jicki · 电脑战斗强化','jicki · 城池总览','jicki · 电脑择城优化']);
  for (const p of [...collection.items.slice(5,9),...jicki.items]) assert.equal(p.enabledByDefault,false);
  assert.match(base.items[0].name, /^tianlin · /);
  const all = bundles.flatMap(b => b.items);
  for (const plugin of plugins) {
    const { readme, ...item } = all.find(p => p.kind === 'mod' && p.id === plugin.id);
    assert.equal(typeof readme, 'function');
    assert.deepEqual(item, { ...plugin, kind:'mod' });
  }
  for (const path of requests) {
    assert.match(path, /^mods\/.*\/(bundle|map|scenario|mod|pack|summary|strings|zh-Hans)\.json$|^mods\/index\.json$/);
    assert.doesNotMatch(path, /\/gameplay\/[^/]+\//);
  }
});

test('English labels resolve from campaign summaries, ruleset labels and pack locales', async ctx => {
  fixtures(ctx, 'en');
  const [, , , examples, campaigns] = await builtinBundles(await gameplay());
  assert.equal(examples.items[1].name, 'Ten Cities');
  assert.equal(examples.items[3].meta.ruleset.id, 'short-war');
  assert.equal(examples.items[4].name, t('plugins.map.sample-10'));
  assert.equal(examples.items[5].name, t('plugins.map.sample-32'));
  assert.equal(examples.items[6].name, 'Short War');
  assert.equal(examples.items[7].name, 'Sample: more cities');
  assert.match(examples.items[7].description, /Kuaiji/);
  assert.match(campaigns.items.find(p => p.id === 'chibi-208').description, /Jiangxia/);
});

test('missing metadata leaves the rest of the directory available', async ctx => {
  fixtures(ctx, 'en', [
    'mods/examples/scenarios/sample-10/locales/summary.json',
    'mods/examples/scenarios/five-cities/scenario.json',
    'mods/examples/packs/sample-cities/locales/en.json',
  ]);
  const [, , , examples] = await builtinBundles([]);
  assert.equal(examples.items[0].name, 'skill-demo');
  assert.equal(examples.items[1].name, 'sample-10');
  assert.equal(examples.items[2].name, 'Southern Expansion');
  assert.equal(examples.items[3].name, 'five-cities');
  assert.equal(examples.items[3].version, examples.version);
  assert.equal(examples.items[7].name, '加城样例');
});

test('README links are lazy and use the case of each bundled document', async ctx => {
  const requests = fixtures(ctx, 'zh-Hans', ['mods/wojiukankan/gameplay/corps/readme.md']);
  const bundles = await builtinBundles(await gameplay());
  assert.ok(!requests.some(path => path.endsWith('.md')));
  for (const bundle of bundles) {
    const file = bundle.id === 'vanilla' ? 'readme.md' : 'README.md';
    assert.ok((await bundle.readme()).trim());
    const folder = {gameplay:'wojiukankan','ctxpilot-scenarios':'ctxpilot'}[bundle.id] ?? bundle.id;
    assert.equal(requests.at(-1), 'mods/' + folder + '/' + file);
    for (const item of bundle.items) {
      if (['map', 'ruleset'].includes(item.kind) || item.id === 'vanilla-189') {
        assert.equal(item.readme, undefined);
        continue;
      }
      const text = await item.readme();
      if (item.id === 'corps') assert.equal(text, '');
      else assert.ok(text.trim(), item.id);
      assert.ok(requests.at(-1).endsWith(item.kind === 'scenario' ? '/README.md' : '/readme.md'));
    }
  }
});
