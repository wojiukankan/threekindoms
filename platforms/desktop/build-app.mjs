// Snapshot the playable game into platforms/desktop/app/ for the Electron shell, fully offline.
//   node platforms/desktop/build-app.mjs
//   node platforms/desktop/build-app.mjs --debug               # include the examples bundle for testing
//   node platforms/desktop/build-app.mjs --generated-music     # no local audio: chiptune BGM stand-ins, committed SFX
//   node platforms/desktop/build-app.mjs --no-original-music   # leave the original-game BGM out (SFX stay original)
//   node platforms/desktop/build-app.mjs --official            # the release build: online updates on, and its snapshot (see build.json below)
// Copies index.html, tools/editor/save-editor.html (系统 → 记录编辑 on the title), engine/, database/, mods/ (the shipped content) and the runtime assets (git-tracked plus untracked-but-not-ignored files,
// so generator sources never ship), adds for every BGM slot each git-ignored local version the manifest
// lists (the Suno remix in assets/audio/remix/ and the original track in assets/audio/original/), so the
// package offers the same 曲目 choice (Remix / 原版) as local play, and the original-game SFX for
// every SFX slot (the snapshot's manifest lists them first), re-encodes the 单挑 strips as lossless WebP, then
// vendors three.js (with only the addons the game imports) and the two web fonts into vendor/, where index.html
// already loads them from (tools/dev/serve.py serves the same layout in development). Needs cwebp (brew install webp).
// The game sources are only read, never changed.
//
// --mobile (the Android APK, apk/package.json; with --out ../apk/app): the same content, cut to what a phone or tablet
// screen shows (apk/README.md「体积」). Nothing is left out, only the precision a handheld screen never shows:
// - the free-pose portraits (officer card, at most ~580 device px wide on a phone) at 640 px wide; the expression busts
//   (dialog and roster, at most 120 CSS px × the screen ratio) at 288 px; both lossy again at q78;
// - the waist-up figures keep their 768 px (the ending's frame shows them that wide on a tablet), lossy at q75;
// - the painted war maps (the 低 preset's flat war map, a phone's and a tablet's default) keep their size, lossy at q72;
// - the remix BGM / cue phrases at 128 kbps MP3, the original-game ones at 96 kbps (FC chiptune); SFX as they are.
//   Same MP3 encoder family: Chrome decodes them sample for sample at the same length, so loops.json still holds;
// - three.js minified, the fonts cut to the characters the shipped text uses (pyftsubset: `pip install fonttools brotli`,
//   or set PYFTSUBSET to its path; a character typed in that is not in the game falls back to the system font).
// Needs ffmpeg as well. Encodings are cached by content in platforms/desktop/.mobile-cache.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readThanks } from '../../tools/validation/doc_check.mjs';
import { TROOP_LOOKS, HEROINE_LOOKS } from '../../engine/core/entity/pack.js';

const run = promisify(execFile);

const here = dirname(fileURLToPath(import.meta.url));
const game = join(here, '../..');
const argOf = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const out = argOf('--out') ? resolve(argOf('--out')) : join(here, 'app');
const MOBILE = process.argv.includes('--mobile');
// Optional, already encoded mobile media. Keep local art and audio outside Git.
const originalAssets = MOBILE && process.env.APK_ORIGINAL_ASSETS;
const mods = join(here, 'node_modules');

