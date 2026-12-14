// Builds src/data.json from the Supermart CSV (or the markdown table export).
// Two date formats are parsed separately, never guessed:
//   DD-MM-YYYY (hyphens) -> day-month-year
//   M/D/YYYY   (slashes) -> month-day-year
import fs from 'node:fs';
import path from 'node:path';

// Single source of truth for the dashboard data.
const SOURCE = 'src/Supermart Grocery Sales - Retail Analytics Dataset.csv';
const input = process.argv[2] || SOURCE;
if (!fs.existsSync(input)) {
  console.error('Data file not found: ' + input);
  process.exit(1);
}

const raw = fs.readFileSync(input, 'utf8').replace(/\r/g, '');
let records = [];

{
  const rows = parseCsv(raw);
  const header = rows.shift().map(h => h.trim());
  const idx = name => header.indexOf(name);
  const col = ['Order ID', 'Customer Name', 'Category', 'Sub Category', 'City', 'Order Date', 'Region', 'Sales', 'Discount', 'Profit', 'State'];
  const map = col.map(idx);
  if (map.some(i => i < 0)) {
    console.error('Missing columns. Found:', header.join(' | '));
    process.exit(1);
  }
  for (const r of rows) {
    if (!r.length || r.every(c => c === '')) continue;
    records.push(map.map(i => (r[i] ?? '').trim()));
  }
}

function parseCsv(text) {
  const out = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BANDS = ['10–15%', '15–20%', '20–25%', '25–30%', '30–35%'];

const uniq = [];
const addDim = (arr, v) => { let i = arr.indexOf(v); if (i < 0) { i = arr.length; arr.push(v); } return i; };

const cats = [], subs = [], cities = [], regions = [];
const rows = [];
const seenOrder = new Set();
let duplicateOrders = 0;
let blankFields = 0;
let badDates = 0;
const formats = { hyphen: 0, slash: 0 };
let minDay = Infinity, maxDay = -Infinity;

const MONTH_START = Date.UTC(2015, 0, 1);
const DAY = 86400000;

for (const r of records) {
  const [orderId, , cat, sub, city, dateStr, region, salesS, discS, profitS] = r;
  let blank = false;
  for (const v of r) if (v === '' || v === 'NA' || v === 'null') blank = true;
  if (blank) { blankFields++; if (!dateStr) continue; }

  let y, m, d;
  let mt;
  if ((mt = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(dateStr))) {
    d = +mt[1]; m = +mt[2]; y = +mt[3]; formats.hyphen++;
  } else if ((mt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dateStr))) {
    m = +mt[1]; d = +mt[2]; y = +mt[3]; formats.slash++;
  } else {
    badDates++;
    console.error('Unparsed date:', JSON.stringify(dateStr), 'order', orderId);
    continue;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) { badDates++; console.error('Impossible date', dateStr); continue; }

  const t = Date.UTC(y, m - 1, d);
  if (new Date(t).getUTCDate() !== d) { badDates++; console.error('Rollover date', dateStr); continue; }
  const day = Math.round((t - MONTH_START) / DAY);
  if (day < minDay) minDay = day;
  if (day > maxDay) maxDay = day;

  const sales = Math.round(+salesS);
  const disc = Math.round(+discS * 100); // percent, 10..35
  const profit = Math.round(+profitS * 100) / 100;

  if (seenOrder.has(orderId)) duplicateOrders++;
  seenOrder.add(orderId);

  const band = Math.min(4, Math.max(0, Math.floor((disc - 10) / 5 + 1e-9)));
  rows.push([
    addDim(cats, cat),
    addDim(subs, sub),
    addDim(cities, city),
    addDim(regions, region),
    day,
    sales,
    disc,
    Math.round(profit * 100),
    band,
  ]);
}

// Alphabetical dimensions keep colour and filter order stable across tabs.
function sortDim(names, col) {
  const order = names.map((v, i) => [v, i]).sort((a, b) => a[0].localeCompare(b[0]));
  const remap = new Array(names.length);
  order.forEach(([, oldIdx], newIdx) => { remap[oldIdx] = newIdx; });
  for (const r of rows) r[col] = remap[r[col]];
  return order.map(([v]) => v);
}
const sortedCats = sortDim(cats, 0);
const sortedSubs = sortDim(subs, 1);
const sortedCities = sortDim(cities, 2);
const sortedRegions = sortDim(regions, 3);
cats.length = 0; cats.push(...sortedCats);
subs.length = 0; subs.push(...sortedSubs);
cities.length = 0; cities.push(...sortedCities);
regions.length = 0; regions.push(...sortedRegions);

rows.sort((a, b) => a[4] - b[4] || a[0] - b[0]);

const iso = day => new Date(MONTH_START + day * DAY).toISOString().slice(0, 10);

const data = {
  meta: {
    source: path.basename(input),
    rowCount: rows.length,
    expectedRows: 9994,
    dateMin: iso(minDay),
    dateMax: iso(maxDay),
    parsed: formats,
    unparsed: badDates,
    duplicateOrders,
    blankFields,
    categories: cats,
    subCategories: subs,
    cities,
    regions,
    bands: BANDS,
    months: MONTHS,
  },
  rows,
};

