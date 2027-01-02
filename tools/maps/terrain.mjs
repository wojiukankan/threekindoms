import fs from 'node:fs';
import path from 'node:path';
import {root as MVP} from '../database/read_base.mjs';
import {regionHeights,gridHeightAt} from '../../engine/renderer/strategy/regionseam.js';

const json = f => JSON.parse(fs.readFileSync(f,'utf8'));
const REGIONS_DIR = path.join(MVP,'assets/maps/sandtable/regions');

// A baked board's ground height (engine/renderer/strategy/sandtable.js heightAt), from its board.json and height.bin.
function readBoard(dir) {
  const meta = json(path.join(dir, 'board.json')), raw = fs.readFileSync(path.join(dir, 'height.bin'));
  return { meta, height: new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2) };
}
const shape = ({ meta }, heightAt) => { const [X0, X1, Z0, Z1] = meta.box; return { meta, inside: (x, z) => x >= X0 && x <= X1 && z >= Z0 && z <= Z1, heightAt, sea: meta.sea }; };
const baseBoard = (() => { const b = readBoard(path.join(MVP, 'assets/maps/sandtable/board')); return shape(b, gridHeightAt(b.meta, Float32Array.from(b.height, (v) => b.meta.h[0] + v / 65535 * (b.meta.h[1] - b.meta.h[0])))); })();
// The boards a pack stands on (its data.pack.boards) with the original, each region's heights eased into the boards it lies flush
// against as both maps stand them (engine/renderer/strategy/regionseam.js): land the easing sinks under the sea there is sea to the check too.
const boardSets = new Map();
export function boardsFor(names) {
  const key = names.join(',');
  if (!boardSets.has(key)) {
    const rs = names.filter((n) => fs.existsSync(path.join(REGIONS_DIR, n, 'board.json'))).map((n) => ({ name: n, ...readBoard(path.join(REGIONS_DIR, n)) }));
    const at = regionHeights(rs, baseBoard), set = { base: baseBoard };
    rs.forEach((r, k) => { set[r.name] = shape(r, at[k]); });
    boardSets.set(key, set);
  }
  return boardSets.get(key);
}
