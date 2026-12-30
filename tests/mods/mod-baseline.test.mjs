import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

test('without plugins the ten-year simulation matches upstream f418989', () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('../../tools/simulation/sim_core.mjs', import.meta.url)), '10', '1'], { encoding: 'utf8' });
  assert.equal(out.replace(/\d+ ms/, 'TIME'), readFileSync(new URL('../fixtures/mod-baseline.txt', import.meta.url), 'utf8'));
});
