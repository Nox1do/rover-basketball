import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { compactCrosswalk } from './compact-map.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const version = (await read('VERSION')).trim();
const pkg = JSON.parse(await read('package.json'));
if (!/^\d+\.\d+\.\d+$/.test(version) || pkg.version !== version) {
  throw new Error('VERSION and package.json disagree');
}
const master = JSON.parse(await read('data/cbb-team-crosswalk.json'));
const compact = compactCrosswalk(master);
const header = [
  '// ==UserScript==',
  '// @name         Kalshi',
  '// @namespace    https://roversport.net/',
  '// @version      ' + version,
  '// @description  CBB ESPN / FOX / Kalshi score verification and guarded result-field fill.',
  '// @match        https://www.roversport.net/adm/es/*',
  '// @match        https://roversport.net/adm/es/*',
  '// @match        https://www.roversport.lol/adm/es/*',
  '// @match        https://roversport.lol/adm/es/*',
  '// @grant        GM_xmlhttpRequest',
  '// @grant        GM.xmlHttpRequest',
  '// @grant        unsafeWindow',
  '// @connect      site.api.espn.com',
  '// @connect      api.foxsports.com',
  '// @connect      api.elections.kalshi.com',
  '// @noframes',
  '// @run-at       document-idle',
  '// @updateURL    https://raw.githubusercontent.com/Nox1do/rover-basketball/main/Kalshi/dist/Kalshi.meta.js',
  '// @downloadURL  https://raw.githubusercontent.com/Nox1do/rover-basketball/main/Kalshi/dist/Kalshi.user.js',
  '// @homepageURL  https://github.com/Nox1do/rover-basketball/tree/main/Kalshi',
  '// ==/UserScript==',
].join('\n');

const result = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['src/main.js'],
  outfile: 'dist/Kalshi.user.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['firefox115'],
  minify: true,
  legalComments: 'none',
  charset: 'utf8',
  banner: { js: header },
  define: { __TEAM_MAP__: JSON.stringify(compact), __TEAM_NAMES__: JSON.stringify(Object.fromEntries(Object.values(master.teams).map(t=>[t.rover_code,t.rover_name]))), __VERSION__: JSON.stringify(version) },
  write: false,
});
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/Kalshi.user.js', root), result.outputFiles[0].contents);
await writeFile(new URL('dist/Kalshi.meta.js', root), header + '\n');
console.log('Built', version, Object.keys(compact).length, 'teams');
