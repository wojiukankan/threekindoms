import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Use an isolated dictionary cache and miniature text fixtures, even on a
// machine with a fully populated OpenCC cache. These tests never use the network.
async function isolated(t, key) {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-opencc-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const variable = process.platform === 'win32' ? 'USERPROFILE' : 'HOME';
  const saved = process.env[variable];
  process.env[variable] = dir;
  try { return await import('../../tools/i18n/zh_hant_table.mjs?' + key); }
  finally {
    if (saved === undefined) delete process.env[variable];
    else process.env[variable] = saved;
  }
}

test('bundle dictionaries are fetched on explicit preparation only and reused across builds', async t => {
  const fixtures = {
    STCharacters: '刘\t劉\n谦\t謙\n龚\t龔',
    STPhrases: '张勋\t張勳\n搜索\t搜尋',
    TWPhrases: '測試\t測試',
    TWVariants: '群\t群',
    TSCharacters: '測\t测\n試\t试',
  };
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    const name = url.split('/').pop().replace('.txt', '');
    return new Response(fixtures[name]);
  });
  const { bundleTablesReady, prepareBundleTables, bundleTable } = await isolated(t, 'prepare');
  assert.equal(bundleTablesReady(), false);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await prepareBundleTables(), true);
  assert.equal(await prepareBundleTables(), true);
  assert.equal(fetch.mock.callCount(), 5);
  // 刘 is already in the base table and the game's 搜索 rule wins over OpenCC.
  assert.deepEqual(bundleTable('刘备 搜索 陶谦 张勋'), { chars: { 谦: '謙' }, phrases: { 张勋: '張勳' } });
  assert.deepEqual(bundleTable('龚 张勋', { chars: { 龚: '龚' }, phrases: { 张勋: '張勛', 并州: '并州' } }),
    { chars: { 龚: '龚' }, phrases: { 张勋: '張勛', 并州: '并州' } });
  assert.deepEqual(bundleTable('龚'), { chars: { 龚: '龔' }, phrases: {} });
});

test('an offline build preserves explicit conversions and warns only once', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const warn = t.mock.method(console, 'warn', () => {});
  const { bundleTable, prepareBundleTables } = await isolated(t, 'offline');
  const manual = { chars: { 龚: '龔' }, phrases: { 张勋: '張勳' } };
  assert.deepEqual(bundleTable('龚', manual), manual);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await prepareBundleTables(), false);
  assert.deepEqual(bundleTable('龚', manual), manual);
  assert.equal(warn.mock.callCount(), 1);
});
