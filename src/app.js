/* Supermart Grocery Sales Dashboard — Sapphire IQ
   All figures are computed live from the embedded rows, so every filter
   recalculates every card and chart. Ratios are always SUM ÷ SUM. */
(function () {
  'use strict';

  var DATA = JSON.parse(document.getElementById('data').textContent);
  var M = DATA.meta;
  var EPOCH = Date.UTC(2015, 0, 1), DAYMS = 86400000;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------- rows ---------- */
  var ROWS = DATA.rows.map(function (r) {
    var d = new Date(EPOCH + r[4] * DAYMS);
    var y = d.getUTCFullYear(), mo = d.getUTCMonth();
    return {
      c: r[0], s: r[1], ci: r[2], rg: r[3], day: r[4],
      sales: r[5], disc: r[6], profit: r[7] / 100, band: r[8],
      y: y, mo: mo, q: Math.floor(mo / 3) + 1, mi: (y - 2015) * 12 + mo, date: d
    };
  });

  var CAT = M.categories, SUB = M.subCategories, CITY = M.cities, REG = M.regions, BANDS = M.bands;
  var CITY_OF = function (i) { return CITY[i]; };

  var CAT_COLORS = ['#4f46e5', '#0ea5e9', '#7c3aed', '#0891b2', '#16a34a', '#c2410c', '#be185d'];
  var REG_COLORS = ['#1e3a8a', '#2563eb', '#94a3b8', '#7c3aed', '#0e7490'];
  var BAND_COLORS = ['#c7d7fb', '#9fb8f7', '#6f8ff0', '#4569e0', '#2447d6'];
  var GRID = '#e8eefa';
  var AXIS = '#6b7ea3';

  /* ---------- formatting (Indian) ---------- */
  var nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function inr(n) { return '₹' + nf0.format(Math.round(n)); }
  function inr2(n) { return '₹' + nf2.format(n); }
  function short(n) {
    var a = Math.abs(n);
    if (a >= 1e7) return '₹' + (n / 1e7).toFixed(2) + ' Cr';
    if (a >= 1e5) return '₹' + (n / 1e5).toFixed(1) + ' L';
    return '₹' + nf0.format(Math.round(n));
  }
  function shortAxis(n) {
    var a = Math.abs(n);
    if (a >= 1e7) return (n / 1e7).toFixed(2) + ' Cr';
    if (a >= 1e5) return Math.round(n / 1e5) + ' L';
    return nf0.format(Math.round(n));
  }
  function pct(v) { return v.toFixed(1) + '%'; }
  function lakh(v) { return (v / 1e5).toFixed(1); }

  /* ---------- state ---------- */
  var state = {
    tab: 1, year: null, month: null, category: null, sub: null,
    region: null, city: null, band: null,
    trend: 'monthly', cityMetric: 'sales'
  };

  function match(r) {
    if (state.year !== null && r.y !== state.year) return false;
    if (state.month !== null && r.mo !== state.month) return false;
    if (state.category !== null && r.c !== state.category) return false;
    if (state.sub !== null && r.s !== state.sub) return false;
    if (state.region !== null && r.rg !== state.region) return false;
    if (state.city !== null && r.ci !== state.city) return false;
    if (state.band !== null && r.band !== state.band) return false;
    return true;
  }

  function agg(rows) {
    var s = 0, p = 0, d = 0;
    for (var i = 0; i < rows.length; i++) { s += rows[i].sales; p += rows[i].profit; d += rows[i].disc; }
    var n = rows.length;
    return {
      n: n, sales: s, profit: p, disc: d,
      margin: s ? p / s * 100 : 0,
      aov: n ? s / n : 0,
      avgDisc: n ? d / n : 0
    };
  }

  function groupBy(rows, keyFn) {
    var m = new Map();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], k = keyFn(r);
      var g = m.get(k);
      if (!g) { g = { s: 0, p: 0, n: 0 }; m.set(k, g); }
      g.s += r.sales; g.p += r.profit; g.n++;
    }
    return m;
  }
  function ranked(rows, keyFn) {
    var out = [];
    groupBy(rows, keyFn).forEach(function (g, k) {
      out.push({ k: k, s: g.s, p: g.p, n: g.n, margin: g.s ? g.p / g.s * 100 : 0 });
    });
    return out.sort(function (a, b) { return b.s - a.s; });
  }
  function subStats(rows) {
    return SUB.map(function (name, i) {
      var g = { s: 0, p: 0, n: 0 };
      for (var j = 0; j < rows.length; j++) {
        var r = rows[j];
        if (r.s === i) { g.s += r.sales; g.p += r.profit; g.n++; }
      }
      return { i: i, name: name, s: g.s, p: g.p, n: g.n, margin: g.s ? g.p / g.s * 100 : 0 };
    }).filter(function (x) { return x.n > 0; });
  }

  function median(arr) {
    if (!arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var mid = Math.floor(a.length / 2);
    return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
  }
  function corr(rows, fx, fy) {
    var n = rows.length;
    if (n < 3) return 0;
    var sx = 0, sy = 0, i;
    for (i = 0; i < n; i++) { sx += fx(rows[i]); sy += fy(rows[i]); }
    var mx = sx / n, my = sy / n, num = 0, dx = 0, dy = 0;
    for (i = 0; i < n; i++) {
      var a = fx(rows[i]) - mx, b = fy(rows[i]) - my;
      num += a * b; dx += a * a; dy += b * b;
    }
    return dx && dy ? num / Math.sqrt(dx * dy) : 0;
  }
  function linfit(rows, fx, fy) {
    var n = rows.length, sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (var i = 0; i < n; i++) {
      var x = fx(rows[i]), y = fy(rows[i]);
      sx += x; sy += y; sxy += x * y; sxx += x * x;
    }
    var den = n * sxx - sx * sx;
    if (!den) return null;
    var b = (n * sxy - sx * sy) / den;
    var a = (sy - b * sx) / n;
    return { a: a, b: b };
  }

  /* ---------- Chart.js setup ---------- */
  Chart.defaults.font.family = '"Segoe UI",Inter,system-ui,-apple-system,sans-serif';
  Chart.defaults.font.size = 10.5;
  Chart.defaults.color = AXIS;
  Chart.defaults.animation = { duration: 300 };
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.plugins.legend.display = false;
  Chart.defaults.plugins.tooltip.backgroundColor = '#0b1b3a';
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.titleFont = { weight: '700', size: 11.5 };
  Chart.defaults.plugins.tooltip.bodyFont = { size: 11 };
  Chart.defaults.plugins.tooltip.boxPadding = 3;
  Chart.defaults.plugins.tooltip.usePointStyle = true;

  var charts = {};

  /* value labels on bars, so colour is never the only cue */
  var barValues = {
    id: 'barValues',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || opts.on !== true) return;
      var ctx = chart.ctx;
      ctx.save();
      ctx.font = '600 9.5px "Segoe UI",Inter,sans-serif';
      ctx.fillStyle = '#12224a';
      chart.data.datasets.forEach(function (ds, di) {
        var meta = chart.getDatasetMeta(di);
        if (meta.hidden) return;
        meta.data.forEach(function (el, i) {
          var raw = ds.data[i];
          var v = typeof raw === 'object' && raw !== null ? (raw.x || 0) : raw;
          if (v == null) return;
          var txt = opts.format ? opts.format(v, i) : nf0.format(v);
          if (opts.horizontal) {
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(txt, el.x + 5, el.y);
          } else {
            ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
            ctx.fillText(txt, el.x, el.y - 3);
          }
        });
      });
      ctx.restore();
    }
  };

  /* share labels inside a doughnut */
  var donutShare = {
    id: 'donutShare',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || opts.on === false) return;
      var meta = chart.getDatasetMeta(0);
      var total = chart.data.datasets[0].data.reduce(function (a, b) { return a + b; }, 0);
      if (!total) return;
      var ctx = chart.ctx;
      ctx.save();
      ctx.font = '700 10px "Segoe UI",Inter,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      meta.data.forEach(function (el, i) {
        var v = chart.data.datasets[0].data[i];
        var share = v / total * 100;
        if (share < 6) return;
        var pos = el.tooltipPosition();
        var r = (el.outerRadius + el.innerRadius) / 2;
        var ang = (el.startAngle + el.endAngle) / 2;
        var x = el.x + Math.cos(ang) * r, y = el.y + Math.sin(ang) * r;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(pct(share), x, y);
      });
      ctx.restore();
    }
  };

  /* quadrant shading + reference lines */
  var quadrant = {
    id: 'quadrant',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || opts.xLine == null) return;
      var area = chart.chartArea, sx = chart.scales.x, sy = chart.scales.y;
      var xp = sx.getPixelForValue(opts.xLine), yp = sy.getPixelForValue(opts.yLine);
      var ctx = chart.ctx;
      ctx.save();
      ctx.fillStyle = 'rgba(190,24,93,.075)';
      ctx.fillRect(Math.max(area.left, xp), Math.max(area.top, yp), Math.max(0, area.right - xp), Math.max(0, area.bottom - yp));
      ctx.setLineDash([5, 4]); ctx.lineWidth = 1; ctx.strokeStyle = '#8397bd';
      ctx.beginPath(); ctx.moveTo(xp, area.top); ctx.lineTo(xp, area.bottom); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(area.left, yp); ctx.lineTo(area.right, yp); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '9.5px "Segoe UI",Inter,sans-serif';
      ctx.fillStyle = '#7d3a5f';
      ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillText(opts.shadeLabel || '', area.right - 5, Math.min(area.bottom - 12, yp + 4));
      ctx.fillStyle = '#8397bd';
      ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      if (opts.yLabel) ctx.fillText(opts.yLabel, area.left + 74, yp - 3);
      ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      if (opts.xLabel) ctx.fillText(opts.xLabel, area.right - 4, area.top + 2);
      ctx.restore();
    }
  };

  Chart.register(barValues, donutShare, quadrant);

  function paint(id, cfg) {
    var el = document.getElementById(id);
    if (!el) return null;
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
    charts[id] = new Chart(el.getContext('2d'), cfg);
    return charts[id];
  }

  function baseTooltip(extra) {
    return {
      callbacks: {
        label: function (ctx) {
          return extra ? extra(ctx) : '';
        }
      }
    };
  }

  var tickX = { color: AXIS, font: { size: 9.5 }, maxRotation: 0, autoSkip: true };
  var tickY = { color: AXIS, font: { size: 9.5 } };
  var gridY = { color: GRID, drawTicks: false };
  var gridX = { color: GRID, drawTicks: false };

  /* ---------- filters ---------- */
  var selects = {
    year: document.getElementById('fYear'),
    month: document.getElementById('fMonth'),
    category: document.getElementById('fCategory'),
    sub: document.getElementById('fSub'),
    region: document.getElementById('fRegion'),
    city: document.getElementById('fCity'),
    band: document.getElementById('fBand')
  };

  function fillSelect(sel, items, placeholder) {
    var html = '<option value="">' + placeholder + '</option>';
    items.forEach(function (it) { html += '<option value="' + it.v + '">' + it.t + '</option>'; });
    sel.innerHTML = html;
  }

  function buildFilterOptions() {
    var years = [];
    ROWS.forEach(function (r) { if (years.indexOf(r.y) < 0) years.push(r.y); });
    years.sort();
    fillSelect(selects.year, years.map(function (y) { return { v: y, t: y }; }), 'All years');
    fillSelect(selects.month, MONTHS.map(function (m, i) { return { v: i, t: m }; }), 'All months');
    fillSelect(selects.category, CAT.map(function (c, i) { return { v: i, t: c }; }), 'All categories');
    fillSelect(selects.region, REG.map(function (r, i) { return { v: i, t: r }; }), 'All regions');
    fillSelect(selects.city, CITY.map(function (c, i) { return { v: i, t: c }; }), 'All cities');
    fillSelect(selects.band, BANDS.map(function (b, i) { return { v: i, t: b }; }), 'All bands');
    rebuildSubOptions();
  }

  function rebuildSubOptions() {
    var items = [];
    SUB.forEach(function (s, i) {
      if (state.category === null) { items.push({ v: i, t: s }); return; }
      for (var j = 0; j < ROWS.length; j++) {
        if (ROWS[j].s === i && ROWS[j].c === state.category) { items.push({ v: i, t: s }); break; }
      }
    });
    fillSelect(selects.sub, items, 'All sub-categories');
    if (state.sub !== null && !items.some(function (it) { return it.v === state.sub; })) state.sub = null;
  }

  function syncSelects() {
    Object.keys(selects).forEach(function (k) {
      selects[k].value = state[k] === null ? '' : String(state[k]);
    });
    selects.sub.disabled = false;
  }

  function setFilter(key, value) {
    state[key] = state[key] === value ? null : value;
    if (key === 'category') { state.sub = null; rebuildSubOptions(); }
    syncSelects();
    render();
  }

  function clearAll() {
    ['year', 'month', 'category', 'sub', 'region', 'city', 'band'].forEach(function (k) { state[k] = null; });
    rebuildSubOptions();
    syncSelects();
    render();
  }

  Object.keys(selects).forEach(function (key) {
    selects[key].addEventListener('change', function (e) {
      var v = e.target.value;
      state[key] = v === '' ? null : Number(v);
      if (key === 'category') { state.sub = null; rebuildSubOptions(); }
      syncSelects();
      render();
    });
  });

  document.getElementById('resetBtn').addEventListener('click', clearAll);

  /* ---------- chips ---------- */
  var LABELS = {
    year: 'Year', month: 'Month', category: 'Category', sub: 'Sub-category',
    region: 'Region', city: 'City', band: 'Discount band'
  };
  function chipValue(key, v) {
    if (key === 'month') return MONTHS[v];
    if (key === 'category') return CAT[v];
    if (key === 'sub') return SUB[v];
    if (key === 'region') return REG[v];
    if (key === 'city') return CITY[v];
    if (key === 'band') return BANDS[v];
    return String(v);
  }
  function renderChips() {
    var wrap = document.getElementById('chips');
    var keys = ['year', 'month', 'category', 'sub', 'region', 'city', 'band'].filter(function (k) { return state[k] !== null; });
    if (!keys.length) {
      wrap.innerHTML = '';
      return;
    }
    wrap.innerHTML = keys.map(function (k) {
      return '<span class="chip"><span class="k">' + LABELS[k] + ':</span> ' + chipValue(k, state[k]) +
        '<button type="button" aria-label="Remove ' + LABELS[k] + ' filter" data-clear="' + k + '">✕</button></span>';
    }).join('');
    wrap.querySelectorAll('[data-clear]').forEach(function (b) {
      b.addEventListener('click', function () { setFilter(b.getAttribute('data-clear'), state[b.getAttribute('data-clear')]); });
    });
  }

  /* ---------- tabs ---------- */
  var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  function showTab(n) {
    state.tab = n;
    tabBtns.forEach(function (b) {
      var on = Number(b.getAttribute('data-tab')) === n;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      var on = p.id === 'tab-' + n;
      p.classList.toggle('active', on);
      p.hidden = !on;
    });
    render();
  }
  tabBtns.forEach(function (b) {
    b.addEventListener('click', function () { showTab(Number(b.getAttribute('data-tab'))); });
  });

  /* ---------- empty state ---------- */
  function setEmpty(empty) {
    var ids = ['cardCatDonut'];
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.querySelectorAll('.card').forEach(function (card) {
        var hasCanvas = card.querySelector('canvas');
        if (!hasCanvas) return;
        card.classList.toggle('is-empty', empty);
      });
    });
    document.getElementById('noDataBanner').classList.toggle('show', empty);
  }

  /* =======================================================================
     TAB 1 — overall performance
     ======================================================================= */
  function renderKpis(a) {
    document.getElementById('kpiSales').textContent = short(a.sales);
    document.getElementById('kpiSalesSub').textContent = inr(a.sales);

    document.getElementById('kpiProfit').textContent = short(a.profit);
    document.getElementById('kpiProfitSub').textContent = inr(a.profit);

    document.getElementById('kpiMargin').textContent = pct(a.margin);
    document.getElementById('kpiMarginSub').textContent = 'profit ÷ sales';

    document.getElementById('kpiOrders').textContent = nf0.format(a.n);
    document.getElementById('kpiOrdersSub').textContent = 'orders in selection';

    document.getElementById('kpiAov').textContent = inr(a.aov);
    document.getElementById('kpiAovSub').textContent = 'sales ÷ orders';

    document.getElementById('kpiDisc').textContent = pct(a.avgDisc);
    document.getElementById('kpiDiscSub').textContent = 'average across orders';
  }

  function catStats(rows) {
    return CAT.map(function (name, i) {
      var g = { s: 0, p: 0, n: 0 };
      rows.forEach(function (r) { if (r.c === i) { g.s += r.sales; g.p += r.profit; g.n++; } });
      return { i: i, name: name, s: g.s, p: g.p, n: g.n, margin: g.s ? g.p / g.s * 100 : 0 };
    });
  }

  function renderDonut(rows, a) {
    var stats = catStats(rows).filter(function (c) { return c.s > 0; }).sort(function (x, y) { return y.s - x.s; });
    paint('catDonut', {
      type: 'doughnut',
      data: {
        labels: stats.map(function (c) { return c.name; }),
        datasets: [{
          data: stats.map(function (c) { return c.s; }),
          backgroundColor: stats.map(function (c) { return CAT_COLORS[c.i]; }),
          borderColor: '#fff', borderWidth: 2, hoverOffset: 8
        }]
      },
      options: {
        cutout: '58%',
        layout: { padding: 4 },
        plugins: {
          legend: { display: false },
          donutShare: { on: true },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var c = stats[ctx.dataIndex];
                return [c.name + ': ' + inr(c.s),
                  pct(a.sales ? c.s / a.sales * 100 : 0) + ' of sales · margin ' + pct(c.margin)];
              }
            }
          }
        },
        onClick: function (evt, els) {
          if (els.length) setFilter('category', stats[els[0].index].i);
        }
      }
    });
    document.getElementById('catLegend').innerHTML = stats.map(function (c) {
      return '<div class="item"><span class="sw" style="background:' + CAT_COLORS[c.i] + '"></span>' +
        '<span class="nm">' + c.name + '</span><span class="vl">' + pct(a.sales ? c.s / a.sales * 100 : 0) + '</span></div>';
    }).join('');
  }

  function renderRegionBar(rows, a) {
    var stats = REG.map(function (name, i) {
      var g = { s: 0, p: 0, n: 0 };
      rows.forEach(function (r) { if (r.rg === i) { g.s += r.sales; g.p += r.profit; g.n++; } });
      return { i: i, name: name, s: g.s, n: g.n, margin: g.s ? g.p / g.s * 100 : 0 };
    }).filter(function (x) { return x.n > 0; }).sort(function (x, y) { return y.s - x.s; });

    paint('regionBar', {
      type: 'bar',
      data: {
        labels: stats.map(function (s) { return s.name; }),
        datasets: [{
          data: stats.map(function (s) { return s.s; }),
          backgroundColor: stats.map(function (s) { return REG_COLORS[s.i]; }),
          borderRadius: 5, maxBarThickness: 26
        }]
      },
      options: {
        indexAxis: 'y',
        layout: { padding: { right: 52, top: 2 } },
        scales: {
          x: { beginAtZero: true, grid: gridX, ticks: Object.assign({}, tickX, { callback: function (v) { return shortAxis(v); } }) },
          y: { grid: { display: false }, ticks: Object.assign({}, tickY, { font: { size: 10.5, weight: '600' } }) }
        },
        plugins: {
          barValues: { on: true, horizontal: true, format: function (v) { return short(v); } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var s = stats[ctx.dataIndex];
                return [inr(s.s) + ' sales · ' + pct(a.sales ? s.s / a.sales * 100 : 0) + ' of total',
                  nf0.format(s.n) + ' orders · margin ' + pct(s.margin)];
              }
            }
          }
        },
        onClick: function (evt, els) { if (els.length) setFilter('region', stats[els[0].index].i); }
      }
    });

    var north = stats.filter(function (s) { return s.name === 'North'; })[0];
    document.getElementById('regionNote').innerHTML = north
      ? 'North has only ' + north.n + ' order (' + short(north.s) + ') and is not comparable. West, East, Central and South are the four regions we rank.'
      : 'All regions in the current selection.';
  }

  function monthSeries(rows) {
    var out = [];
    for (var i = 0; i < 48; i++) out.push({ s: 0, p: 0 });
    rows.forEach(function (r) { if (r.mi >= 0 && r.mi < 48) { out[r.mi].s += r.sales; out[r.mi].p += r.profit; } });
    return out;
  }

  function renderTrend(rows) {
    var series = monthSeries(rows);
    var labels = series.map(function (_, i) { return MONTHS[i % 12] + " '" + String(15 + Math.floor(i / 12)); });
    var ctx = document.getElementById('trendChart').getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, 210);
    grad.addColorStop(0, 'rgba(36,71,214,.26)');
    grad.addColorStop(1, 'rgba(36,71,214,.01)');

    if (state.trend === 'monthly') {
      paint('trendChart', {
        type: 'line',
        data: {
          labels: labels,
          datasets: [{
            label: 'Sales',
            data: series.map(function (d) { return d.s; }),
            borderColor: '#2447d6', backgroundColor: grad, fill: true,
            borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: .3
          }]
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: { grid: { display: false }, ticks: Object.assign({}, tickX, { maxTicksLimit: 12 }) },
            y: { beginAtZero: true, grid: gridY, ticks: Object.assign({}, tickY, { callback: function (v) { return shortAxis(v); } }) }
          },
          plugins: {
            tooltip: {
              callbacks: {
                label: function (c) {
                  var d = series[c.dataIndex];
                  return [inr(d.s) + ' sales', inr(d.p) + ' profit · margin ' + pct(d.s ? d.p / d.s * 100 : 0)];
                }
              }
            }
          },
          onClick: function (evt, els) {
            if (!els.length) return;
            var mi = els[0].index;
            setFilter('year', 2015 + Math.floor(mi / 12));
          }
        }
      });
      document.getElementById('trendSub').textContent = 'Monthly sales, every month in the data period. Click a point to filter by that year.';
    } else {
      var years = [];
      series.forEach(function (d, i) { var y = 2015 + Math.floor(i / 12); if (years.indexOf(y) < 0) years.push(y); });
      var ds = years.map(function (y, k) {
        var shade = [ '#93b0f8', '#5b83ec', '#3155d4', '#7a3fe8' ][k % 4];
        return {
          label: String(y),
          data: MONTHS.map(function (_, mo) { return series[(y - 2015) * 12 + mo].s; }),
          borderColor: shade, backgroundColor: shade,
          borderWidth: 2, pointRadius: 2, pointHoverRadius: 4, tension: .3
        };
      });
      paint('trendChart', {
        type: 'line',
        data: { labels: MONTHS, datasets: ds },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: { grid: { display: false }, ticks: tickX },
            y: { beginAtZero: true, grid: gridY, ticks: Object.assign({}, tickY, { callback: function (v) { return shortAxis(v); } }) }
          },
          plugins: {
            legend: {
              display: true, position: 'top', align: 'end',
              labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', font: { size: 10 } }
            },
            tooltip: {
              callbacks: { label: function (c) { return c.dataset.label + ': ' + inr(c.parsed.y); } }
            }
          },
          onClick: function (evt, els, chart) {
            if (!els.length) return;
            setFilter('year', Number(chart.data.datasets[els[0].datasetIndex].label));
          }
        }
      });
      document.getElementById('trendSub').textContent = 'The same months side by side for each year. Click a line to filter by that year.';
    }
  }

  function renderYearBar(rows) {
    var stats = ranked(rows, function (r) { return r.y; }).sort(function (x, y) { return x.k - y.k; });
    paint('yearBar', {
      type: 'bar',
      data: {
        labels: stats.map(function (s) { return String(s.k); }),
        datasets: [
          { label: 'Sales', data: stats.map(function (s) { return s.s; }), backgroundColor: '#2447d6', borderRadius: 4, maxBarThickness: 24 },
          { label: 'Profit', data: stats.map(function (s) { return s.p; }), backgroundColor: '#7a3fe8', borderRadius: 4, maxBarThickness: 24 }
        ]
      },
      options: {
        layout: { padding: { top: 14 } },
        scales: {
          x: { grid: { display: false }, ticks: tickX },
          y: { beginAtZero: true, grid: gridY, ticks: Object.assign({}, tickY, { callback: function (v) { return shortAxis(v); } }) }
        },
        plugins: {
          legend: {
            display: true, position: 'top', align: 'end',
            labels: { boxWidth: 9, boxHeight: 9, font: { size: 10 } }
          },
          tooltip: {
            callbacks: {
              label: function (c) {
                var s = stats[c.dataIndex];
                return c.dataset.label + ': ' + inr(c.parsed.y) + ' · margin ' + pct(s.margin);
              }
            }
          }
        },
        onClick: function (evt, els) { if (els.length) setFilter('year', stats[els[0].index].k); }
      }
    });
  }

  function renderTab1(rows, a) {
    renderKpis(a);
    renderDonut(rows, a);
    renderRegionBar(rows, a);
    renderTrend(rows);
    renderYearBar(rows);
    document.getElementById('ins1').innerHTML = insight1(rows, a);
  }

  function insight1(rows, a) {
    if (!a.n) return 'No data for this selection.';
    var stats = catStats(rows).filter(function (c) { return c.s > 0; });
    var topCat = stats.slice().sort(function (x, y) { return y.s - x.s; })[0];
    var shares = stats.map(function (c) { return c.s / a.sales * 100; });
    var lo = Math.min.apply(null, shares), hi = Math.max.apply(null, shares);

    var years = [];
    groupBy(rows, function (r) { return r.y; }).forEach(function (g, y) { years.push({ y: y, s: g.s }); });
    years.sort(function (x, y) { return x.y - y.y; });
    var parts = [];

    parts.push('Total sales are <b>' + short(a.sales) + '</b> from <b>' + nf0.format(a.n) + '</b> orders, with profit of <b>' +
      short(a.profit) + '</b> — a margin of <b>' + pct(a.margin) + '</b>.');

    if (topCat) {
      parts.push('<b>' + topCat.name + '</b> is the largest category at <b>' + pct(topCat.s / a.sales * 100) +
        '</b> of sales. The mix is flat: every category sits between ' + pct(lo) + ' and ' + pct(hi) + ', so no single category carries the business.');
    }

    if (years.length >= 2) {
      var first = years[0], last = years[years.length - 1];
      var growth = first.s ? (last.s - first.s) / first.s * 100 : 0;
      parts.push('Sales went from <b>' + short(first.s) + '</b> in ' + first.y + ' to <b>' + short(last.s) + '</b> in ' + last.y +
        ', a change of <b>' + (growth >= 0 ? '+' : '') + pct(growth) + '</b>. ' + last.y + ' alone holds <b>' +
        pct(last.s / a.sales * 100) + '</b> of all sales in this selection.');
    } else if (years.length === 1) {
      parts.push('Only ' + years[0].y + ' is in the selection, so no year-on-year trend is shown.');
    }

    var regs = REG.map(function (name, i) {
      var g = { s: 0, n: 0 };
      rows.forEach(function (r) { if (r.rg === i) { g.s += r.sales; g.n++; } });
      return { name: name, s: g.s, n: g.n };
    }).filter(function (x) { return x.n > 1; }).sort(function (x, y) { return y.s - x.s; });

    if (regs.length) {
      parts.push('<b>' + regs[0].name + '</b> is the strongest region at <b>' + short(regs[0].s) + '</b> (' +
        pct(regs[0].s / a.sales * 100) + ' of sales), and <b>' + regs[regs.length - 1].name + '</b> is the weakest of the comparable regions. North has 1 order and is not ranked.');
    }
    return parts.join(' ');
  }

  /* =======================================================================
     TAB 2 — product performance
     ======================================================================= */
  function renderCatDrill(rows) {
    var title = document.getElementById('catDrillTitle');
    var sub = document.getElementById('catDrillSub');
    var back = document.getElementById('drillBack');

    if (state.category !== null) {
      var stats = SUB.map(function (name, i) {
        var g = { s: 0, p: 0, n: 0 };
        rows.forEach(function (r) { if (r.s === i) { g.s += r.sales; g.p += r.profit; g.n++; } });
        return { i: i, name: name, s: g.s, n: g.n, margin: g.s ? g.p / g.s * 100 : 0 };
      }).filter(function (x) { return x.n > 0; }).sort(function (x, y) { return y.s - x.s; });

      title.textContent = 'Sales inside ' + CAT[state.category];
      sub.textContent = 'Sub-categories of ' + CAT[state.category] + '. Click one to filter, or use the back button.';
      back.style.display = 'inline-block';

      paint('catDrill', {
        type: 'bar',
        data: {
          labels: stats.map(function (s) { return s.name; }),
          datasets: [{
            data: stats.map(function (s) { return s.s; }),
            backgroundColor: CAT_COLORS[state.category],
            borderRadius: 4, maxBarThickness: 18,
            hoverBackgroundColor: '#0b1b3a'
          }]
        },
        options: {
          indexAxis: 'y',
          layout: { padding: { right: 58 } },
          scales: {
            x: { beginAtZero: true, grid: gridX, ticks: Object.assign({}, tickX, { callback: function (v) { return shortAxis(v); } }) },
            y: { grid: { display: false }, ticks: Object.assign({}, tickY, { font: { size: 10 } }) }
          },
          plugins: {
            barValues: { on: true, horizontal: true, format: function (v) { return short(v); } },
            tooltip: {
              callbacks: {
                label: function (c) {
                  var s = stats[c.dataIndex];
                  return [inr(s.s) + ' · ' + nf0.format(s.n) + ' orders', 'margin ' + pct(s.margin)];
                }
              }
            }
          },
          onClick: function (evt, els) { if (els.length) setFilter('sub', stats[els[0].index].i); }
        }
      });
      return;
    }

    back.style.display = 'none';
    title.textContent = 'Sales by category';
    sub.textContent = 'Click a category to see its sub-categories.';

    var cats = catStats(rows).filter(function (c) { return c.s > 0; }).sort(function (x, y) { return y.s - x.s; });
    var total = cats.reduce(function (t, c) { return t + c.s; }, 0);
    paint('catDrill', {
      type: 'bar',
      data: {
        labels: cats.map(function (c) { return c.name; }),
        datasets: [{
          data: cats.map(function (c) { return c.s; }),
          backgroundColor: cats.map(function (c) { return CAT_COLORS[c.i]; }),
          borderRadius: 5, maxBarThickness: 34, hoverBackgroundColor: '#0b1b3a'
        }]
      },
      options: {
        layout: { padding: { top: 14 } },
        scales: {
          x: { grid: { display: false }, ticks: Object.assign({}, tickX, { font: { size: 9 } }) },
          y: { beginAtZero: true, grid: gridY, ticks: Object.assign({}, tickY, { callback: function (v) { return shortAxis(v); } }) }
        },
        plugins: {
          barValues: { on: true, format: function (v) { return (v / 1e5).toFixed(1) + 'L'; } },
          tooltip: {
            callbacks: {
              label: function (c) {
                var s = cats[c.dataIndex];
                return [inr(s.s) + ' sales · ' + pct(total ? s.s / total * 100 : 0) + ' of shown sales',
                  'margin ' + pct(s.margin) + ' · ' + nf0.format(s.n) + ' orders'];
              }
            }
          }
        },
        onClick: function (evt, els) { if (els.length) setFilter('category', cats[els[0].index].i); }
      }
    });
  }

  document.getElementById('drillBack').addEventListener('click', function () {
    setFilter('category', state.category);
  });

  function renderTopSubs(rows) {
    var stats = subStats(rows).sort(function (x, y) { return y.s - x.s; }).slice(0, 10);
    paint('topSubs', {
      type: 'bar',
      data: {
        labels: stats.map(function (s) { return s.name; }),
        datasets: [{
          data: stats.map(function (s) { return s.s; }),
          backgroundColor: '#7a3fe8', borderRadius: 4, maxBarThickness: 15, hoverBackgroundColor: '#0b1b3a'
        }]
      },
      options: {
        indexAxis: 'y',
        layout: { padding: { right: 58 } },
        scales: {
          x: { beginAtZero: true, grid: gridX, ticks: Object.assign({}, tickX, { callback: function (v) { return shortAxis(v); } }) },
          y: { grid: { display: false }, ticks: Object.assign({}, tickY, { font: { size: 10 } }) }
        },
        plugins: {
          barValues: { on: true, horizontal: true, format: function (v) { return short(v); } },
          tooltip: {
            callbacks: {
              label: function (c) {
                var s = stats[c.dataIndex];
                return [inr(s.s) + ' · ' + pct(s.margin) + ' margin', nf0.format(s.n) + ' orders'];
              }
            }
          }
        },
        onClick: function (evt, els) {
          if (!els.length) return;
          setFilter('sub', stats[els[0].index].i);
        }
      }
    });
  }

  function subDiagnostics(rows, a) {
    var stats = subStats(rows).sort(function (x, y) { return y.s - x.s; });
    var med = median(stats.map(function (s) { return s.s; }));
    var flagged = stats.filter(function (s) { return s.s > med && s.margin < a.margin; })
      .sort(function (x, y) { return y.s - x.s; });
    return { stats: stats, med: med, flagged: flagged };
  }

  function renderSubScatter(rows, a) {
    var d = subDiagnostics(rows, a);
    var margins = d.stats.map(function (s) { return s.margin; });
    var loM = Math.min.apply(null, margins), hiM = Math.max.apply(null, margins);
    var pad = Math.max(0.3, (hiM - loM) * 0.15);

    paint('subScatter', {
      type: 'scatter',
      data: {
        datasets: [{
          label: 'Sub-category',
          data: d.stats.map(function (s) { return { x: s.s, y: s.margin, name: s.name, n: s.n }; }),
          backgroundColor: d.stats.map(function (s) { return (s.s > d.med && s.margin < a.margin) ? '#be185d' : '#2447d6'; }),
          pointRadius: d.stats.map(function (s) { return (s.s > d.med && s.margin < a.margin) ? 7 : 5.5; }),
          pointHoverRadius: 9, borderColor: '#fff', borderWidth: 1
        }]
      },
      options: {
        layout: { padding: { top: 8, right: 8 } },
        scales: {
          x: { beginAtZero: true, grid: gridX, title: { display: true, text: 'Sales (₹)', color: AXIS, font: { size: 9.5 } }, ticks: Object.assign({}, tickX, { callback: function (v) { return shortAxis(v); } }) },
          y: { suggestedMin: loM - pad, suggestedMax: hiM + pad, grid: gridY, title: { display: true, text: 'Profit margin %', color: AXIS, font: { size: 9.5 } }, ticks: Object.assign({}, tickY, { callback: function (v) { return v.toFixed(1) + '%'; } }) }
        },
        plugins: {
          quadrant: { xLine: d.med, yLine: a.margin, shadeLabel: 'High sales, low margin', xLabel: 'median sales', yLabel: 'avg margin' },
          tooltip: {
            callbacks: {
              label: function (c) {
                var p = c.raw;
                return [p.name + ': ' + inr(p.x) + ' sales', pct(p.y) + ' margin · ' + nf0.format(p.n) + ' orders'];
              }
            }
          }
        },
        onClick: function (evt, els) {
          if (!els.length) return;
          setFilter('sub', d.stats[els[0].index].i);
        }
      }
    });

    var body = document.querySelector('#qTable tbody');
    if (!d.flagged.length) {
      body.innerHTML = '<tr><td colspan="3" style="color:#7c8cab">No sub-category is above median sales with a below-average margin in this selection.</td></tr>';
    } else {
      body.innerHTML = d.flagged.map(function (s) {
        return '<tr data-click data-sub="' + s.i + '"><td>' + s.name + '</td><td class="num">' + short(s.s) + '</td><td class="num"><span class="tag">' + pct(s.margin) + '</span></td></tr>';
      }).join('');
      Array.prototype.forEach.call(body.querySelectorAll('tr[data-sub]'), function (tr) {
        tr.addEventListener('click', function () { setFilter('sub', Number(tr.getAttribute('data-sub'))); });
      });
    }
    document.getElementById('qNote').innerHTML = 'Median sub-category sales are <b>' + short(d.med) + '</b>; the average margin is <b>' + pct(a.margin) + '</b>. ' +
      d.flagged.length + ' of ' + d.stats.length + ' sub-categories fall in the shaded corner.';
    return d;
  }

  function renderTab2(rows, a) {
    renderCatDrill(rows);
    renderTopSubs(rows);
    var d = renderSubScatter(rows, a);
    document.getElementById('ins2').innerHTML = insight2(rows, a, d);
  }

  function insight2(rows, a, d) {
    if (!a.n) return 'No data for this selection.';
    var cats = catStats(rows).filter(function (c) { return c.s > 0; }).sort(function (x, y) { return y.s - x.s; });
    var subs = subStats(rows).sort(function (x, y) { return y.s - x.s; });
    var out = [];
    if (cats.length) {
      out.push('<b>' + cats[0].name + '</b> is the top category with <b>' + short(cats[0].s) + '</b> of sales (' + pct(cats[0].s / a.sales * 100) + ').');
    }
    if (subs.length) {
      out.push('<b>' + subs[0].name + '</b> is the strongest sub-category at <b>' + short(subs[0].s) + '</b>, with a ' + pct(subs[0].margin) + ' margin.');
    }
    if (d && d.flagged.length) {
      var names = d.flagged.slice(0, 3).map(function (s) { return '<b>' + s.name + '</b> (' + pct(s.margin) + ')'; }).join(', ');
      var share = d.flagged.reduce(function (t, s) { return t + s.s; }, 0) / a.sales * 100;
      out.push('The products to check first are ' + names + '. ' + d.flagged.length + ' sub-categories sell above the median but earn below the ' +
        pct(a.margin) + ' average margin, together <b>' + pct(share) + '</b> of sales. Price or cost is the thing to review, not volume.');
    } else {
      out.push('No sub-category sells above the median with a below-average margin in this selection.');
    }
    return out.join(' ');
  }

  /* =======================================================================
     TAB 3 — profit and discount
     ======================================================================= */
  function renderProfitBars(rows, a) {
    var cats = catStats(rows).filter(function (c) { return c.n > 0; }).sort(function (x, y) { return y.p - x.p; });
    paint('profitCat', {
      type: 'bar',
      data: {
        labels: cats.map(function (c) { return c.name; }),
        datasets: [{
          data: cats.map(function (c) { return c.p; }),
          backgroundColor: cats.map(function (c) { return CAT_COLORS[c.i]; }),
          borderRadius: 5, maxBarThickness: 28, hoverBackgroundColor: '#0b1b3a'
        }]
      },
      options: {
        layout: { padding: { top: 14 } },
        scales: {
          x: { grid: { display: false }, ticks: Object.assign({}, tickX, { font: { size: 9 } }) },
          y: { beginAtZero: true, grid: gridY, ticks: Object.assign({}, tickY, { callback: function (v) { return shortAxis(v); } }) }
        },
        plugins: {
          barValues: { on: true, format: function (v) { return (v / 1e5).toFixed(1) + 'L'; } },
          tooltip: {
            callbacks: {
              label: function (c) {
                var s = cats[c.dataIndex];
                return [inr(s.p) + ' profit', 'margin ' + pct(s.margin) + ' · ' + pct(s.s / a.sales * 100) + ' of sales'];
              }
            }
          }
        },
        onClick: function (evt, els) { if (els.length) setFilter('category', cats[els[0].index].i); }
      }
    });

    var regs = REG.map(function (name, i) {
      var g = { s: 0, p: 0, n: 0 };
      rows.forEach(function (r) { if (r.rg === i) { g.s += r.sales; g.p += r.profit; g.n++; } });
      return { i: i, name: name, s: g.s, p: g.p, n: g.n, margin: g.s ? g.p / g.s * 100 : 0 };
    }).filter(function (x) { return x.n > 0; }).sort(function (x, y) { return y.p - x.p; });

    paint('profitRegion', {
      type: 'bar',
      data: {
        labels: regs.map(function (r) { return r.name; }),
        datasets: [{
          data: regs.map(function (r) { return r.p; }),
          backgroundColor: regs.map(function (r) { return REG_COLORS[r.i]; }),
          borderRadius: 5, maxBarThickness: 28
        }]
      },
      options: {
        indexAxis: 'y',
        layout: { padding: { right: 52 } },
        scales: {
          x: { beginAtZero: true, grid: gridX, ticks: Object.assign({}, tickX, { callback: function (v) { return shortAxis(v); } }) },
          y: { grid: { display: false }, ticks: Object.assign({}, tickY, { font: { size: 10.5, weight: '600' } }) }
        },
        plugins: {
          barValues: { on: true, horizontal: true, format: function (v) { return short(v); } },
          tooltip: {
            callbacks: {
              label: function (c) {
                var s = regs[c.dataIndex];
                return [inr(s.p) + ' profit · margin ' + pct(s.margin), nf0.format(s.n) + ' orders'];
              }
            }
          }
        },
        onClick: function (evt, els) { if (els.length) setFilter('region', regs[els[0].index].i); }
      }
    });
  }

  function renderDiscScatter(rows) {
    var sample = rows;
    if (rows.length > 700) {
      var stride = Math.ceil(rows.length / 700);
      sample = rows.filter(function (_, i) { return i % stride === 0; });
    }
    var pts = sample.map(function (r) { return { x: r.disc, y: r.profit }; });
    var fit = linfit(rows, function (r) { return r.disc; }, function (r) { return r.profit; });
    var rho = corr(rows, function (r) { return r.disc; }, function (r) { return r.profit; });

    var xs = pts.map(function (p) { return p.x; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var trendDs = fit ? {
      type: 'line',
      label: 'Trend',
      data: [{ x: minX, y: fit.a + fit.b * minX }, { x: maxX, y: fit.a + fit.b * maxX }],
      borderColor: '#7a3fe8', borderWidth: 2, borderDash: [5, 4],
      pointRadius: 0, pointHitRadius: 0, fill: false, tension: 0
    } : null;

    var datasets = [{
      label: 'Order',
      data: pts,
      backgroundColor: 'rgba(36,71,214,.30)',
      pointRadius: 1.7, pointHoverRadius: 5, borderWidth: 0
    }];
    if (trendDs) datasets.push(trendDs);

    paint('discScatter', {
      type: 'scatter',
      data: { datasets: datasets },
      options: {
        layout: { padding: { top: 6 } },
        scales: {
          x: {
            min: 10, max: 35, grid: gridX,
            title: { display: true, text: 'Discount %', color: AXIS, font: { size: 9.5 } },
            ticks: Object.assign({}, tickX, { callback: function (v) { return v + '%'; }, stepSize: 5, autoSkip: false, maxRotation: 0 })
          },
          y: {
            beginAtZero: true, grid: gridY,
            title: { display: true, text: 'Profit (₹)', color: AXIS, font: { size: 9.5 } },
            ticks: Object.assign({}, tickY, { callback: function (v) { return shortAxis(v); } })
          }
        },
        plugins: {
          tooltip: {
            filter: function (item) { return item.datasetIndex === 0; },
            callbacks: {
              label: function (c) {
                return [inr(c.parsed.y) + ' profit', 'at ' + c.parsed.x.toFixed(0) + '% discount'];
              }
            }
          }
        }
      }
    });

    var word = Math.abs(rho) < 0.1 ? 'virtually no relationship' : Math.abs(rho) < 0.3 ? 'a very weak relationship' : Math.abs(rho) < 0.6 ? 'a moderate relationship' : 'a strong relationship';
    document.getElementById('discSub').innerHTML = 'A sample of ' + nf0.format(pts.length) + ' of ' + nf0.format(rows.length) +
      ' orders: discount on the bottom axis, profit on the side. Correlation is <b>' + rho.toFixed(2) + '</b> — ' + word + '.';
    return { rho: rho, fit: fit };
  }

  function bandStats(rows, a) {
    var out = [];
    for (var i = 0; i < 5; i++) out.push({ i: i, name: BANDS[i], s: 0, p: 0, n: 0 });
    rows.forEach(function (r) { var g = out[r.band]; if (g) { g.s += r.sales; g.p += r.profit; g.n++; } });
    out.forEach(function (g) { g.margin = g.s ? g.p / g.s * 100 : 0; });
    return out.filter(function (g) { return g.n > 0; });
  }

  function renderBandChart(rows, a) {
    var bands = bandStats(rows, a);
    paint('bandChart', {
      type: 'bar',
      data: {
        labels: bands.map(function (b) { return b.name; }),
        datasets: [
          { label: 'Sales (₹L)', data: bands.map(function (b) { return b.s / 1e5; }), backgroundColor: '#2447d6', borderRadius: 4, maxBarThickness: 22, yAxisID: 'y' },
          { label: 'Profit (₹L)', data: bands.map(function (b) { return b.p / 1e5; }), backgroundColor: '#a78bfa', borderRadius: 4, maxBarThickness: 22, yAxisID: 'y' },
          { type: 'line', label: 'Margin %', data: bands.map(function (b) { return b.margin; }), borderColor: '#be185d', backgroundColor: '#be185d', borderWidth: 2, pointRadius: 3.5, pointHoverRadius: 6, tension: .25, yAxisID: 'y1' }
        ]
      },
      options: {
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 10 } },
        scales: {
          x: { grid: { display: false }, ticks: Object.assign({}, tickX, { font: { size: 9.5 } }) },
          y: { beginAtZero: true, grid: gridY, title: { display: true, text: '₹ lakh', color: AXIS, font: { size: 9.5 } }, ticks: tickY },
          y1: {
            position: 'right', beginAtZero: true, suggestedMax: Math.max.apply(null, bands.map(function (b) { return b.margin; })) * 1.6,
            grid: { display: false }, title: { display: true, text: 'margin %', color: '#be185d', font: { size: 9.5 } },
            ticks: Object.assign({}, tickY, { color: '#be185d', callback: function (v) { return v + '%'; } })
          }
        },
        plugins: {
          legend: {
            display: true, position: 'top', align: 'end',
            labels: { boxWidth: 9, boxHeight: 9, font: { size: 9.5 } }
          },
          tooltip: {
            callbacks: {
              label: function (c) {
                var b = bands[c.dataIndex];
                if (c.datasetIndex === 2) return 'Margin: ' + pct(b.margin);
                return c.dataset.label + ': ₹' + c.parsed.y.toFixed(1) + ' L' + (c.datasetIndex === 0 ? ' · ' + nf0.format(b.n) + ' orders' : '');
              }
            }
          }
        },
        onClick: function (evt, els) { if (els.length) setFilter('band', bands[els[0].index].i); }
      }
    });
    return bands;
  }

  function renderTab3(rows, a) {
    renderProfitBars(rows, a);
    var d = renderDiscScatter(rows);
    var bands = renderBandChart(rows, a);
    document.getElementById('ins3').innerHTML = insight3(rows, a, d, bands);
  }

  function insight3(rows, a, d, bands) {
    if (!a.n) return 'No data for this selection.';
    var out = [];
    var rho = d.rho;
    out.push('Discount and profit show <b>' + (Math.abs(rho) < 0.1 ? 'virtually no relationship' : 'only a weak relationship') +
      '</b> across <b>' + nf0.format(rows.length) + '</b> orders: correlation <b>' + rho.toFixed(2) + '</b>.');

    if (bands.length > 1) {
      var ms = bands.map(function (b) { return b.margin; });
      var lo = Math.min.apply(null, ms), hi = Math.max.apply(null, ms);
      out.push('Profit margin stays between <b>' + pct(lo) + '</b> and <b>' + pct(hi) + '</b> at every discount level — a spread of only ' +
        (hi - lo).toFixed(1) + ' points, with no direction. The deepest band (30–35%) still earns about the same margin as the lightest.');
    }
    out.push('Profit follows sales, not discount size: sales and profit correlate at <b>' + corr(rows, function (r) { return r.sales; }, function (r) { return r.profit; }).toFixed(2) + '</b>.');
    out.push('Read this as the data shows it: in this file, a bigger discount is not linked to a lower margin. The file has no cost price, and discount may already sit inside Sales, so do not treat this as proof that discounts are free.');
    return out.join(' ');
  }

  /* =======================================================================
     TAB 4 — geography
     ======================================================================= */
  function cityStats(rows) {
    return CITY.map(function (name, i) {
      var g = { s: 0, p: 0, n: 0 };
      rows.forEach(function (r) { if (r.ci === i) { g.s += r.sales; g.p += r.profit; g.n++; } });
      return { i: i, name: name, s: g.s, p: g.p, n: g.n, margin: g.s ? g.p / g.s * 100 : 0 };
    }).filter(function (c) { return c.n > 0; });
  }

  function metricValue(c, metric) {
    if (metric === 'profit') return c.p;
    if (metric === 'margin') return c.margin;
    if (metric === 'orders') return c.n;
    return c.s;
  }

  function renderCityChart(rows, a) {
    var m = state.cityMetric;
    var all = cityStats(rows);
    var medS = median(all.map(function (c) { return c.s; }));
    var stats = all.sort(function (x, y) { return metricValue(y, m) - metricValue(x, m); });
    var fmt = m === 'sales' || m === 'profit' ? function (v) { return short(v); }
      : m === 'margin' ? function (v) { return v.toFixed(1) + '%'; }
        : function (v) { return nf0.format(v); };

    paint('cityChart', {
      type: 'bar',
      data: {
        labels: stats.map(function (c) { return c.name; }),
        datasets: [{
          data: stats.map(function (c) { return metricValue(c, m); }),
          backgroundColor: stats.map(function (c) { return (c.s > medS && c.margin < a.margin) ? '#be185d' : '#2447d6'; }),
          borderRadius: 3, maxBarThickness: 11, hoverBackgroundColor: '#0b1b3a'
        }]
      },
      options: {
        indexAxis: 'y',
        layout: { padding: { right: 54 } },
        scales: {
          x: {
            beginAtZero: true, grid: gridX,
            ticks: Object.assign({}, tickX, {
              callback: function (v) {
                if (m === 'margin') return v + '%';
                if (m === 'orders') return v;
                return shortAxis(v);
              }
            })
          },
          y: { grid: { display: false }, ticks: Object.assign({}, tickY, { font: { size: 9.5 } }) }
        },
        plugins: {
          barValues: { on: true, horizontal: true, format: fmt },
          tooltip: {
            callbacks: {
              label: function (c) {
                var s = stats[c.dataIndex];
                return [inr(s.s) + ' sales · ' + inr(s.p) + ' profit', pct(s.margin) + ' margin · ' + nf0.format(s.n) + ' orders'];
              }
            }
          }
        },
        onClick: function (evt, els) { if (els.length) setFilter('city', stats[els[0].index].i); }
      }
    });

    var titles = { sales: 'All 24 cities ranked by sales. Switch the measure to compare.', profit: 'All 24 cities ranked by profit.', margin: 'All 24 cities ranked by profit margin %. Sales volume is not shown here.', orders: 'All 24 cities ranked by number of orders.' };
    document.getElementById('citySub').textContent = titles[m];
    var flaggedN = stats.filter(function (c) { return c.s > medS && c.margin < a.margin; }).length;
    document.getElementById('cityNote').innerHTML = flaggedN
      ? flaggedN + ' bars are <span class="tag">pink</span>: above-median sales with below-average margin. The rest are royal blue.'
      : 'All cities are royal blue: none is above-median on sales with a below-average margin.';
    return stats;
  }

  function renderCityScatter(rows, a) {
    var stats = cityStats(rows);
    var med = median(stats.map(function (c) { return c.s; }));
    var margins = stats.map(function (c) { return c.margin; });
    var loM = Math.min.apply(null, margins), hiM = Math.max.apply(null, margins);
    var pad = Math.max(0.3, (hiM - loM) * 0.2);

    paint('cityScatter', {
      type: 'scatter',
      data: {
        datasets: [{
          label: 'City',
          data: stats.map(function (c) { return { x: c.s, y: c.margin, name: c.name, n: c.n }; }),
          backgroundColor: stats.map(function (c) { return (c.s > med && c.margin < a.margin) ? '#be185d' : '#2447d6'; }),
          pointRadius: stats.map(function (c) { return (c.s > med && c.margin < a.margin) ? 7 : 5.5; }),
          pointHoverRadius: 9, borderColor: '#fff', borderWidth: 1
        }]
      },
      options: {
        layout: { padding: { top: 8, right: 8 } },
        scales: {
          x: {
            beginAtZero: true, grid: gridX,
            title: { display: true, text: 'Sales (₹)', color: AXIS, font: { size: 9.5 } },
            ticks: Object.assign({}, tickX, { callback: function (v) { return shortAxis(v); } })
          },
          y: {
            suggestedMin: loM - pad, suggestedMax: hiM + pad, grid: gridY,
            title: { display: true, text: 'Profit margin %', color: AXIS, font: { size: 9.5 } },
            ticks: Object.assign({}, tickY, { callback: function (v) { return v.toFixed(1) + '%'; } })
          }
        },
        plugins: {
          quadrant: { xLine: med, yLine: a.margin, shadeLabel: 'High sales, low margin', xLabel: 'median sales', yLabel: 'avg margin' },
          tooltip: {
            callbacks: {
              label: function (c) {
                var p = c.raw;
                return [p.name + ': ' + inr(p.x) + ' sales', pct(p.y) + ' margin · ' + nf0.format(p.n) + ' orders'];
              }
            }
          }
        },
        onClick: function (evt, els) {
          if (!els.length) return;
          var p = stats[els[0].index];
          setFilter('city', p.i);
        }
      }
    });

    var flagged = stats.filter(function (c) { return c.s > med && c.margin < a.margin; }).sort(function (x, y) { return y.s - x.s; });
    var body = document.querySelector('#cityTable tbody');
    if (!flagged.length) {
      body.innerHTML = '<tr><td colspan="3" style="color:#7c8cab">No city is above median sales with a below-average margin in this selection.</td></tr>';
    } else {
      body.innerHTML = flagged.map(function (c) {
        return '<tr data-click data-city="' + c.i + '"><td>' + c.name + '</td><td class="num">' + short(c.s) + '</td><td class="num"><span class="tag">' + pct(c.margin) + '</span></td></tr>';
      }).join('');
      Array.prototype.forEach.call(body.querySelectorAll('tr[data-city]'), function (tr) {
        tr.addEventListener('click', function () { setFilter('city', Number(tr.getAttribute('data-city'))); });
      });
    }
    document.getElementById('cityTableNote').innerHTML = 'Median city sales are <b>' + short(med) + '</b>; the average margin is <b>' + pct(a.margin) + '</b>.';
    return { stats: stats, med: med, flagged: flagged };
  }

  function renderHeatmap(rows) {
    var host = document.getElementById('heatmap');
    var cats = CAT.map(function (name, i) {
      var s = 0, n = 0;
      rows.forEach(function (r) { if (r.c === i) { s += r.sales; n++; } });
      return { i: i, name: name, s: s, n: n };
    }).filter(function (c) { return c.n > 0; }).sort(function (x, y) { return y.s - x.s; });

    var regions = REG.map(function (name, i) {
      var s = 0, n = 0;
      rows.forEach(function (r) { if (r.rg === i) { s += r.sales; n++; } });
      return { i: i, name: name, s: s, n: n };
    }).filter(function (r) { return r.n > 0; });

    var cells = [];
    var max = 0;
    regions.forEach(function (rg) {
      cats.forEach(function (c) {
        var s = 0;
        rows.forEach(function (r) { if (r.rg === rg.i && r.c === c.i) s += r.sales; });
        cells.push({ rg: rg.i, c: c.i, s: s });
        if (s > max) max = s;
      });
    });

    var html = '<div class="hcorner">₹ lakh</div>' + cats.map(function (c) {
      return '<div class="hcol">' + c.name.replace('Eggs, Meat & Fish', 'Eggs, Meat<br>&amp; Fish').replace(' & ', '<br>&amp; ') + '</div>';
    }).join('');

    regions.forEach(function (rg) {
      var on = state.region === rg.i;
      html += '<div class="hrow' + (on ? ' on' : '') + '" data-rg="' + rg.i + '">' + rg.name + (rg.n === 1 ? '*' : '') + '</div>';
      cats.forEach(function (c) {
        var cell = cells.filter(function (x) { return x.rg === rg.i && x.c === c.i; })[0] || { s: 0 };
        var t = max ? cell.s / max : 0;
        var alpha = 0.06 + t * 0.9;
        var text = t > 0.52 ? '#ffffff' : '#12224a';
        var label = cell.s > 0 ? (cell.s / 1e5).toFixed(1) : '–';
        html += '<div class="hc" data-rg="' + rg.i + '" style="background:rgba(36,71,214,' + alpha.toFixed(2) + ');color:' + text + '" title="' +
          rg.name + ' · ' + c.name + ': ' + inr(cell.s) + '">' + label + '</div>';
      });
    });

    host.style.gridTemplateColumns = '76px repeat(' + cats.length + ',minmax(0,1fr))';
    host.innerHTML = html;
    host.querySelectorAll('.hc,.hrow').forEach(function (el) {
      el.addEventListener('click', function () { setFilter('region', Number(el.getAttribute('data-rg'))); });
    });
    document.getElementById('heatNote').innerHTML = 'North* has only 1 order and is not comparable. Cells show sales in lakh; the darkest cell is the largest.';
  }

  function renderTab4(rows, a) {
    renderCityChart(rows, a);
    var d = renderCityScatter(rows, a);
    renderHeatmap(rows);
    document.getElementById('ins4').innerHTML = insight4(rows, a, d);
  }

  function insight4(rows, a, d) {
    if (!a.n) return 'No data for this selection.';
    var stats = d.stats.slice().sort(function (x, y) { return y.s - x.s; });
    var top3 = stats.slice(0, 3);
    var out = [];
    out.push('The three biggest cities are ' + top3.map(function (c, i) {
      return '<b>' + c.name + '</b> (' + short(c.s) + ')';
    }).join(', ') + ' — together <b>' + pct(top3.reduce(function (t, c) { return t + c.s; }, 0) / a.sales * 100) + '</b> of sales.');

    var spreadLo = stats[stats.length - 1], spreadHi = stats[0];
    out.push('Sales are spread wide and thin: ' + stats.length + ' cities, each between <b>' + short(spreadLo.s) + '</b> and <b>' +
      short(spreadHi.s) + '</b>. No city is a clear weak spot on volume.');

    if (d.flagged.length) {
      var names = d.flagged.slice(0, 3).map(function (c) { return '<b>' + c.name + '</b> (' + pct(c.margin) + ')'; }).join(', ');
      out.push('The cities to review are ' + names + '. ' + d.flagged.length + ' of ' + stats.length +
        ' cities sell above the median but earn below the <b>' + pct(a.margin) + '</b> average margin.');
    } else {
      out.push('No city sells above the median with a below-average margin in this selection.');
    }
    return out.join(' ');
  }

  /* =======================================================================
     render
     ======================================================================= */
  function render() {
    var rows = ROWS.filter(match);
    var a = agg(rows);
    renderChips();
    setEmpty(a.n === 0);
    renderTab1(rows, a);
    renderTab2(rows, a);
    renderTab3(rows, a);
    renderTab4(rows, a);

    document.getElementById('periodLabel').textContent = 'Jan 2015 – Dec 2018';
  }

  /* trend switch */
  document.querySelectorAll('[data-trend]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.trend = b.getAttribute('data-trend');
      document.querySelectorAll('[data-trend]').forEach(function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      render();
    });
  });

  /* city metric switch */
  document.querySelectorAll('[data-metric]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.cityMetric = b.getAttribute('data-metric');
      document.querySelectorAll('[data-metric]').forEach(function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      render();
    });
  });

  /* ---------- print ---------- */
  function showAllPanels() {
    document.querySelectorAll('.tab-panel').forEach(function (p) { p.hidden = false; p.classList.add('active'); });
  }
  function restorePanels() {
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      var on = p.id === 'tab-' + state.tab;
      p.classList.toggle('active', on);
      p.hidden = !on;
    });
  }
  document.getElementById('printBtn').addEventListener('click', function () {
    var prev = state.tab;
    showAllPanels();
    render();
    requestAnimationFrame(function () {
      window.print();
      setTimeout(function () {
        state.tab = prev;
        restorePanels();
        render();
      }, 400);
    });
  });
  window.addEventListener('beforeprint', function () {
    showAllPanels();
    render();
  });
  window.addEventListener('afterprint', function () {
    restorePanels();
    render();
  });

  /* ---------- boot ---------- */
  buildFilterOptions();
  syncSelects();
  var hashMatch = /^#tab-([1-4])$/.exec(location.hash);
  showTab(hashMatch ? Number(hashMatch[1]) : 1);
  if (hashMatch) window.scrollTo(0, 0);
  window.__dash = { state: state, rows: ROWS, agg: agg, render: render, charts: charts };
})();