// Generator inputs and editor-only material that the game never loads, the dropped generated score (新编, assets/audio/bgm-*), the
// retired waist-up set (assets/characters/halfbody/, engine/ui/components/ui.js figure) and the 铁线工笔 working set, published into portraits/ and faces/.
const SKIP = [/^(?:engine|database|mods\/vanilla\/(?:gameplay|rulesets))\/.*locales\/[^/]+\/[^/]+\.json$/, /^engine\/i18n\/GLOSSARY\.md$/, /(^|\/)source(\/|$)/, /^assets\/ui\/title-source/, /^assets\/characters\/halfbody\//, /^assets\/characters\/portraits-v2\//, /^assets\/audio\/(original|remix)\//, /^assets\/audio\/generated\.json$/, /^assets\/audio\/bgm-[^/]+\.mp3$/, /(^|\/)\.DS_Store$/];
SKIP.push(/^assets\/characters\/(portraits|faces)\/.*\.webp$/);
const KEEP = [/^index\.html$/, /^tools\/editor\/save-editor\.html$/, /^engine\//, /^database\//, /^mods\//, /^assets\//];
// Use the same selection for the packaged index and the directories it names.
const modIndex = 'mods/index.json';
const shipped = new Set(JSON.parse(readFileSync(join(game, modIndex), 'utf8')));
if (!process.argv.includes('--debug')) shipped.delete('examples');
SKIP.push({ test: f => f.startsWith('mods/') && f !== modIndex && !shipped.has(f.split('/')[1]) });
// An extension region of the 战略地图 ships only once it is open to packs (listed in its regions/index.json): until then no pack can
// declare it, and its pictures would only weigh the package (docs/战略地图数据包_交接_2026-11-17.md).
const REGIONS = 'assets/maps/sandtable/regions', regionIndex = join(game, REGIONS, 'index.json');
// The boards of the open regions (one of a region's name, or a region's `boards`: engine/core/entity/pack.js regionBoards).
const openRegions = new Set(existsSync(regionIndex) ? Object.entries(JSON.parse(readFileSync(regionIndex, 'utf8'))).flatMap(([n, e]) => (e.boards ? Object.keys(e.boards) : [n])) : []);
SKIP.push({ test: (f) => f.startsWith(`${REGIONS}/`) && f !== `${REGIONS}/index.json` && !openRegions.has(f.slice(REGIONS.length + 1).split('/')[0]) });
// The pack troop looks (战象, 蛮兵, 足轻, 铁骑: core/entity/pack.js TROOP_LOOKS) are for packs built on the open-source repository, not for the
// release packages (user's decision, 2026-11-24): their strips, their list and their battle sprites stay out, and a pack faction that
// names one fights in its original kind's look there (engine/app.js loadTroopLooks).
const LOOKS = Object.values(TROOP_LOOKS).flat().join('|');
SKIP.push(new RegExp(`^assets/sprites/(troops/)?(attacker|defender)-(${LOOKS})[-.]`), /^assets\/sprites\/troops\/looks\.json$/);
// The women generals' battle looks (core/entity/pack.js HEROINE_LOOKS) likewise (user's decision, 2026-11-24): their sprites, 单挑 and march
// strips and their list stay out, and a pack officer who wears one fights in his `like` officer's look there (engine/app.js battleArt).
const HEROINES = Object.keys(HEROINE_LOOKS).join('|');
SKIP.push(new RegExp(`^assets/sprites/(officers|duel|march|source/officers|source/duel)/(${HEROINES})[-.]`), /^assets\/sprites\/heroines\.json$/);

rmSync(out, { recursive: true, force: true });
const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: game, encoding: 'utf8' }).split('\0');
// Imported mod art is ignored by Git. Include it in desktop and mobile builds when present.
for (const manifest of ['JAPAN-SENGOKU.sha256', 'ZHANGUO.sha256']) {
  for (const line of readFileSync(join(game, manifest), 'utf8').trimEnd().split('\n')) {
    listed.push(line.slice(66));
  }
}
let files = 0, bytes = 0;
for (const f of listed) {
  if (!f || !KEEP.some((r) => r.test(f)) || SKIP.some((r) => r.test(f))) continue;
  const src = join(game, f);
  if (!existsSync(src)) continue; // tracked but deleted in the working tree
  const dst = join(out, f);
  mkdirSync(dirname(dst), { recursive: true });
  if (f === modIndex) writeFileSync(dst, JSON.stringify([...shipped], null, 2) + '\n');
  else cpSync(src, dst);
  files++; bytes += statSync(dst).size;
}
// Generate the ending roll before collecting the characters needed by the fonts.
const credits = readThanks(game);
mkdirSync(join(out, 'data'), { recursive: true });
writeFileSync(join(out, 'data/thanks.txt'), credits);
files++; bytes += Buffer.byteLength(credits);

