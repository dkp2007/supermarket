// Headless Edge probe: collects console errors and key DOM values from index.html
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const tmp = path.join(os.tmpdir(), 'siq-probe');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

const html = fs.readFileSync('index.html', 'utf8');
const probe = `
<script>
window.__errs = [];
window.addEventListener('error', e => window.__errs.push('ERROR ' + e.message));
window.addEventListener('unhandledrejection', e => window.__errs.push('REJECT ' + e.reason));
var oe = console.error;
console.error = function () { window.__errs.push('CONSOLE ' + Array.prototype.join.call(arguments, ' ')); oe.apply(console, arguments); };
setTimeout(function () {
  function t(id) { var el = document.getElementById(id); return el ? el.textContent.trim() : '[missing]'; }
  var d = window.__dash;
  var out = {
    errors: window.__errs,
    kpi: [t('kpiSales'), t('kpiProfit'), t('kpiMargin'), t('kpiOrders'), t('kpiAov'), t('kpiDisc')],
    insight1: t('ins1'),
    chips: t('chips'),
    dataCheck: t('dcRows') + '/' + t('dcTotal') + ' ' + t('dcDates') + ' unparsed=' + t('dcUnparsed'),
    charts: d ? Object.keys(d.charts) : [],
    chartSizes: d ? Object.keys(d.charts).map(k => k + ':' + d.charts[k].width + 'x' + d.charts[k].height) : [],
    scrollOverflow: (function () {
      var de = document.documentElement;
      var wide = [];
      document.querySelectorAll('main *, header *').forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.right > de.clientWidth + 1) wide.push((el.id || el.className || el.tagName) + ':' + Math.round(r.right));
      });
      return { docWidth: de.scrollWidth, clientWidth: de.clientWidth, bodyH: document.body.scrollHeight, wide: wide.slice(0, 8) };
    })(),
    quadrantRows: document.querySelectorAll('#qTable tbody tr').length,
    heatCells: document.querySelectorAll('#heatmap .hc').length
  };
  var el = document.createElement('pre');
  el.id = 'PROBE';
  el.textContent = JSON.stringify(out, null, 1);
  document.documentElement.appendChild(el);
}, 1800);
</script>
</body>`;

const file = path.join(tmp, 'probe.html');
fs.writeFileSync(file, html.replace('</body>', probe));

const args = [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--user-data-dir=' + path.join(tmp, 'profile'),
  '--allow-file-access-from-files',
  '--virtual-time-budget=6000', '--window-size=1366,768',
  '--dump-dom', 'file:///' + file.replace(/\\/g, '/')
];

let dom = '';
try {
  dom = execFileSync(EDGE, args, { encoding: 'utf8', maxBuffer: 80 * 1024 * 1024, timeout: 90000 });
} catch (e) {
  dom = (e.stdout || '') + (e.stderr || '');
}

const m = /<pre id="PROBE">([\s\S]*?)<\/pre>/.exec(dom);
if (!m) {
  console.log('NO PROBE OUTPUT. DOM length', dom.length);
  console.log(dom.slice(0, 1200));
  process.exit(1);
}
const unescape = s => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
console.log(unescape(m[1]));

// screenshots of each tab at 1366 wide
const shot = (name, extra, h) => {
  const f = path.join(tmp, name + '.html');
  fs.writeFileSync(f, html.replace('</body>', extra + '</body>'));
  execFileSync(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + path.join(tmp, 'profile2'),
    '--allow-file-access-from-files', '--hide-scrollbars',
    '--virtual-time-budget=6000', '--window-size=1366,' + h,
    '--screenshot=' + path.join(tmp, name + '.png'),
    'file:///' + f.replace(/\\/g, '/')
  ], { stdio: 'ignore', timeout: 90000 });
  return path.join(tmp, name + '.png');
};
const which = process.argv[2] || 'all';
const tabs = { tab1: 1, tab2: 2, tab3: 3, tab4: 4 };
if (which === 'all' || which === 'shots') {
  for (const [name, n] of Object.entries(tabs)) {
    const p = shot(name, `<style>*{animation:none!important;transition:none!important}</style><script>setTimeout(function(){document.querySelector("[data-tab=\"${n}\"]").click();},1200);</script>`, 1300);
    console.log(p);
  }
  // print check: one landscape page per tab
  const pdf = path.join(tmp, 'print.pdf');
  execFileSync(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + path.join(tmp, 'profile3'),
    '--allow-file-access-from-files', '--virtual-time-budget=6000', '--window-size=1366,768',
    '--no-pdf-header-footer', '--print-to-pdf=' + pdf,
    'file:///' + path.join(tmp, 'probe.html').replace(/\\/g, '/')
  ], { stdio: 'ignore', timeout: 90000 });
  const buf = fs.readFileSync(pdf);
  const pages = (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  console.log('print.pdf pages=' + pages + ' size=' + (buf.length / 1024).toFixed(0) + 'KB ' + pdf);
}
