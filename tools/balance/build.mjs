// Build a self-contained simulator that works from file:// with no server or network.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
const source = 'tools/balance/';
const bundle = async file => (await build({
  entryPoints: [source + file], platform: 'browser', bundle: true, write: false,
  format: 'iife', minify: true, target: 'es2022', legalComments: 'inline',
})).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const [ui, worker, template, styles] = await Promise.all([
  bundle('ui.ts'), bundle('worker.ts'), readFile(source + 'index.html', 'utf8'), readFile(source + 'style.css', 'utf8'),
]);
let fonts = '';
for (const [name, weight] of [['pixelify-sans', 700], ['atkinson-hyperlegible', 400], ['atkinson-hyperlegible', 700]]) {
  const data = await readFile('node_modules/@fontsource/' + name + '/files/' + name + '-latin-' + weight + '-normal.woff2');
  fonts += "@font-face{font-family:" + name + ";font-weight:" + weight + ";src:url(data:font/woff2;base64," + data.toString('base64') + ") format('woff2')}";
}
const licenses = await Promise.all(['pixelify-sans', 'atkinson-hyperlegible'].map(name =>
  readFile('node_modules/@fontsource/' + name + '/LICENSE', 'utf8')));
const example = execFileSync(process.execPath, ['--import', 'tsx', source + 'cli.ts'], { encoding: 'utf8' });
const parts = { ui, worker, example, css: fonts + styles, licenses: licenses.join('\n').replaceAll('--', '–') };
const html = template.replace(/@@(\w+)@@/g, (_, key) => parts[key]);
await mkdir('dist-dev', { recursive: true });
await writeFile('dist-dev/balance.html', html);
console.log('Open ' + process.cwd() + '/dist-dev/balance.html');