// The open-source repository keeps its art out of git (a Release asset pack, unzipped over the clone, so git ignores
// it): ASSETS.sha256 at the repository root lists those files. Copy them too, and stop with the fix when one is missing.
const sumsFile = join(game, 'ASSETS.sha256');
if (existsSync(sumsFile)) {
  const missing = [];
  for (const line of readFileSync(sumsFile, 'utf8').split('\n')) {
    const f = line.slice(66);
    if (!f || !KEEP.some((r) => r.test(f)) || SKIP.some((r) => r.test(f)) || existsSync(join(out, f))) continue;
    const src = join(game, f);
    if (!existsSync(src) && f.startsWith('assets/maps/sandtable/flat/terrain/')) {
      console.warn('Optional map layer missing:', f, '(docs/mod/maps.md MAP05)');
      continue;
    }
    if (!existsSync(src)) { missing.push(f); continue; }
    mkdirSync(dirname(join(out, f)), { recursive: true });
    cpSync(src, join(out, f));
    files++; bytes += statSync(src).size;
  }
  if (missing.length) {
    console.error(`${missing.length} files of ASSETS.sha256 are missing (first: ${missing[0]}): import the release ZIP with tools/assets/import_pack.py (see README.md)`);
    process.exit(1);
  }
}

// The display tables: engine/i18n/locales/<locale>.js (tools/i18n/i18n_build.mjs bundles them from module locales/, which is never read at
// run time and does not ship), read by the page and by this shell's own words (platforms/desktop/main.js imports app/engine/i18n/i18n.js).
// Copied with engine/ above; a bundle older than its locales/ JSON stops the build.
try { execFileSync(process.execPath, [join(game, 'tools/i18n/i18n_build.mjs'), '--check'], { stdio: 'pipe' }); }
catch (e) { console.error(String(e.stderr || e.message).trim()); console.error('the display tables are stale: run node tools/i18n/i18n_build.mjs'); process.exit(1); }
for (const f of ['engine/i18n/i18n.js', 'engine/i18n/locales/zh-Hans.js', 'engine/i18n/locales/en.js', 'engine/i18n/locales/ja.js'])
  if (!existsSync(join(out, f))) throw new Error(`${f} is not in the snapshot: update KEEP in build-app.mjs`);

// BGM and the command / 计略 phrases (cue-*): per manifest slot, every remix and original candidate that exists locally, so the 曲目 switch finds
// the same sets as in development; the manifest order (remix first) still decides the default. Both folders
// are git-ignored, so git ls-files never lists them; copy them explicitly.
// SFX: the original-game file for every slot, moved to the front of the snapshot's manifest so it beats
// a committed generated one (sfx-clash); slots without an original keep the committed/synth fallbacks.
const manifest = JSON.parse(readFileSync(join(game, 'assets/manifest.json'), 'utf8'));
const local = process.argv.includes('--no-original-music') ? /^assets\/audio\/remix\// :
  originalAssets ? /^assets\/audio\/original\// : /^assets\/audio\/(remix|original)\//;
const audioSource = f => originalAssets && f.startsWith('assets/audio/original/')
  ? join(originalAssets, f.slice('assets/'.length)) : join(game, f);
const music = {};
if (!process.argv.includes('--generated-music')) for (const [slot, list] of Object.entries(manifest.audio || {})) {
  let picks = [];
  if (slot.startsWith('bgm-') || slot.startsWith('cue-')) picks = [].concat(list).filter((f) => local.test(f) && existsSync(audioSource(f)));
  else if (slot.startsWith('sfx-')) {
    const pick = `assets/audio/original/${slot}.mp3`;
    if (!existsSync(audioSource(pick))) continue;
    manifest.audio[slot] = [pick, ...[].concat(list).filter((f) => f !== pick)];
    picks = [pick];
  }
  if (!picks.length) continue;
  music[slot] = picks;
  for (const pick of picks) {
    const dst = join(out, pick);
    if (existsSync(dst)) continue;
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(audioSource(pick), dst);
    files++; bytes += statSync(dst).size;
  }
}
writeFileSync(join(out, 'assets/manifest.json'), JSON.stringify(manifest, null, 1) + '\n');