fs.mkdirSync('src', { recursive: true });
fs.writeFileSync('src/data.json', JSON.stringify(data));

// ---- reconciliation report -------------------------------------------------
const sum = (f) => rows.reduce((t, r) => t + f(r), 0);
const totalSales = sum(r => r[5]);
const totalProfit = sum(r => r[7]) / 100;
const totalDisc = sum(r => r[6]);
const n = rows.length;

const group = (keyFn) => {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    const g = m.get(k) || { s: 0, p: 0, n: 0 };
    g.s += r[5]; g.p += r[7] / 100; g.n++;
    m.set(k, g);
  }
  return m;
};
const rank = (m, labels) => [...m.entries()]
  .map(([k, g]) => [labels ? labels[k] : k, g])
  .sort((a, b) => b[1].s - a[1].s);

const inr = v => '₹' + Math.round(v).toLocaleString('en-IN');
const L = v => (v / 1e5).toFixed(2) + ' L';
const P = v => (v * 100).toFixed(2) + '%';

console.log('=== DATA BUILD ===');
console.log('rows             ', n, n === 9994 ? '(all rows)' : `(of 9994 expected — ${9994 - n} missing from the source file)`);
console.log('unparsed dates   ', badDates);
console.log('duplicate orders ', duplicateOrders, ' blank fields', blankFields);
console.log('date range       ', iso(minDay), '→', iso(maxDay));
console.log('date formats     ', formats);
console.log('total sales      ', inr(totalSales), L(totalSales));
console.log('total profit     ', inr(totalProfit), L(totalProfit));
console.log('profit margin    ', P(totalProfit / totalSales));
console.log('orders           ', n);
console.log('avg order value  ', inr(totalSales / n));
console.log('avg discount     ', P(totalDisc / 100 / n));
console.log('\nyear:');
const yearOf = r => new Date(MONTH_START + r[4] * DAY).getUTCFullYear();
for (const [y, g] of [...group(yearOf).entries()].sort((a, b) => a[0] - b[0]).map(([k, g]) => [k, g])) {
  console.log(' ', y, L(g.s), L(g.p), P(g.p / g.s), g.n);
}
console.log('\ncategory:');
for (const [k, g] of rank(group(r => r[0]), cats)) console.log(' ', k.padEnd(20), L(g.s), P(g.s / totalSales), P(g.p / g.s), g.n);
console.log('\nregion:');
for (const [k, g] of rank(group(r => r[3]), regions)) console.log(' ', k.padEnd(10), L(g.s), P(g.s / totalSales), P(g.p / g.s), g.n);
console.log('\ncity top 5:');
for (const [k, g] of rank(group(r => r[2]), cities).slice(0, 5)) console.log(' ', k.padEnd(16), L(g.s), P(g.p / g.s), g.n);
console.log('\nsub-category lowest margin (top 5):');
const subG = [...group(r => r[1]).entries()].map(([k, g]) => [subs[k], g]).sort((a, b) => a[1].p / a[1].s - b[1].p / b[1].s);
for (const [k, g] of subG.slice(0, 5)) console.log(' ', k.padEnd(18), L(g.s), P(g.p / g.s));
console.log('\ndiscount band:');
const bandG = group(r => r[8]);
for (let i = 0; i < 5; i++) {
  const g = bandG.get(i); if (!g) { console.log('  band', i, 'EMPTY'); continue; }
  console.log(' ', BANDS[i].padEnd(8), L(g.s), L(g.p), P(g.p / g.s), g.n);
}

// correlation checks
const corr = (a, b) => {
  const n2 = a.length;
  const ma = a.reduce((t, v) => t + v, 0) / n2, mb = b.reduce((t, v) => t + v, 0) / n2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n2; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
  return num / Math.sqrt(da * db);
};
console.log('\ncorr(discount, profit) ', corr(rows.map(r => r[6]), rows.map(r => r[7])).toFixed(4));
console.log('corr(discount, margin) ', corr(rows.map(r => r[6]), rows.map(r => r[7] / r[5])).toFixed(4));
console.log('corr(sales, profit)    ', corr(rows.map(r => r[5]), rows.map(r => r[7])).toFixed(4));

// integrity: every breakdown sums back to the total
let ok = true;
const check = (label, m) => {
  const s = [...m.values()].reduce((t, g) => t + g.s, 0);
  const p = [...m.values()].reduce((t, g) => t + g.p, 0);
  const cnt = [...m.values()].reduce((t, g) => t + g.n, 0);
  const good = s === totalSales && Math.abs(p - totalProfit) < 1 && cnt === n;
  if (!good) ok = false;
  console.log(`  ${good ? 'OK  ' : 'FAIL'} ${label}  sales ${s}  profit ${p.toFixed(2)}  rows ${cnt}`);
};
console.log('\nsum-back checks:');
check('category', group(r => r[0]));
check('sub-category', group(r => r[1]));
check('city', group(r => r[2]));
check('region', group(r => r[3]));
check('month', group(r => r[4]));
check('discount band', group(r => r[8]));
console.log('data.json', (fs.statSync('src/data.json').size / 1024).toFixed(0) + ' KB');
if (!ok) process.exit(2);
