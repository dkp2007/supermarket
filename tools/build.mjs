// Inlines CSS, data, Chart.js and app code into one self-contained index.html
import fs from 'node:fs';

const read = p => fs.readFileSync(p, 'utf8');
const css = read('src/styles.css');
const data = fs.readFileSync('src/data.json', 'utf8');
const chart = read('tools/vendor/chart.umd.js');
const app = read('src/app.js');
const tpl = read('src/template.html');
const logoBytes = fs.readFileSync('src/logo.webp');
const logo = 'data:image/webp;base64,' + logoBytes.toString('base64');

for (const [name, src] of [['chart.js', chart], ['app.js', app], ['data.json', data]]) {
  if (/<\/script/i.test(src)) throw new Error(name + ' contains a closing script tag');
}

const out = tpl
  .replace('__LOGO__', () => logo)
  .replace('/*__CSS__*/', () => css)
  .replace('/*__DATA__*/', () => data)
  .replace('/*__CHARTJS__*/', () => chart)
  .replace('/*__APP__*/', () => app);

fs.writeFileSync('index.html', out);
console.log('index.html', (Buffer.byteLength(out) / 1024).toFixed(0) + ' KB',
  '| css', (css.length / 1024).toFixed(0) + 'KB',
  '| data', (data.length / 1024).toFixed(0) + 'KB',
  '| chart.js', (chart.length / 1024).toFixed(0) + 'KB',
  '| app', (app.length / 1024).toFixed(0) + 'KB',
  '| logo', (logo.length / 1024).toFixed(1) + 'KB');