// 单挑 strips: ~6000 px wide RGBA PNGs, a third of the size as lossless WebP (same pixels, -exact keeps the
// colour under transparent ones); the snapshot's app.js asks for .webp. Encoded copies are cached by content hash.
const WEBP = [{ dir: 'assets/sprites/duel', ref: ['assets/sprites/duel/${k}.png', 'assets/sprites/duel/${k}.webp'], in: 'engine/app.js' }];
const cache = join(here, '.webp-cache');
mkdirSync(cache, { recursive: true });
let webpSaved = 0;
for (const { dir, ref: [from, to], in: file } of WEBP) {
  const pngs = readdirSync(join(out, dir)).filter((f) => f.endsWith('.png'));
  await Promise.all(Array.from({ length: 8 }, async (_, lane) => {
    for (let i = lane; i < pngs.length; i += 8) {
      const png = join(out, dir, pngs[i]), webp = png.replace(/\.png$/, '.webp');
      const hit = join(cache, createHash('sha1').update(readFileSync(png)).digest('hex') + '.webp');
      if (!existsSync(hit)) await run('cwebp', ['-quiet', '-lossless', '-exact', '-z', '9', png, '-o', hit + '.tmp']).then(() => renameSync(hit + '.tmp', hit));
      cpSync(hit, webp);
      webpSaved += statSync(png).size - statSync(webp).size;
      rmSync(png);
    }
  })).catch((e) => { throw new Error(`cwebp failed (brew install webp): ${e.message}`); });
  const src = readFileSync(join(out, file), 'utf8');
  if (!src.includes(from)) throw new Error(`${file}: ${from} not found — update WEBP in build-app.mjs`);
  writeFileSync(join(out, file), src.replaceAll(from, to));
}

// --mobile: the 旧版立绘 (0.4.4 and before, with the waist-up figures) ride in the APK under assets/characters/classic/, as the game shipped
// them before 91ae9332 put the 铁线工笔 set in their place (the same pictures as tools/build_classic_art_pack.mjs's zip); the player
// picks one on the first start (engine/assets/artset.js artUnchosen). Re-encoded below as the shipped set is. A clone without that history
// (the open-source mirror) builds without them, and the game then offers only the 铁线工笔 set as before.
const CLASSIC_REF = '91ae9332^', CLASSIC_DIRS = ['portraits', 'faces', 'halfbody'];
if (originalAssets) {
  const src = join(originalAssets, 'characters/classic'), dst = join(out, 'assets/characters/classic');
  for (const dir of CLASSIC_DIRS) {
    const folder = join(src,dir);
    mkdirSync(join(dst,dir), {recursive:true});
    for (const file of readdirSync(folder)) {
      if (file !== 'index.json' && !/^\d{1,4}(?:-(?:calm|angry|joy|grief))?\.webp$/.test(file)) continue;
      cpSync(join(folder,file),join(dst,dir,file));
      files++; bytes += statSync(join(dst,dir,file)).size;
    }
  }
  const pack = JSON.parse(readFileSync(join(src,'pack.json'),'utf8'));
  writeFileSync(join(dst,'pack.json'), JSON.stringify({...pack,defaultClassic:true})+'\n');
} else if (MOBILE) {
  let ref = null;
  try { ref = execFileSync('git', ['rev-parse', '--verify', '-q', '--short', `${CLASSIC_REF}^{commit}`], { cwd: game, encoding: 'utf8' }).trim(); } catch {}
  if (!ref) console.warn(`  --mobile: ${CLASSIC_REF} is not in this clone; the APK goes without the classic portraits`);
  else {
    const tmp = join(out, '..', `.classic-${process.pid}`);
    rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
    try {
      const tar = execFileSync('git', ['archive', '--format=tar', ref, '--', ...CLASSIC_DIRS.map((d) => `assets/ai/${d}`)], { cwd: game, maxBuffer: 1 << 30 });
      execFileSync('tar', ['-x', '-C', tmp], { input: tar, maxBuffer: 1 << 30 });
      for (const d of CLASSIC_DIRS) {
        const src = join(tmp, 'assets/ai', d), dst = join(out, 'assets/characters/classic', d);
        const list = JSON.parse(readFileSync(join(src, 'index.json'), 'utf8')).map(String).filter((k) => existsSync(join(src, `${k}.webp`)));
        mkdirSync(dst, { recursive: true });
        for (const k of list) { cpSync(join(src, `${k}.webp`), join(dst, `${k}.webp`)); files++; bytes += statSync(join(dst, `${k}.webp`)).size; }
        writeFileSync(join(dst, 'index.json'), JSON.stringify(list));
      }
      writeFileSync(join(out, 'assets/characters/classic/pack.json'), `${JSON.stringify({ version: '0.4.4', from: ref })}\n`);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
}

// --mobile: re-encode in place under the same names (see the header). Each output is cached by its input and
// settings; an encoding that comes out larger than its source keeps the source.
const mobileCache = join(here, '.mobile-cache');
const lanes = (items, fn) => Promise.all(Array.from({ length: 8 }, async (_, lane) => { for (let i = lane; i < items.length; i += 8) await fn(items[i]); }));
const slim = {};
async function recode(rows, ext, encode) {
  mkdirSync(mobileCache, { recursive: true });
  await lanes(rows, async ({ file, label, args }) => {
    const hit = join(mobileCache, createHash('sha1').update(readFileSync(file)).update(args.join(' ')).digest('hex') + ext);
    if (!existsSync(hit)) await encode(file, hit + '.tmp', args).then(() => renameSync(hit + '.tmp', hit));
    const was = statSync(file).size, now = statSync(hit).size;
    if (now < was) cpSync(hit, file);
    const s = (slim[label] ||= { files: 0, was: 0, now: 0 });
    s.files++; s.was += was; s.now += Math.min(now, was);
  });
}
const listIn = (dir, re) => (existsSync(join(out, dir)) ? readdirSync(join(out, dir)).filter((f) => re.test(f)).map((f) => join(out, dir, f)) : []);
if (MOBILE) {
  const SETS = [
    { dir: 'assets/characters/portraits', args: ['-resize', '640', '0', '-q', '78'] },
    { dir: 'assets/characters/faces', args: ['-resize', '288', '0', '-q', '78'] },
    { dir: 'assets/maps/warground/maps', args: ['-q', '72'] },
    { dir: 'assets/characters/classic/portraits', args: ['-resize', '640', '0', '-q', '78'] },
    { dir: 'assets/characters/classic/faces', args: ['-resize', '288', '0', '-q', '78'] },
    { dir: 'assets/characters/classic/halfbody', args: ['-q', '75'] },
  ];
  const rows = SETS.filter(({dir})=>!originalAssets || !dir.startsWith('assets/characters/classic/'))
    .flatMap(({ dir, args }) => listIn(dir, /\.webp$/).map((file) => ({ file, label: dir, args: [...args, '-alpha_q', '100', '-sharp_yuv', '-metadata', 'none'] })));
  await recode(rows, '.webp', (src, dst, args) => run('cwebp', ['-quiet', ...args, src, '-o', dst]))
    .catch((e) => { throw new Error(`cwebp failed (brew install webp): ${e.message}`); });
  // BGM and cue phrases; the SFX (short, some placed to the frame) stay as they are.
  const AUDIO = [{ dir: 'assets/audio/remix', kbps: 128 }, { dir: 'assets/audio/original', kbps: 96 }];
  const tracks = AUDIO.filter(({dir})=>!originalAssets || dir!=='assets/audio/original')
    .flatMap(({ dir, kbps }) => listIn(dir, /^(bgm|cue)-.*\.mp3$/).map((file) => ({ file, label: dir, args: ['-b:a', `${kbps}k`] })));
  await recode(tracks, '.mp3', (src, dst, args) => run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', '0:a', '-c:a', 'libmp3lame', ...args, '-f', 'mp3', dst]))
    .catch((e) => { throw new Error(`ffmpeg failed (brew install ffmpeg): ${e.message}`); });
}

// three.js: the build plus the addons the game imports and what they import in turn (found by following
// the import statements), so a newly used addon is picked up by the next snapshot.
const three = join(mods, 'three');
const threeVersion = JSON.parse(readFileSync(join(three, 'package.json'), 'utf8')).version;
// --mobile: the minified build under the name index.html's import map asks for.
cpSync(join(three, MOBILE ? 'build/three.module.min.js' : 'build/three.module.js'), join(out, 'vendor/three/build/three.module.js'));
const jsm = join(three, 'examples/jsm');
const addons = new Set();
const gameJs = listed.filter((f) => /^engine\/.*\.js$/.test(f) && existsSync(join(game, f)));
const queue = gameJs.flatMap((f) => [...readFileSync(join(game, f), 'utf8').matchAll(/['"]three\/addons\/([^'"]+)['"]/g)].map((m) => m[1]));
while (queue.length) {
  const rel = queue.pop();
  if (addons.has(rel)) continue;
  if (!existsSync(join(jsm, rel))) throw new Error(`three/addons/${rel} not found in three ${threeVersion}`);
  addons.add(rel);
  // Only real import / export statements and import(): a comment such as GLTFLoader's "loaded from 'https://…'" is not one.
  const specs = readFileSync(join(jsm, rel), 'utf8').matchAll(/^\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm);
  for (const spec of [...specs].map((m) => m[1] ?? m[2] ?? m[3])) {
    if (spec === 'three') continue;
    if (!spec.startsWith('.')) throw new Error(`three/addons/${rel} imports ${spec} — not vendored`);
    queue.push(relative(jsm, join(jsm, dirname(rel), spec)));
  }
}
for (const rel of addons) cpSync(join(jsm, rel), join(out, 'vendor/three/examples/jsm', rel));

// index.html already loads three.js and the fonts from vendor/; fail loudly if that moved or it reaches out.
const html = readFileSync(join(game, 'index.html'), 'utf8');
for (const ref of ['vendor/fonts/fonts.css', './vendor/three/build/three.module.js', './vendor/three/examples/jsm/'])
  if (!html.includes(ref)) throw new Error(`index.html: ${ref} not found — update build-app.mjs`);
if (/https?:\/\//.test(html.replace(/<!--[\s\S]*?-->/g, ''))) throw new Error('index.html still references the network');
writeFileSync(join(out, 'index.html'), html);

// Fonts: the same families and weights index.html asks Google Fonts for, woff2 only. --mobile: every character of
// the shipped text (including map and scenario locales, data, markup, the 鸣谢 list) plus printable ASCII; each fontsource slice is cut to the characters
// of its unicode-range that occur, and a slice with none is left out (as toy/build-toy.mjs on the Toy branch).
// LXGW WenKai TC is the 繁體 brush face (系统 → 文字, engine/i18n/lang.js; Ma Shan Zheng has no 繁體 glyphs): it only ever draws the
// shipped text, so the desktop build too keeps just the slices that text touches (whole, no pyftsubset needed).
const faces = [['noto-serif-sc', [400, 600, 900]], ['ma-shan-zheng', [400]], ['lxgw-wenkai-tc', [700]]];
const TRIMMED = new Set(['lxgw-wenkai-tc']);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const used = new Set();
if (MOBILE || TRIMMED.size) {
  for (const f of walk(out)) if (/\.(html|js|json|css|txt)$/.test(f) && !f.includes('/vendor/')) for (const c of readFileSync(f, 'utf8')) used.add(c.codePointAt(0));
  for (let c = 0x20; c < 0x7f; c++) used.add(c);
}
const parseRange = (s) => s.split(',').map((r) => r.trim().replace(/^U\+/i, '')).map((r) => r.includes('?')
  ? [parseInt(r.replace(/\?/g, '0'), 16), parseInt(r.replace(/\?/g, 'f'), 16)]
  : r.split('-').map((x) => parseInt(x, 16))).map(([a, b = a]) => [a, b]);
const pyftsubset = process.env.PYFTSUBSET || 'pyftsubset';
const fontJobs = [];
let css = '';
mkdirSync(join(out, 'vendor/fonts/files'), { recursive: true });
for (const [pkg, weights] of faces) for (const w of weights) {
  const dir = join(mods, '@fontsource', pkg);
  for (const block of readFileSync(join(dir, `${w}.css`), 'utf8').split(/(?=@font-face)/)) {
    if (!block.startsWith('@font-face')) { css += block; continue; }
    const name = block.match(/url\(\.\/files\/([^)]+\.woff2)\)/)[1];
    if (MOBILE) {
      const range = block.match(/unicode-range:\s*([^;]+);/);
      const chars = range ? [...used].filter((c) => parseRange(range[1]).some(([a, b]) => c >= a && c <= b)) : [...used];
      if (!chars.length) continue;
      fontJobs.push({ file: join(dir, 'files', name), dst: join(out, 'vendor/fonts/files', name), chars });
    } else if (TRIMMED.has(pkg)) {
      const range = block.match(/unicode-range:\s*([^;]+);/);
      if (range && ![...used].some((c) => parseRange(range[1]).some(([a, b]) => c >= a && c <= b))) continue;
      cpSync(join(dir, 'files', name), join(out, 'vendor/fonts/files', name));
    } else cpSync(join(dir, 'files', name), join(out, 'vendor/fonts/files', name));
    css += block.replace(/,\s*url\([^)]*\.woff\) format\('woff'\)/g, '').trimEnd() + '\n';
  }
  css += '\n';
}
if (fontJobs.length) {
  mkdirSync(mobileCache, { recursive: true });
  await lanes(fontJobs, async ({ file, dst, chars }) => {
    const unicodes = chars.sort((a, b) => a - b).map((c) => c.toString(16)).join(',');
    const hit = join(mobileCache, createHash('sha1').update(readFileSync(file)).update(unicodes).digest('hex') + '.woff2');
    if (!existsSync(hit)) await run(pyftsubset, [file, `--unicodes=${unicodes}`, '--flavor=woff2', '--layout-features=*', '--no-hinting', `--output-file=${hit}.tmp`]).then(() => renameSync(hit + '.tmp', hit));
    cpSync(hit, dst);
    const s = (slim['vendor/fonts'] ||= { files: 0, was: 0, now: 0 });
    s.files++; s.was += statSync(file).size; s.now += statSync(dst).size;
  }).catch((e) => { throw new Error(`pyftsubset failed (pip install fonttools brotli, or set PYFTSUBSET): ${e.message}`); });
}
writeFileSync(join(out, 'vendor/fonts/fonts.css'), css);

const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: game, encoding: 'utf8' }).trim();
// Dirty means a change in what the package is made of (the KEEP paths above), not notes or captures under docs/.
const dirty = execFileSync('git', ['status', '--porcelain', '--', 'index.html', 'tools/editor/save-editor.html', 'engine', 'database', 'mods', 'assets'], { cwd: game, encoding: 'utf8' }).trim() ? '+dirty' : '';
// version: the 说明 shows it (engine/app.js gameVersion), from the same package.json the release bumps (天使之翼723@devblog).
const version = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).version;
// --official (npm run release:*): the package players get, the only one that checks for and loads online updates (platforms/desktop/main.js,
// docs/在线增量更新方案与开发交接_2026-11-23.md §2). A build without it (development, checks, a build from the open-source mirror)
// never goes online. The package's snapshot goes beside it, release/snapshots/<channel>-<version>.json: the base the first update
// after it is measured against (tools/update/build_update.mjs, publish_update.mjs --snapshot-only).
const OFFICIAL = process.argv.includes('--official');
if (OFFICIAL && dirty) throw new Error('--official from a working tree with uncommitted game files: commit first');
writeFileSync(join(out, 'build.json'), JSON.stringify({ version, commit: commit + dirty, built: new Date().toISOString(), ...(MOBILE ? { profile: 'mobile' } : {}), ...(OFFICIAL ? { updates: 'official' } : {}), music }, null, 1));
if (OFFICIAL) {
  const { snapshotOf } = createRequire(import.meta.url)('./updater.js');
  const channel = MOBILE ? 'mobile' : 'desktop', snapFile = join(dirname(out), 'release', 'snapshots', `${channel}-${version}.json`);
  mkdirSync(dirname(snapFile), { recursive: true });
  const snap = snapshotOf(out, { channel, version, commit });
  writeFileSync(snapFile, JSON.stringify(snap, null, 1) + '\n');
  console.log(`  --official: updates on; snapshot ${relative(process.cwd(), snapFile)} (${Object.keys(snap.files).length} files)`);
}
const mb = (n) => `${(n / 2 ** 20).toFixed(1)} MB`;
for (const [label, s] of Object.entries(slim)) console.log(`  --mobile ${label}: ${s.files} files, ${mb(s.was)} → ${mb(s.now)}`);
if (MOBILE) console.log(`  --mobile total: ${mb(walk(out).reduce((n, f) => n + statSync(f).size, 0))}`);
console.log(`${relative(process.cwd(), out) || out}: ${files} game files, ${(bytes / 2 ** 20).toFixed(1)} MB (${(webpSaved / 2 ** 20).toFixed(1)} MB less as WebP) + vendor (three ${threeVersion} with ${addons.size} addon files, fonts) @ ${commit}${dirty}; local audio: ${Object.entries(music).map(([k, fs]) => `${k}=${fs.map((f) => f.split('/').at(-2)).join('+')}`).join(' ') || 'none'}`);
