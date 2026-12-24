/* Monitor de la Situación v3.1 — estático, sin backend. */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const body = document.body;
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- formato ---------------- */
function usd(v, d) {
  if (v == null || !isFinite(v)) return '–';
  if (d == null) d = v >= 1000 ? 0 : v >= 1 ? 2 : v >= 0.01 ? 4 : 8;
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function pct(v, d = 1) { if (v == null || !isFinite(v)) return '–'; return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%'; }
function num(v, d = 2) { if (v == null || !isFinite(v)) return '–'; return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function cls(v) { return v > 0 ? 'up' : v < 0 ? 'dn' : ''; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------------- estado ---------------- */
const DEFAULT_COINS = ['bitcoin', 'solana', 'moby-ai'];
const S = {
  snap: null,
  coins: LS.get('ms31b.coins', DEFAULT_COINS.slice()),
  markets: {},          // id -> datos de mercado
  hist: {},             // id -> [[ms, precio]] últimos 365 d
  fng: null,
  hashEH: null,
  btcDaily: [],         // cierres diarios recientes (Coinbase)
  live: { markets: false, fng: false, hist: false, hash: false },
  larp: LS.get('ms31.larp', false),
  hoverPose: null,
  view: 'landing',
  focus: null
};
if (!Array.isArray(S.coins) || !S.coins.length) S.coins = DEFAULT_COINS.slice();

/* ---------------- temas ---------------- */
function setTheme(t) {
  body.dataset.theme = t; LS.set('ms31.theme', t);
  const b = $('#btn-tema');
  b.querySelector('.ico').textContent = t === 'baby' ? '🖥️' : '👶';
  b.querySelector('.lbl').textContent = t === 'baby' ? 'Bloomberg Normal' : 'Baby Bloomberg';
  updateLogo();
  drawRainbow(); if (window.MS32_PRESTAMO) window.MS32_PRESTAMO.draw();
}
/* ---- Logo Amazon-dupe (PNG): ES/EN x oscuro/Baby Bloomberg ---- */
function updateLogo() {
  const img = document.getElementById('logo-marca'); if (!img) return;
  const en = !!(window.MS31_I18N && window.MS31_I18N.lang === 'en');
  const light = body.dataset.theme === 'baby';
  const src = 'assets/logo-' + (en ? 'en' : 'es') + '-' + (light ? 'light' : 'dark') + '.png';
  if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  img.alt = en ? 'monitoring the situation' : 'monitor de la situación';
}
window.MS32_LOGO = updateLogo;
function toggleTheme() { setTheme(body.dataset.theme === 'baby' ? 'bloomberg' : 'baby'); }

/* ---------------- datos ---------------- */
async function getJSON(url, ms = 9000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function loadSnapshot() {
  if (location.protocol === 'file:' && window.MS31_SNAPSHOT) S.snap = window.MS31_SNAPSHOT;
  else { try { S.snap = await getJSON('data/snapshot.json'); } catch (e) { S.snap = window.MS31_SNAPSHOT || FALLBACK; } }
}
const FALLBACK = { modelo: { genesis: 1230940800, a: -16.005337507952454, b: 5.542742512413991, residuos: [-0.36215135944825133, -0.2915822437418277, -0.1990223377571923, -0.04810607556780955, 0.11825424993803699, 0.2669706541366038, 0.45401907111346046, 0.6065873328469052] }, btc_hist: [], mvrv: { valor: 0.95, realizado: 49794, fecha: '2026-12-17' }, hashrate_ehs: 890, fng: 10, monedas: { bitcoin: { sym: 'BTC', nombre: 'Bitcoin', precio: 46870, chg24: -1.8 }, ethereum: { sym: 'ETH', nombre: 'Ethereum', precio: 1515, chg24: -1.7 }, 'moby-ai': { sym: 'MOBY', nombre: 'Moby', precio: 0.00083, chg24: -3.5 } } };

async function loadMarkets() {
  const ids = S.coins.join(',');
  try {
    const d = await getJSON('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=' + encodeURIComponent(ids) + '&price_change_percentage=7d,30d,200d,1y');
    if (!Array.isArray(d) || !d.length) throw new Error('vacío');
    d.forEach(c => {
      S.markets[c.id] = { id: c.id, sym: (c.symbol || '').toUpperCase(), nombre: c.name, precio: c.current_price, chg24: c.price_change_percentage_24h,
        ath: c.ath, athChg: c.ath_change_percentage, d7: c.price_change_percentage_7d_in_currency, d30: c.price_change_percentage_30d_in_currency,
        d200: c.price_change_percentage_200d_in_currency, img: c.image, live: true };
    });
    S.live.markets = true;
    const c = LS.get('ms31.cache.markets', {}); Object.assign(c, S.markets); LS.set('ms31.cache.markets', c);
  } catch (e) {
    S.live.markets = false;
    const c = LS.get('ms31.cache.markets', {});
    S.coins.forEach(id => { if (c[id] && !(S.markets[id] && S.markets[id].live)) S.markets[id] = Object.assign({}, c[id], { live: false, cached: true }); });
    S.coins.forEach(id => {
      if (S.markets[id] && S.markets[id].live) return;
      const f = S.snap && S.snap.monedas[id];
      if (f) S.markets[id] = Object.assign({ id, live: false }, f);
    });
  }
}
async function loadFng() {
  try {
    const d = await getJSON('https://api.alternative.me/fng/?limit=1');
    S.fng = +d.data[0].value; S.fngTxt = d.data[0].value_classification; S.live.fng = true;
    LS.set('ms31.cache.fng', S.fng);
  } catch (e) { const c = LS.get('ms31.cache.fng', null); S.fng = c != null ? c : (S.snap ? S.snap.fng : 50); S.live.fng = false; }
}
const CB_PRODUCT = { bitcoin: 'BTC-USD', ethereum: 'ETH-USD', solana: 'SOL-USD' };
async function loadHistExchange(id) {
  const prod = CB_PRODUCT[id]; if (!prod) return false;
  try {
    const d = await getJSON('https://api.exchange.coinbase.com/products/' + prod + '/candles?granularity=86400');
    if (Array.isArray(d) && d.length > 30) { S.hist[id] = d.map(r => [r[0] * 1000, r[4]]).sort((a, b) => a[0] - b[0]); return true; }
  } catch (e) {}
  return false;
}
async function loadHist(id) {
  if (await loadHistExchange(id)) { S.live.hist = true; return; }
  try {
    const d = await getJSON('https://api.coingecko.com/api/v3/coins/' + encodeURIComponent(id) + '/market_chart?vs_currency=usd&days=365&interval=daily', 9000);
    if (d && Array.isArray(d.prices) && d.prices.length > 30) { S.hist[id] = d.prices; S.live.hist = true; const c = LS.get('ms31.cache.hist', {}); c[id] = d.prices.filter((_, i) => i % 2 == 0).concat([d.prices[d.prices.length-1]]); LS.set('ms31.cache.hist', c); return; }
    throw new Error('vacío');
  } catch (e) { const c = LS.get('ms31.cache.hist', {}); if (c[id]) S.hist[id] = c[id]; else if (S.snap && S.snap.hist && S.snap.hist[id]) S.hist[id] = S.snap.hist[id]; }
}
async function loadCoinbase() {
  try {
    const d = await getJSON('https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400');
    if (Array.isArray(d) && d.length) {
      S.btcDaily = d.map(r => ({ t: r[0] * 1000, close: r[4] })).sort((a, b) => a.t - b.t);
      S.live.cb = true;
    }
  } catch (e) { S.live.cb = false; }
}
async function loadHash() {
  try {
    const d = await getJSON('https://mempool.space/api/v1/mining/hashrate/3m');
    const hs = d.hashrates || [];
    const last30 = hs.slice(-30).map(h => h.avgHashrate);
    S.hashEH = (last30.length ? last30.reduce((a, b) => a + b, 0) / last30.length : d.currentHashrate) / 1e18;
    const last60 = hs.slice(-60).map(h => h.avgHashrate);
    S.hash60EH = last60.length ? last60.reduce((a, b) => a + b, 0) / last60.length / 1e18 : S.hashEH;
    S.live.hash = true;
  } catch (e) { S.hashEH = S.snap ? S.snap.hashrate_ehs : 890; S.hash60EH = S.hashEH; S.live.hash = false; }
}

/* ---------------- Rainbow ---------------- */
const BANDAS = [
  ['Remate total (Fire Sale)', '#3b4cca'], ['¡COMPRA!', '#3d8bfd'], ['Acumula', '#26a69a'], ['Todavía barato', '#4cc35a'],
  ['HODL', '#e2cf4a'], ['¿Burbuja?', '#f0ad3a'], ['FOMO', '#ee8236'], ['Vende. En serio.', '#e5534b'], ['Burbuja máxima', '#a8232f']
];
const DIA = 86400000, GENESIS = Date.UTC(2009, 0, 3);
function diasDesdeGenesis(t) { return (t - GENESIS) / DIA; }
function trendLog(t) { const m = S.snap.modelo; return m.a + m.b * Math.log10(diasDesdeGenesis(t)); }
function bordes(t) { // 8 bordes internos + bordes externos visuales
  const m = S.snap.modelo, base = trendLog(t);
  const q = m.residuos;
  const low = q[0] - (q[1] - q[0]) * 1.2, high = q[7] + (q[7] - q[6]) * 0.8;
  return [low].concat(q, [high]).map(r => Math.pow(10, base + r));
}
function bandaDe(precio, t) {
  const m = S.snap.modelo, r = Math.log10(precio) - trendLog(t);
  return m.residuos.filter(q => r >= q).length;
}
function btcSerie() {
  const out = [];
  if (!S.snap) return out;
  (S.snap.btc_hist || []).forEach(([d, c]) => out.push({ t: Date.parse(d + 'T00:00:00Z'), close: c }));
  const lastSnap = out.length ? out[out.length - 1].t : 0;
  S.btcDaily.forEach(p => { if (p.t > lastSnap) out.push(p); });
  return out;
}
function btcPrecio() {
  const m = S.markets.bitcoin;
  if (m && m.precio) return m.precio;
  const s = btcSerie(); return s.length ? s[s.length - 1].close : null;
}
function costoElectrico() {
  if (!S.hashEH) return null;
  const jth = 22, kwh = 0.05, btcDia = 144 * 3.125;
  const ths = S.hashEH * 1e6;
  const kwhDia = ths * jth * 86400 / 3.6e6;
  return kwhDia * kwh / btcDia;
}
function rainbowEstado() {
  const p = btcPrecio(); if (p == null) return null;
  const now = Date.now();
  const real = bandaDe(p, now);
  const banda = real;
  return { precio: p, real, banda, nombre: BANDAS[banda][0], color: BANDAS[banda][1], bordes: bordes(now), fire: banda === 0 };
}


/* ---------------- v3.2.2: zoom & pan estilo TradingView (rueda, arrastrar, doble clic) ---------------- */
const ZOOM = { rainbow: { a: 0, b: 1 }, s2f: { a: 0, b: 1 }, coin: { a: 0, b: 1 }, scatter: { a: 0, b: 1 }, timeline: { a: 0, b: 1 } };
const ZOOM_MIN = 0.012;
function zoomActive(k) { const z = ZOOM[k]; return !!z && (z.a > 1e-6 || z.b < 1 - 1e-6); }
function zoomClamp(z) {
  let span = Math.max(ZOOM_MIN, Math.min(1, z.b - z.a));
  let a = z.a; if (a < 0) a = 0; if (a + span > 1) a = 1 - span;
  return { a, b: a + span };
}
function zoomApply(k, v0, v1) { const z = ZOOM[k] || { a: 0, b: 1 }; const d = v1 - v0; return [v0 + z.a * d, v0 + z.b * d]; }
function zoomHintText() { return (window.MS31_I18N && MS31_I18N.lang === 'en') ? 'Wheel: zoom · Drag: pan · Double-click: reset' : 'Rueda: zoom · Arrastra: mover · Doble clic: reset'; }
function zoomResetText() { return (window.MS31_I18N && MS31_I18N.lang === 'en') ? '⟲ Reset zoom' : '⟲ Reset zoom'; }
function refreshZoomUI() {
  $$('.zoom-hint').forEach(el => { el.textContent = zoomHintText(); });
  $$('.zoom-reset').forEach(el => { el.textContent = zoomResetText(); const ks = el.dataset.zoom.split(','); el.hidden = !ks.some(zoomActive); });
}
function clipPlot(g, x, y, w, h, fn) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(); g.restore(); }
function timeTicks(g, t0, t1, X, y, col) {
  const spanD = (t1 - t0) / DIA;
  g.fillStyle = col; g.textAlign = 'center';
  const MES = (window.MS31_I18N && MS31_I18N.lang === 'en') ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'] : ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  if (spanD > 365 * 2.2) {
    const step = spanD > 365 * 12 ? 1 : 1;
    for (let yr = new Date(t0).getUTCFullYear(); yr <= new Date(t1).getUTCFullYear(); yr += step) {
      const t = Date.UTC(yr, 0, 1); if (t < t0 || t > t1) continue;
      g.fillText(String(yr), X(t), y);
    }
  } else if (spanD > 120) {
    const d = new Date(t0); let yr = d.getUTCFullYear(), mo = d.getUTCMonth();
    for (let i = 0; i < 60; i++) {
      const t = Date.UTC(yr, mo, 1);
      if (t > t1) break;
      if (t >= t0) g.fillText(MES[mo] + ' ' + String(yr).slice(2), X(t), y);
      mo++; if (mo > 11) { mo = 0; yr++; }
    }
  } else {
    const stepD = spanD > 45 ? 7 : spanD > 14 ? 3 : 1;
    let t = Math.ceil(t0 / DIA) * DIA;
    for (; t <= t1; t += stepD * DIA) g.fillText(new Date(t).toISOString().slice(5, 10), X(t), y);
  }
}
function bindZoom(cv, keyFn, redraw, geoFn, minSpan) {
  if (!cv || cv._zoomBound) return;
  cv._zoomBound = true;
  let drag = null;
  cv.addEventListener('wheel', e => {
    const geo = geoFn(); if (!geo) return;
    e.preventDefault();
    const k = keyFn(), z = ZOOM[k];
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    const f = Math.max(0, Math.min(1, (x - geo.padL) / geo.pw));
    const span = z.b - z.a;
    const dy = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
    const factor = Math.exp(Math.max(-240, Math.min(240, dy)) * 0.0022);
    let ns = Math.max(minSpan || ZOOM_MIN, Math.min(1, span * factor));
    const anchor = z.a + f * span;
    ZOOM[k] = zoomClamp({ a: anchor - f * ns, b: anchor - f * ns + ns });
    cv.style.cursor = zoomActive(k) ? 'grab' : '';
    redraw(); refreshZoomUI();
  }, { passive: false });
  cv.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    const k = keyFn(); if (!zoomActive(k)) return;
    const geo = geoFn(); if (!geo) return;
    drag = { k, x: e.clientX, a: ZOOM[k].a, b: ZOOM[k].b, pw: geo.pw };
    cv.style.cursor = 'grabbing'; e.preventDefault();
  });
  addEventListener('mousemove', e => {
    if (!drag) return;
    const span = drag.b - drag.a;
    const shift = -(e.clientX - drag.x) / drag.pw * span;
    ZOOM[drag.k] = zoomClamp({ a: drag.a + shift, b: drag.b + shift });
    redraw();
  });
  addEventListener('mouseup', () => { if (drag) { drag = null; cv.style.cursor = zoomActive(keyFn()) ? 'grab' : ''; } });
  cv.addEventListener('dblclick', e => { e.preventDefault(); ZOOM[keyFn()] = { a: 0, b: 1 }; cv.style.cursor = ''; redraw(); refreshZoomUI(); });
  cv._zoomDragging = () => !!drag;
}
function installZoomUI() {
  const hint = () => '<span class="zoom-hint num">' + zoomHintText() + '</span>';
  const reset = ks => '<button type="button" class="zoom-reset" data-zoom="' + ks + '" hidden>' + zoomResetText() + '</button>';
  const cab = $('#chart-rango');
  if (cab) cab.insertAdjacentHTML('beforebegin', reset('coin'));
  const tit = $('#chart-tit');
  if (tit && tit.parentElement) tit.insertAdjacentHTML('afterend', '<div class="zoom-row">' + hint() + '</div>');
  [['arcoiris', 'rainbow'], ['s2f', 's2f']].forEach(([id, k]) => {
    const lec = document.querySelector('#' + id + ' .arco-lectura');
    if (lec) lec.insertAdjacentHTML('afterend', '<div class="zoom-row">' + reset(k) + hint() + '</div>');
  });
  const seg = $('#pr-view-mode');
  if (seg) seg.insertAdjacentHTML('beforebegin', '<div class="zoom-row pr-zoom-row">' + reset('scatter,timeline') + hint() + '</div>');
  document.addEventListener('click', e => {
    const b = e.target.closest('.zoom-reset'); if (!b) return;
    b.dataset.zoom.split(',').forEach(k => { ZOOM[k] = { a: 0, b: 1 }; });
    drawAllCharts(); if (window.MS32_PRESTAMO) MS32_PRESTAMO.draw(); refreshZoomUI();
  });
  addEventListener('ms31:lang', () => setTimeout(refreshZoomUI, 0));
}

let arcoHover = null, arcoHoverY = null;
function drawRainbow() {
  const cv = $('#arco-canvas'); if (!cv || !S.snap || body.dataset.view !== 'terminal') return;
  const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const css = getComputedStyle(body);
  const colTxt = css.getPropertyValue('--tenue').trim(), colGrid = css.getPropertyValue('--borde').trim(), colMain = css.getPropertyValue('--txt').trim();
  const baby = body.dataset.theme === 'baby';
  const serie = btcSerie().filter(p => p.t >= Date.UTC(2011, 7, 1));
  const F0 = Date.UTC(2011, 7, 1), F1 = Date.now() + 200 * DIA;
  const [t0, t1] = zoomApply('rainbow', F0, F1);
  const zOn = zoomActive('rainbow');
  const padL = 62, padR = 14, padT = 12, padB = 28;
  const pw = W - padL - padR, ph = H - padT - padB;
  let yMin = Math.log10(0.8), yMax = Math.log10(3e6);
  if (zOn) {
    const vis = serie.filter(p => p.t >= t0 && p.t <= t1).map(p => Math.log10(p.close));
    [t0, (t0 + t1) / 2, t1].forEach(t => { const bb = bordes(Math.min(t, Date.now())); vis.push(Math.log10(bb[1]), Math.log10(bb[9])); });
    const ce = costoElectrico(); if (ce) vis.push(Math.log10(ce));
    yMin = Math.min(...vis) - 0.12; yMax = Math.max(...vis) + 0.12;
  }
  const X = t => padL + (t - t0) / (t1 - t0) * pw;
  const Y = p => padT + (1 - (Math.log10(Math.max(p, 0.8)) - yMin) / (yMax - yMin)) * ph;
  const yTicksR = [];
  if (!zOn) yTicksR.push(1, 10, 100, 1000, 10000, 100000, 1000000);
  else { const mant = [1, 2, 3, 5]; for (let e = 0; e <= 7; e++) mant.forEach(mm => { const v = mm * Math.pow(10, e); const lv = Math.log10(v); if (lv >= yMin && lv <= yMax) yTicksR.push(v); }); }
  // bandas
  const N = 160, ts = Array.from({ length: N + 1 }, (_, i) => t0 + (t1 - t0) * i / N);
  const B = ts.map(bordes);
  g.save(); g.beginPath(); g.rect(padL, 0, pw, H); g.clip();
  for (let k = 0; k < 9; k++) {
    g.beginPath();
    ts.forEach((t, i) => { const y = Y(B[i][k]); i ? g.lineTo(X(t), y) : g.moveTo(X(t), y); });
    for (let i = N; i >= 0; i--) g.lineTo(X(ts[i]), Y(B[i][k + 1]));
    g.closePath(); g.fillStyle = BANDAS[k][1]; g.globalAlpha = baby ? 0.55 : 0.62; g.fill();
  }
  g.globalAlpha = 1;
  // grid log
  g.font = '11px "IBM Plex Mono", monospace'; g.fillStyle = colTxt; g.strokeStyle = colGrid; g.lineWidth = 1;
  yTicksR.forEach(p => {
    const y = Y(p); g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke();
    g.textAlign = 'right'; g.fillText(p >= 1000 ? '$' + (p / 1000) + 'K' : '$' + p, padL - 6, y + 4);
  });
  if (zOn) timeTicks(g, t0, t1, X, H - 9, colTxt);
  else for (let yr = 2012; yr <= new Date(t1).getUTCFullYear(); yr++) {
    const t = Date.UTC(yr, 0, 1); if (t < t0 || t > t1) continue;
    const x = X(t); g.textAlign = 'center'; g.fillText(String(yr), x, H - 9);
  }
  // precio
  if (serie.length) {
    g.beginPath();
    serie.forEach((p, i) => { const x = X(p.t), y = Y(p.close); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    const lp = btcPrecio(); if (lp) g.lineTo(X(Date.now()), Y(lp));
    g.strokeStyle = baby ? '#2a1d33' : '#ffffff'; g.lineWidth = 1.6; g.stroke();
  }
  // costo eléctrico
  const costo = costoElectrico();
  if (costo) {
    const y = Y(costo); g.save(); g.setLineDash([7, 5]); g.strokeStyle = baby ? '#3a2c44' : '#f4f4f4'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke(); g.restore();
    g.fillStyle = baby ? '#3a2c44' : '#f4f4f4'; g.textAlign = 'left';
    g.fillText('⚡ costo eléctrico est. ' + usd(costo), padL + 8, y + 15);
  }
  g.restore();
  // marcador actual
  const st = rainbowEstado();
  if (st) {
    const x = X(Date.now()), y = Y(st.precio);
    g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fillStyle = st.fire ? '#ff5a36' : '#ff9900'; g.fill();
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    g.font = '600 12px "IBM Plex Mono", monospace';
    const lbl = 'BTC ' + usd(st.precio);
    const tw = g.measureText(lbl).width;
    if (x - tw - 22 > padL && x < W) {
      g.fillStyle = st.fire ? '#ff5a36' : '#ff9900';
      g.fillRect(x - tw - 22, y - 26, tw + 12, 19);
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(lbl, x - tw - 16, y - 12);
    }
  }
  if (arcoHover != null) {
    const t = t0 + (t1 - t0) * arcoHover;
    g.save(); g.strokeStyle = colMain; g.globalAlpha = .55; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(t), padT); g.lineTo(X(t), H - padB);
    if (arcoHoverY != null) { g.moveTo(padL, arcoHoverY); g.lineTo(W - padR, arcoHoverY); }
    g.stroke(); g.restore();
  }
  cv._geo = { t0, t1, padL, pw };
}
function bindRainbowHover() {
  const cv = $('#arco-canvas'), tip = $('#arco-tip');
  cv.addEventListener('mousemove', e => {
    const geo = cv._geo; if (!geo) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    const f = (x - geo.padL) / geo.pw; if (f < 0 || f > 1) { tip.hidden = true; arcoHover = null; drawRainbow(); return; }
    arcoHover = f; arcoHoverY = e.clientY - r.top;
    const t = geo.t0 + (geo.t1 - geo.t0) * f, b = bordes(t);
    const serie = btcSerie(); let best = null;
    serie.forEach(p => { if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p; });
    const fecha = new Date(t).toISOString().slice(0, 10);
    let txt = fecha;
    if (best && Math.abs(best.t - t) < 10 * DIA && t <= Date.now()) {
      const bd = bandaDe(best.close, best.t);
      txt += ' · BTC ' + usd(best.close) + ' · ' + BANDAS[bd][0];
    } else txt += ' · Fire Sale < ' + usd(b[1]);
    tip.textContent = txt; tip.hidden = false;
    tip.style.left = Math.min(x + 14, r.width - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY - r.top + 14) + 'px';
    drawRainbow();
  });
  cv.addEventListener('mouseleave', () => { tip.hidden = true; arcoHover = null; drawRainbow(); });
}
function renderRainbow() {
  const st = rainbowEstado(); if (!st) return;
  const fireTop = st.bordes[1];
  const vs = (st.precio / fireTop - 1) * 100;
  $('#arco-lectura').innerHTML = 'BTC <b>' + usd(st.precio) + '</b> · banda <b class="banda" style="color:' + (st.banda === 0 ? 'var(--azul)' : st.color) + '">' + esc(st.nombre.toUpperCase()) + '</b> (' + (st.banda + 1) + '/9)'
    + ' · techo de Fire Sale hoy ' + usd(fireTop) + ' · precio ' + pct(vs) + ' vs ese techo'
    ;
  $('#arco-leyenda').innerHTML = BANDAS.map((b, i) => '<span class="' + (i === st.banda ? 'yo' : '') + '"><i style="background:' + b[1] + '"></i>' + esc(b[0]) + (i === st.banda ? ' ← hoy' : '') + '</span>').join('') + '<span class="costo"><i></i>Costo eléctrico estimado</span>';
  const serie = btcSerie();
  const closes = serie.map(p => p.close);
  const sma200 = closes.length >= 200 ? closes.slice(-200).reduce((a, b) => a + b, 0) / 200 : null;
  const ath = Math.max(S.snap.btc_ath_hist || 0, ...closes, st.precio);
  const costo = costoElectrico();
  const tiles = [
    ['Banda actual', st.nombre, 'banda ' + (st.banda + 1) + ' de 9', true],
    ['Media 200 días', sma200 ? usd(sma200) : '–', sma200 ? 'Mayer ' + num(st.precio / sma200) + ' · precio ' + pct((st.precio / sma200 - 1) * 100) : ''],
    ['Máximo histórico', usd(ath), 'BTC está ' + pct((st.precio / ath - 1) * 100) + ' desde el ATH'],
    ['Costo eléctrico (medio)', costo ? usd(costo) : '–', costo ? 'precio ' + pct((st.precio / costo - 1) * 100) + ' vs costo · ' + num(S.hashEH, 0) + ' EH/s' + (S.live.hash ? '' : ' (snapshot)') : '']
  ];
  $('#arco-tiles').innerHTML = tiles.map(t => '<div class="tile' + (t[3] ? ' dest' : '') + '"><div class="k">' + t[0] + '</div><div class="v">' + esc(t[1]) + '</div><div class="s">' + esc(t[2]) + '</div></div>').join('');
  drawRainbow();
}

/* ---------------- valoración ---------------- */
function retornos(id) {
  const h = S.hist[id]; if (!h || h.length < 10) return null;
  const p = h.map(x => x[1]);
  const lr = []; for (let i = 1; i < p.length; i++) if (p[i] > 0 && p[i - 1] > 0) lr.push(Math.log(p[i] / p[i - 1]));
  const last7 = lr.slice(-7);
  const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  return { vol7: sd(last7) * Math.sqrt(365) * 100, volAll: sd(lr) * Math.sqrt(365) * 100 };
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function valorar(id) {
  const m = S.markets[id]; if (!m || m.precio == null) return null;
  const parts = [];
  if (m.athChg != null) parts.push([0.35, clamp(-m.athChg / 80, 0, 1) * 200 - 100]);          // −80% del ATH => +100
  if (m.d30 != null) parts.push([0.20, clamp(-m.d30 / 40, -1, 1) * 100]);
  if (m.d200 != null) parts.push([0.25, clamp(-m.d200 / 60, -1, 1) * 100]);
  const r = retornos(id);
  if (r && r.volAll > 0) { const ratio = r.vol7 / r.volAll; const dir = (m.d30 || 0) < 0 ? 1 : -1; parts.push([0.10, clamp((ratio - 1) * dir, -1, 1) * 100]); }
  if (S.fng != null) parts.push([0.10, (50 - S.fng) * 2]);
  if (!parts.length) return null;
  const w = parts.reduce((a, p) => a + p[0], 0);
  const score = parts.reduce((a, p) => a + p[0] * p[1], 0) / w;
  const v = score >= 30 ? 'acum' : score <= -30 ? 'sobre' : 'neu';
  return { score, v, nombre: v === 'acum' ? 'Acumular' : v === 'sobre' ? 'Sobrecalentado' : 'Neutral', vol7: r ? r.vol7 : null };
}
function renderCoins() {
  const tb = $('#coins-body');
  tb.innerHTML = S.coins.map(id => {
    const m = S.markets[id];
    if (!m) return '<tr><td colspan="9" class="nota">' + esc(id) + ' · sin datos (ni en vivo ni en snapshot)</td><td><button class="quitar" data-rm="' + esc(id) + '" title="Quitar">×</button></td></tr>';
    const v = valorar(id);
    const sc = v ? v.score : null;
    const left = sc == null ? 50 : 50 + sc / 2;
    const bar = sc == null ? '' : '<div class="bar"><s></s><i style="' + (sc >= 0 ? 'left:50%;width:' + (sc / 2) + '%' : 'left:' + left + '%;width:' + (-sc / 2) + '%') + '"></i></div>';
    return '<tr>'
      + '<td><div class="coin-nom">' + (m.img ? '<img src="' + esc(m.img) + '" alt="" loading="lazy">' : '') + '<b>' + esc(m.sym) + '</b><span>' + esc(m.nombre || '') + (m.live ? '' : m.cached ? ' · caché' : ' · snapshot') + '</span></div></td>'
      + '<td class="r">' + usd(m.precio) + '</td>'
      + '<td class="r ' + cls(m.chg24) + '">' + pct(m.chg24) + '</td>'
      + '<td class="r ' + cls(m.athChg) + '">' + pct(m.athChg) + '</td>'
      + '<td class="r ' + cls(m.d30) + '">' + pct(m.d30) + '</td>'
      + '<td class="r ' + cls(m.d200) + '">' + pct(m.d200) + '</td>'
      + '<td class="r num">' + (v && v.vol7 != null ? num(v.vol7, 0) + '%' : '–') + '</td>'
      + '<td><div class="score">' + bar + '<span class="num">' + (sc == null ? '–' : (sc > 0 ? '+' : '') + sc.toFixed(0)) + '</span></div></td>'
      + '<td>' + (v ? '<span class="verd ' + v.v + '">' + v.nombre + '</span>' : '–') + '</td>'
      + '<td><button class="quitar" data-rm="' + esc(id) + '" title="Quitar ' + esc(m.sym) + '">×</button></td></tr>';
  }).join('');
  renderTicker();
}
function renderTicker() {
  $('#ticker').innerHTML = S.coins.map(id => { const m = S.markets[id]; if (!m) return ''; return '<span><b>' + esc(m.sym) + '</b> ' + usd(m.precio) + ' <span class="' + cls(m.chg24) + '">' + pct(m.chg24) + '</span></span>'; }).join('')
    + (S.fng != null ? '<span><b>F&amp;G</b> ' + S.fng + '</span>' : '');
  fitTicker();
}
// oculta monedas completas del ticker si no caben (nunca corta un precio a la mitad)
function fitTicker() {
  const t = $('#ticker'); if (!t) return;
  const spans = [...t.children];
  spans.forEach(s => { s.style.display = ''; });
  const right = t.getBoundingClientRect().right;
  for (let i = spans.length - 1; i >= 1; i--) {
    if (spans[i].getBoundingClientRect().right > right - 1) spans[i].style.display = 'none';
  }
}
setTimeout(() => { const t = $('#ticker'); if (t && window.ResizeObserver) new ResizeObserver(() => fitTicker()).observe(t); }, 0);
function coinsMsg(t, err) { const e = $('#coins-msg'); e.textContent = t || ''; e.classList.toggle('err', !!err); }
const KNOWN = { btc: 'bitcoin', bitcoin: 'bitcoin', eth: 'ethereum', ethereum: 'ethereum', moby: 'moby-ai', sol: 'solana', solana: 'solana', link: 'chainlink', chainlink: 'chainlink', xrp: 'ripple', ripple: 'ripple', doge: 'dogecoin', dogecoin: 'dogecoin', pepe: 'pepe', ada: 'cardano', cardano: 'cardano', bnb: 'binancecoin', avax: 'avalanche-2', dot: 'polkadot', ltc: 'litecoin', shib: 'shiba-inu', trx: 'tron', ton: 'the-open-network', matic: 'matic-network', pol: 'polygon-ecosystem-token', sui: 'sui', hbar: 'hedera-hashgraph', xlm: 'stellar', uni: 'uniswap', atom: 'cosmos', near: 'near', bch: 'bitcoin-cash', bonk: 'bonk', wif: 'dogwifcoin', arb: 'arbitrum', op: 'optimism' };
async function addCoin(q) {
  q = q.trim(); if (!q) return;
  coinsMsg('Buscando «' + q + '»…');
  let id = KNOWN[q.toLowerCase()] || null, sym = q.toUpperCase();
  if (id === q.toLowerCase()) sym = q.toUpperCase();
  try { if (id) throw new Error('known');
    const d = await getJSON('https://api.coingecko.com/api/v3/search?query=' + encodeURIComponent(q));
    const cs = (d.coins || []);
    const exact = cs.find(c => (c.symbol || '').toLowerCase() === q.toLowerCase()) || cs.find(c => c.id === q.toLowerCase()) || cs[0];
    if (exact) { id = exact.id; sym = exact.symbol.toUpperCase(); }
  } catch (e) { if (!id) id = q.toLowerCase().replace(/\s+/g, '-'); }
  if (!id) { coinsMsg('No encontré «' + q + '» en CoinGecko.', true); return; }
  if (S.coins.includes(id)) { coinsMsg(sym + ' ya está en la lista.'); return; }
  S.coins.push(id); LS.set('ms31b.coins', S.coins);
  await Promise.all([loadMarkets(), loadHist(id)]);
  if (!S.markets[id]) { S.coins = S.coins.filter(x => x !== id); LS.set('ms31b.coins', S.coins); coinsMsg('No pude obtener datos de ' + sym + '.', true); renderCoins(); return; }
  renderAll(); coinsMsg(sym + ' agregada.');
}
function removeCoin(id) { S.coins = S.coins.filter(x => x !== id); if (!S.coins.length) S.coins = DEFAULT_COINS.slice(); LS.set('ms31b.coins', S.coins); renderAll(); }

/* ---------------- Super Quant ---------------- */
function statsBTC() {
  const s = btcSerie(); const c = s.map(p => p.close); const n = c.length;
  if (n < 210) return null;
  const sma200 = c.slice(-200).reduce((a, b) => a + b, 0) / 200;
  const win = c.slice(-365); const m = win.reduce((a, b) => a + b, 0) / win.length;
  const sd = Math.sqrt(win.reduce((a, b) => a + (b - m) ** 2, 0) / win.length);
  const lr = []; for (let i = Math.max(1, n - 365); i < n; i++) lr.push(Math.log(c[i] / c[i - 1]));
  const lm = lr.reduce((a, b) => a + b, 0) / lr.length;
  const up = lr.filter(x => x > 0).length / lr.length;
  const rets30 = lr.slice(-30); const r30m = rets30.reduce((a, b) => a + b, 0) / rets30.length;
  const vol30 = Math.sqrt(rets30.reduce((a, b) => a + (b - r30m) ** 2, 0) / rets30.length) * Math.sqrt(365) * 100;
  const vol365 = Math.sqrt(lr.reduce((a, b) => a + (b - lm) ** 2, 0) / lr.length) * Math.sqrt(365) * 100;
  return { precio: btcPrecio() || c[n - 1], sma200, z: (c[n - 1] - m) / sd, pUp: up, vol30, vol365, mom30: (c[n - 1] / c[n - 31] - 1) * 100 };
}
function renderQuant() {
  const q = statsBTC(); const st = rainbowEstado();
  const larp = S.larp;
  body.classList.toggle('larp', larp);
  if ($('#quant-tit')) $('#quant-tit').textContent = larp ? 'MODO SUPER QUANT · ARRECHO LARPING MODE ▓▒░ ACTIVADO' : 'MODO SUPER QUANT · MÉTRICAS AVANZADAS';
  if (!q || !st) { $('#quant-grid').innerHTML = '<div class="nota">Sin historia suficiente.</div>'; return; }
  const mayer = q.precio / q.sma200;
  const mvrv = S.snap.mvrv ? S.snap.mvrv.valor : null;
  const costo = costoElectrico();
  const Hb = x => { if (x <= 0 || x >= 1) return 0; return -(x * Math.log2(x) + (1 - x) * Math.log2(1 - x)); };
  const items = [
    { larp: 'Coeficiente de Entropía de Liquidez', plain: 'Entropía de días alcistas/bajistas (1 año)', v: num(Hb(q.pUp), 3) + ' bits',
      lec: q.pUp < 0.5 ? 'Más días rojos que verdes (' + num(q.pUp * 100, 0) + '% verdes): presión vendedora dominante.' : 'Más días verdes (' + num(q.pUp * 100, 0) + '%): demanda dominante.',
      f: 'H = −p·log₂p − (1−p)·log₂(1−p), p = fracción de días con retorno > 0 en 365 d. Máx = 1 bit (puro azar 50/50).' },
    { larp: 'Hash Ribbons: Hashrate 30 d vs 60 d', plain: 'Hashrate 30 d vs 60 d', v: S.hashEH && S.hash60EH ? num(S.hashEH / S.hash60EH, 3) + '×' : '–',
      lec: S.hashEH < S.hash60EH ? 'Hashrate frenando: los mineros apagan máquinas (capitulación de mineros).' : 'Hashrate acelerando: los mineros expanden capacidad.',
      f: 'SMA30(hashrate) / SMA60(hashrate). < 1 = cinta de hash bajista (mempool.space' + (S.live.hash ? '' : ', snapshot') + ').' },
    { larp: 'Oscilador Cuántico de Capitulación (Z-Score)', plain: 'Z-Score del precio vs 365 d', v: (q.z > 0 ? '+' : '−') + num(Math.abs(q.z), 2) + ' σ',
      lec: q.z <= -1.5 ? 'Estado de capitulación: precio muy por debajo de su media anual.' : q.z >= 1.5 ? 'Estado eufórico: precio muy por encima de su media anual.' : 'Superposición neutral: dentro de ±1.5 σ.',
      f: 'Z = (precio − media 365 d) / desviación estándar 365 d.' },
    { larp: 'Tensor de Asimetría Mayer-MVRV', plain: 'Mayer Multiple vs MVRV', v: mvrv ? num(mayer / mvrv, 2) : num(mayer, 2),
      lec: 'Mayer ' + num(mayer) + (mvrv ? ' · MVRV ' + num(mvrv) + ' (' + S.snap.mvrv.fecha + ')' : '') + '. ' + (mayer < 0.8 ? 'Mayer < 0.8: zona históricamente de suelo.' : mayer > 2.4 ? 'Mayer > 2.4: zona históricamente de techo.' : 'Mayer en rango medio.'),
      f: 'Mayer = precio / SMA200. Tensor = Mayer / MVRV (MVRV = capitalización / capitalización realizada, Coin Metrics, snapshot).' },
    { larp: 'Gradiente Termodinámico Precio-Energía', plain: 'Precio vs costo eléctrico', v: costo ? num(q.precio / costo, 2) + '×' : '–',
      lec: costo ? (q.precio < costo ? 'BTC cotiza BAJO el costo medio de producirlo: mineros en pérdida.' : 'BTC cotiza sobre el costo medio de minarlo.') : '',
      f: 'precio / costo eléctrico medio. Costo = hashrate × 22 J/TH × 24 h × $0.05/kWh ÷ 450 BTC/día.' },
    { larp: 'Función de Onda del Arcoíris (Ψ)', plain: 'Posición relativa en el Rainbow', v: num((st.banda + 0.5) / 9 * 100, 0) + '%',
      lec: 'Colapso en la banda «' + st.nombre + '». Momentum 30 d ' + pct(q.mom30) + '.',
      f: 'banda = nº de percentiles del residuo logarítmico superados por log10(precio) − tendencia de ley de potencia.' }
  ];
  $('#quant-grid').innerHTML = items.map(it => '<div class="q"><div class="k">' + esc(larp ? it.larp : it.plain) + '</div><div class="v">' + it.v + '</div><div class="lec">' + esc(it.lec) + '</div><div class="f">' + esc(it.f) + (larp ? '<br><i>alias sobrio: ' + esc(it.plain) + '</i>' : '') + '</div></div>').join('');
}

/* ---------------- macro ---------------- */
function renderMacro() {
  const st = rainbowEstado(); const q = statsBTC();
  const cards = [
    ['Fear & Greed', S.fng != null ? String(S.fng) : '–', (S.fngTxt || (S.fng <= 25 ? 'Miedo extremo' : S.fng <= 45 ? 'Miedo' : S.fng < 55 ? 'Neutral' : S.fng < 75 ? 'Codicia' : 'Codicia extrema')) + ' · alternative.me' + (S.live.fng ? '' : ' (snapshot)')],
    ['Rainbow BTC', st ? st.nombre : '–', st ? 'banda ' + (st.banda + 1) + '/9' : ''],
    ['Mayer Multiple', q ? num(q.precio / q.sma200) : '–', 'precio / media 200 días'],
    ['MVRV', S.snap.mvrv ? num(S.snap.mvrv.valor) : '–', S.snap.mvrv ? 'precio realizado ' + usd(S.snap.mvrv.realizado) + ' · ' + S.snap.mvrv.fecha : ''],
    ['Hashrate', S.hashEH ? num(S.hashEH, 0) + ' EH/s' : '–', 'media 30 d · ' + (S.live.hash ? 'mempool.space' : 'snapshot')],
    ['Volatilidad 30 d', q ? num(q.vol30, 0) + '%' : '–', q ? 'anualizada · 1 año: ' + num(q.vol365, 0) + '%' : '']
  ];
  if ($('#macro-grid')) $('#macro-grid').innerHTML = cards.map(c => '<div class="tile"><div class="k">' + c[0] + '</div><div class="v">' + esc(c[1]) + '</div><div class="s">' + esc(c[2]) + '</div></div>').join('');
}
function renderEstado() {
  const e = $('#estado'); const anyLive = S.live.markets || S.live.fng;
  const all = S.live.markets && S.live.fng;
  e.className = 'estado ' + (anyLive ? 'vivo' : 'snap');
  e.querySelector('span').textContent = all ? 'En vivo' : anyLive ? 'En vivo (parcial)' : 'Snapshot';
  e.title = 'CoinGecko: ' + (S.live.markets ? 'en vivo' : 'snapshot') + ' · Fear & Greed: ' + (S.live.fng ? 'en vivo' : 'snapshot') + ' · Hashrate: ' + (S.live.hash ? 'en vivo' : 'snapshot');
  const st = rainbowEstado();
  $('#resumen-landing').innerHTML = st ? 'BTC <b>' + usd(st.precio) + '</b> · Rainbow: <b style="color:' + (st.fire ? '#ff7a59' : 'inherit') + '">' + esc(st.nombre) + '</b> · Fear &amp; Greed <b>' + (S.fng ?? '–') + '</b> · ' + (anyLive ? 'datos en vivo' : 'snapshot') : '';
}

/* ---------------- Bezos: escenario, reflector, mascota ---------------- */
const bezos = $('#bezos'), mover = $('#bezos-mover'), tilt = $('#bezos-tilt');
let mouse = { x: innerWidth / 2, y: innerHeight / 2, moved: false };
let idleT = 0, idleRAF = null;
const TABS = ['monedas', 'arcoiris', 's2f', 'sentimiento', 'quant', 'prestamo'];
function placeBezos() {
  const vw = innerWidth, vh = innerHeight;
  let tx, ty, s, bh;
  if (S.view === 'landing') {
    const mobile = vw <= 980;
    const small = vw <= 620;
    bh = small ? Math.min(vh * 0.30, 250) : mobile ? Math.min(vh * 0.38, 360) : clamp(vh * 0.535, 375, 490);
    const cx = vw / 2;
    const tit = $('.landing-tit').getBoundingClientRect();
    const cy = small ? tit.bottom + 6 + bh * 0.5 : mobile ? vh * 0.55 : 104 + (vh - 104) * 0.545;
    tx = cx; ty = cy + bh / 2;
    s = 1;
    bezos.style.zIndex = '';
  } else {
    bh = clamp(vh * 0.47, 300, 440);
    const slot = $('#dock-slot').getBoundingClientRect();
    const dockH = vw <= 980 ? 60 : 76;
    s = dockH / bh;
    tx = slot.width ? slot.left + slot.width / 2 : vw - 56;
    ty = slot.width ? slot.top + slot.height / 2 + dockH / 2 - 2 : 78;
  }
  document.documentElement.style.setProperty('--bh', bh + 'px');
  mover.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) translate(-50%,-100%) scale(' + s.toFixed(4) + ')';
  bezos.dataset.tx = tx; bezos.dataset.ty = ty; bezos.dataset.bh = bh; bezos.dataset.s = s;
  const hit = $('#bezos-hit');
  if (S.view === 'terminal') {
    const w = bh * 0.72 * s + 10, h = bh * s + 6;
    hit.style.left = (tx - w / 2) + 'px'; hit.style.top = (ty - h) + 'px'; hit.style.width = w + 'px'; hit.style.height = h + 'px';
    const g = $('#bezos-globo');
    g.style.top = Math.max(56, ty - bh * s - 4) + 'px';
    g.style.right = (vw - (tx - w / 2) + 8) + 'px';
  }
}
function gazeTarget() {
  let dx, dy;
  if (mouse.moved) { dx = (mouse.x / innerWidth) * 2 - 1; dy = (mouse.y / innerHeight) * 2 - 1; }
  else if (idleT < 2.5) { dx = 0; dy = 0; } // entrada: mirando de frente
  else { // mirada autónoma: recorre la sala despacio
    const t = idleT - 2.5;
    dx = Math.sin(t * 0.55) * 0.75 + Math.sin(t * 0.23 + 1.3) * 0.25;
    dy = Math.sin(t * 0.37 + 0.6) * 0.55;
  }
  return [clamp(dx, -1, 1), clamp(dy, -1, 1)];
}
function applyTilt() { gazeKick(); }
function startIdle() {
  let last = performance.now(), lastMove = 0;
  addEventListener('mousemove', () => { lastMove = performance.now(); }, { passive: true });
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (mouse.moved && now - lastMove > 5000) mouse.moved = false;
    if (!mouse.moved && !REDUCED) idleT += dt;
    gazeFrame(dt);
    idleRAF = requestAnimationFrame(loop);
  }
  idleRAF = requestAnimationFrame(loop);
}
function reveal() {
  body.classList.remove('revealing', 'lit');
  void body.offsetWidth;
  body.classList.add('revealing');
  requestAnimationFrame(() => body.classList.add('lit'));
  setTimeout(() => body.classList.remove('revealing'), 1300);
}
function currentPose() {
  // En el inicio Bezos SIEMPRE está serio, brazos cruzados (aunque haya Fire Sale).
  if (S.view !== 'terminal') return 'serio';
  // Reacciones solo dentro de las gráficas / terminal.
  const st = rainbowEstado();
  if (st && st.fire) return 'sorpresa';
  const b = S.markets.bitcoin;
  if (b && b.d7 != null && b.d7 > 5 && st && st.banda >= 2) return 'alcista';
  if (st && st.banda >= 6) return 'alcista';
  if (S.tab === 'monedas') {
    const vs = S.coins.map(valorar).filter(Boolean);
    if (vs.length && vs.filter(v => v.v === 'acum').length > vs.length / 2) return 'alcista';
  }
  if (S.tab === 'sentimiento' && S.fng != null && S.fng >= 60) return 'alcista';
  if (S.tab === 'quant') return 'pensando';
  return 'serio';
}
function renderPose() {
  const p = currentPose(); body.dataset.pose = p;
  const st = rainbowEstado();
  let txt;
  if (S.view !== 'terminal') txt = 'Monitoreando la situación.';
  else if (p === 'sorpresa') txt = '¡Dios mío, me tengo que meter!';
  else if (p === 'alcista') txt = 'Yo sabía que esto iba a pasar.';
  else if (p === 'pensando') txt = 'Calculando… con nombres intensos.';
  else txt = 'Monitoreando la situación.';
  if (S.view === 'terminal') txt += ' (clic en Bezos = volver al centro)';
  $('#bezos-estado').textContent = txt;
  bezos.title = txt;
  $('#bezos-hit').title = txt + ' — clic para volver al escenario';
  updateGaze();
}


/* ---------------- navegación por pestañas ---------------- */
function showTab(tab) {
  if (!TABS.includes(tab)) tab = 'monedas';
  S.tab = tab; body.dataset.tab = tab;
  $$('.panel.tab').forEach(p => p.classList.toggle('on', p.id === tab));
  $$('.tabs button').forEach(b => { const on = b.dataset.go === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  $$('.fkeys button').forEach(b => b.classList.toggle('on', b.dataset.go === tab));
  LS.set('ms31b.tab', tab);
  window.scrollTo(0, 0);
  drawAllCharts();
}
function drawAllCharts() {
  if (body.dataset.view !== 'terminal') return;
  drawRainbow(); drawCoinChart(); drawS2F(); const cmpEl = $('#fng-compare');
  if (cmpEl) {
    const hist = S.fngHist || [];
    const vNow = S.fng != null ? S.fng : (hist.length ? hist[hist.length - 1].v : null);
    const idx6m = hist.length > 180 ? hist.length - 180 : 0;
    const v6m = hist.length ? hist[idx6m].v : null;
    const en = window.MS31_I18N && window.MS31_I18N.lang === 'en';
    cmpEl.innerHTML =
      '<div class="fng-cmp-item hoy"><div class="k">' + (en ? 'TODAY' : 'HOY') + '</div><div class="v num" style="color:' + (vNow != null ? fngColor(vNow) : 'var(--txt)') + '">' + (vNow != null ? vNow : '–') + '</div><div class="s">' + (vNow != null ? fngLabel(vNow) : '') + '</div></div>' +
      '<div class="fng-cmp-item"><div class="k">' + (en ? '6 MONTHS AGO' : 'HACE 6 MESES') + '</div><div class="v num" style="color:' + (v6m != null ? fngColor(v6m) : 'var(--txt)') + '">' + (v6m != null ? v6m : '–') + '</div><div class="s">' + (v6m != null ? fngLabel(v6m) : '–') + '</div></div>';
  }
  drawGauge(); drawFngHist();
}
function enterTerminal(target) {
  S.view = 'terminal'; body.dataset.view = 'terminal';
  placeBezos(); applyTilt();
  showTab(target);
  renderPose();
}
function goLanding(replay = true) {
  S.view = 'landing'; body.dataset.view = 'landing';
  window.scrollTo(0, 0); placeBezos(); applyTilt(); renderPose();
  $$('.fkeys button').forEach(b => b.classList.toggle('on', b.dataset.go === 'inicio'));
  if (replay) reveal();
}
function go(target) {
  if (target === 'inicio') return goLanding(true);
  if (target === 'tema') return toggleTheme();
  enterTerminal(target);
}

/* ---------------- gráfica de moneda ---------------- */
S.sel = null; S.rango = 365; S.coinHover = null;
function histOf(id) {
  let h = S.hist[id];
  if ((!h || h.length < 5) && S.snap && S.snap.hist && S.snap.hist[id]) h = S.snap.hist[id];
  return h || null;
}
function prepCanvas(cv) {
  const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return null;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const css = getComputedStyle(body);
  return { g, W, H, txt: css.getPropertyValue('--tenue').trim(), grid: css.getPropertyValue('--borde').trim(), main: css.getPropertyValue('--txt').trim(), amb: css.getPropertyValue('--ambar').trim(), baby: body.dataset.theme === 'baby' };
}
function priceFmt(v) { return usd(v); }
function drawCoinChart() {
  const cv = $('#coin-canvas'); if (!cv || body.dataset.view !== 'terminal' || S.tab !== 'monedas') return;
  const c = prepCanvas(cv); if (!c) return;
  const id = S.sel && S.coins.includes(S.sel) ? S.sel : S.coins[0]; S.sel = id;
  const m = S.markets[id] || {};
  let h = histOf(id);
  const chips = $('#chart-chips');
  chips.innerHTML = S.coins.map(cid => { const mm = S.markets[cid]; return '<button class="chip' + (cid === id ? ' on' : '') + '" data-sel="' + esc(cid) + '">' + esc(mm ? mm.sym : cid) + '</button>'; }).join('');
  $$('#chart-rango button').forEach(b => b.classList.toggle('on', +b.dataset.d === S.rango));
  if (!h) { $('#chart-tit').textContent = (m.sym || id) + ' · sin historia disponible'; return; }
  const tEnd = h[h.length - 1][0], tStart = tEnd - S.rango * DIA;
  let base = h.filter(p => p[0] >= tStart && p[1] > 0);
  if (base.length < 2) base = h.slice(-2);
  const [z0, z1] = zoomApply('coin', base[0][0], base[base.length - 1][0]);
  let pts = base.filter(p => p[0] >= z0 && p[0] <= z1);
  if (pts.length < 2) pts = base.slice(-2);
  const { g, W, H } = c;
  const padL = 70, padR = 12, padT = 12, padB = 24;
  const ys = pts.map(p => p[1]); let lo = Math.min(...ys), hi = Math.max(...ys);
  const lg = hi / lo > 20; // escala log si el rango es enorme
  const Y = v => { const a = lg ? Math.log10(lo) : lo, b = lg ? Math.log10(hi) : hi, x = lg ? Math.log10(v) : v; return padT + (1 - (x - a) / ((b - a) || 1)) * (H - padT - padB) * 0.92 - 0; };
  const t0 = zoomActive('coin') ? z0 : pts[0][0], t1 = zoomActive('coin') ? z1 : pts[pts.length - 1][0];
  const X = t => padL + (t - t0) / ((t1 - t0) || 1) * (W - padL - padR);
  g.font = '11px "IBM Plex Mono", monospace'; g.strokeStyle = c.grid; g.fillStyle = c.txt; g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const f = i / 4; const v = lg ? Math.pow(10, Math.log10(lo) + f * (Math.log10(hi) - Math.log10(lo))) : lo + f * (hi - lo);
    const y = Y(v); g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke();
    g.textAlign = 'right'; g.fillText(priceFmt(v), padL - 6, y + 4);
  }
  g.textAlign = 'center';
  if (zoomActive('coin')) timeTicks(g, t0, t1, X, H - 7, c.txt);
  else { const ticks = Math.min(6, pts.length);
  for (let i = 0; i < ticks; i++) { const t = t0 + (t1 - t0) * i / (ticks - 1 || 1); g.fillText(new Date(t).toISOString().slice(5, 10), X(t), H - 7); } }
  const up = pts[pts.length - 1][1] >= pts[0][1];
  const col = up ? (c.baby ? '#1c8f55' : '#1fd67a') : (c.baby ? '#b91c1c' : '#ff4d5e');
  const grad = g.createLinearGradient(0, padT, 0, H - padB); grad.addColorStop(0, col + '55'); grad.addColorStop(1, col + '00');
  g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])));
  g.lineTo(X(t1), H - padB); g.lineTo(X(t0), H - padB); g.closePath(); g.fillStyle = grad; g.fill();
  g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])));
  g.strokeStyle = col; g.lineWidth = 1.8; g.stroke();
  // media 30 d
  if (pts.length > 30) {
    g.beginPath(); let started = false;
    for (let i = 29; i < pts.length; i++) { let s = 0; for (let k = i - 29; k <= i; k++) s += pts[k][1]; const y = Y(s / 30); started ? g.lineTo(X(pts[i][0]), y) : g.moveTo(X(pts[i][0]), y); started = true; }
    g.setLineDash([4, 4]); g.strokeStyle = c.amb; g.lineWidth = 1.2; g.stroke(); g.setLineDash([]);
  }
  if (S.coinHover != null) {
    const p = pts[clamp(S.coinHover, 0, pts.length - 1)];
    g.save(); g.strokeStyle = c.main; g.globalAlpha = .55; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(p[0]), padT); g.lineTo(X(p[0]), H - padB); g.moveTo(padL, Y(p[1])); g.lineTo(W - padR, Y(p[1])); g.stroke(); g.restore();
    g.fillStyle = col; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 4, 0, Math.PI * 2); g.fill();
  }
  cv._pts = pts; cv._X = X;
  const chg = (pts[pts.length - 1][1] / pts[0][1] - 1) * 100;
  const src = S.hist[id] && S.hist[id].length > 5 ? (S.live.hist ? 'CoinGecko · en vivo' : 'caché') : 'snapshot';
  $('#chart-tit').innerHTML = '<b>' + esc(m.sym || id) + '</b> ' + priceFmt(m.precio || pts[pts.length - 1][1]) + ' · ' + S.rango + ' d: <span class="' + cls(chg) + '">' + pct(chg) + '</span> · máx ' + priceFmt(hi) + ' · mín ' + priceFmt(lo) + (lg ? ' · escala log' : '') + ' · <span style="color:' + c.amb + '">- -</span> media 30 d · <span class="nota">' + src + '</span>';
}
function bindCoinHover() {
  const cv = $('#coin-canvas'), tip = $('#coin-tip');
  cv.addEventListener('mousemove', e => {
    const pts = cv._pts; if (!pts) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    let best = 0; for (let i = 1; i < pts.length; i++) if (Math.abs(cv._X(pts[i][0]) - x) < Math.abs(cv._X(pts[best][0]) - x)) best = i;
    S.coinHover = best;
    tip.textContent = new Date(pts[best][0]).toISOString().slice(0, 10) + ' · ' + priceFmt(pts[best][1]); tip.hidden = false;
    tip.style.left = Math.min(x + 12, r.width - tip.offsetWidth - 6) + 'px'; tip.style.top = (e.clientY - r.top - 28) + 'px';
    drawCoinChart();
  });
  cv.addEventListener('mouseleave', () => { tip.hidden = true; S.coinHover = null; drawCoinChart(); });
}
function renderScorecard() {
  const id = S.sel && S.coins.includes(S.sel) ? S.sel : S.coins[0];
  const m = S.markets[id]; const el = $('#scorecard');
  if (!m) { el.innerHTML = '<h3>¿VALE LA PENA?</h3><p class="nota">Sin datos.</p>'; return; }
  const v = valorar(id);
  const rows = [
    ['Precio', usd(m.precio)],
    ['Distancia al ATH', pct(m.athChg) + (m.ath ? ' (' + usd(m.ath) + ')' : '')],
    ['Momentum 7 d', pct(m.d7)], ['Momentum 30 d', pct(m.d30)], ['Momentum 200 d', pct(m.d200)],
    ['Volatilidad 7 d (anual.)', v && v.vol7 != null ? num(v.vol7, 0) + '%' : '–'],
    ['Fear & Greed', S.fng != null ? String(S.fng) : '–']
  ];
  const lectura = !v ? '' : v.v === 'acum' ? 'Métricas en zona históricamente barata / de miedo: perfil de acumulación gradual.' : v.v === 'sobre' ? 'Métricas en zona de euforia / sobrecalentada: perfil de prudencia.' : 'Métricas mixtas: sin señal clara en ninguna dirección.';
  el.innerHTML = '<h3>¿VALE LA PENA? · ' + esc(m.sym) + '</h3>'
    + '<div class="big"><b class="' + (v ? (v.v === 'acum' ? 'up' : v.v === 'sobre' ? 'dn' : '') : '') + '">' + (v ? (v.score > 0 ? '+' : '') + v.score.toFixed(0) : '–') + '</b>' + (v ? '<span class="verd ' + v.v + '">' + v.nombre + '</span>' : '') + '</div>'
    + '<p class="nota" style="margin:0 0 6px">' + lectura + '</p>'
    + '<table>' + rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table>'
    + '<div class="disc">Valoración cuantitativa — No es asesoría financiera.</div>';
  $$('#coins-body tr').forEach(tr => { const b = tr.querySelector('[data-rm]'); tr.classList.toggle('sel', !!b && b.dataset.rm === id); });
}
function selectCoin(id) { S.sel = id; S.coinHover = null; drawCoinChart(); renderScorecard(); }

/* ---------------- Stock-to-Flow ---------------- */
const HALVINGS = [[Date.UTC(2009, 0, 3), 50], [Date.UTC(2012, 10, 28), 25], [Date.UTC(2016, 6, 9), 12.5], [Date.UTC(2020, 4, 11), 6.25], [Date.UTC(2024, 3, 20), 3.125], [Date.UTC(2028, 3, 15), 1.5625]];
const BLOCKS_DAY = 144;
function btcSupply(t) {
  let s = 0;
  for (let i = 0; i < HALVINGS.length; i++) {
    const [ts, r] = HALVINGS[i]; const te = i + 1 < HALVINGS.length ? HALVINGS[i + 1][0] : Infinity;
    if (t <= ts) break;
    s += (Math.min(t, te) - ts) / DIA * BLOCKS_DAY * r;
    if (t <= te) break;
  }
  return Math.min(s, 21e6);
}
function btcFlow(t) { let r = 50; for (const [ts, rr] of HALVINGS) if (t >= ts) r = rr; return r * BLOCKS_DAY * 365.25; }
function s2fAt(t) { return btcSupply(t) / btcFlow(t); }
function s2fPrice(sf) { return Math.exp(-1.84) * Math.pow(sf, 3.3); }
function drawS2F() {
  const cv = $('#s2f-canvas'); if (!cv || !S.snap || body.dataset.view !== 'terminal' || S.tab !== 's2f') return;
  const c = prepCanvas(cv); if (!c) return;
  const { g, W, H } = c;
  const serie = btcSerie().filter(p => p.t >= Date.UTC(2010, 6, 1));
  const F0 = Date.UTC(2010, 6, 1), F1 = HALVINGS[5][0] + 30 * DIA;
  const [t0, t1] = zoomApply('s2f', F0, F1);
  const zOn = zoomActive('s2f');
  const padL = 62, padR = 14, padT = 12, padB = 28;
  const X = t => padL + (t - t0) / (t1 - t0) * (W - padL - padR);
  let yMin = 0, yMax = Math.log10(3e6);
  if (zOn) {
    const vis = [];
    serie.forEach(p => { if (p.t >= t0 && p.t <= t1) vis.push(Math.log10(p.close)); });
    for (let i = 0; i <= 40; i++) { const t = t0 + (t1 - t0) * i / 40; const mp = s2fPrice(s2fAt(t)); vis.push(Math.log10(mp * 3), Math.log10(mp / 3)); }
    if (vis.length) { yMin = Math.min(...vis) - 0.1; yMax = Math.max(...vis) + 0.1; }
  }
  const Y = p => padT + (1 - (Math.log10(Math.max(p, 1)) - yMin) / (yMax - yMin)) * (H - padT - padB);
  const yTicksS = [];
  if (!zOn) yTicksS.push(1, 10, 100, 1000, 10000, 100000, 1000000);
  else { const mant = [1, 2, 3, 5]; for (let e = 0; e <= 7; e++) mant.forEach(mm => { const v = mm * Math.pow(10, e); const lv = Math.log10(v); if (lv >= yMin && lv <= yMax) yTicksS.push(v); }); }
  g.font = '11px "IBM Plex Mono", monospace'; g.strokeStyle = c.grid; g.fillStyle = c.txt;
  yTicksS.forEach(p => { const y = Y(p); g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke(); g.textAlign = 'right'; g.fillText(p >= 1000 ? '$' + p / 1000 + 'K' : '$' + p, padL - 6, y + 4); });
  if (zOn) timeTicks(g, t0, Math.min(t1, Date.now() + 800 * DIA), X, H - 9, c.txt);
  else for (let yr = 2011; yr <= 2028; yr++) { const t = Date.UTC(yr, 0, 1); if (t < t0) continue; g.textAlign = 'center'; g.fillText(String(yr), X(t), H - 9); }
  g.save(); g.beginPath(); g.rect(padL, 0, W - padL - padR, H); g.clip();
  // halvings
  HALVINGS.slice(1).forEach(([ts]) => { if (ts < t0 || ts > t1) return; g.save(); g.setLineDash([3, 4]); g.strokeStyle = c.txt; g.beginPath(); g.moveTo(X(ts), padT); g.lineTo(X(ts), H - padB); g.stroke(); g.restore(); g.fillStyle = c.txt; g.textAlign = 'left'; g.fillText('halving', X(ts) + 4, padT + 10); });
  // modelo con bandas ±
  const N = 300;
  const model = f => { g.beginPath(); for (let i = 0; i <= N; i++) { const t = t0 + (t1 - t0) * i / N; const y = Y(s2fPrice(s2fAt(t)) * f); i ? g.lineTo(X(t), y) : g.moveTo(X(t), y); } };
  g.beginPath();
  for (let i = 0; i <= N; i++) { const t = t0 + (t1 - t0) * i / N; const y = Y(s2fPrice(s2fAt(t)) * 3); i ? g.lineTo(X(t), y) : g.moveTo(X(t), y); }
  for (let i = N; i >= 0; i--) { const t = t0 + (t1 - t0) * i / N; g.lineTo(X(t), Y(s2fPrice(s2fAt(t)) / 3)); }
  g.closePath(); g.fillStyle = c.amb; g.globalAlpha = .12; g.fill(); g.globalAlpha = 1;
  model(1); g.strokeStyle = c.amb; g.lineWidth = 2; g.stroke();
  // precio
  g.beginPath(); serie.forEach((p, i) => i ? g.lineTo(X(p.t), Y(p.close)) : g.moveTo(X(p.t), Y(p.close)));
  const lp = btcPrecio(); if (lp) g.lineTo(X(Date.now()), Y(lp));
  g.strokeStyle = c.baby ? '#2a1d33' : '#ffffff'; g.lineWidth = 1.5; g.stroke();
  if (lp) {
    const x = X(Date.now()), y = Y(lp);
    g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fillStyle = '#ff9900'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
    const mp = s2fPrice(s2fAt(Date.now()));
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, Y(mp)); g.strokeStyle = '#ff5a36'; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]);
  }
  g.restore();
  if (S.s2fHover != null) { const t = t0 + (t1 - t0) * S.s2fHover; g.save(); g.strokeStyle = c.main; g.globalAlpha = .55; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(t), padT); g.lineTo(X(t), H - padB); if (S.s2fHoverY != null) { g.moveTo(padL, S.s2fHoverY); g.lineTo(W - padR, S.s2fHoverY); } g.stroke(); g.restore(); }
  cv._geo = { t0, t1, padL, pw: W - padL - padR, serie };
}
function renderS2F() {
  const p = btcPrecio(); if (!p) return;
  const now = Date.now(), sf = s2fAt(now), mp = s2fPrice(sf), dev = (p / mp - 1) * 100;
  const next = HALVINGS.find(h => h[0] > now);
  $('#s2f-lectura').innerHTML = 'BTC <b>' + usd(p) + '</b> · modelo S2F <b style="color:var(--ambar)">' + usd(mp) + '</b> · desviación <b class="' + cls(dev) + '">' + pct(dev) + '</b> · ratio S2F <b>' + num(sf, 1) + '</b>'
    + ' · ' + (dev < -50 ? 'muy por debajo del modelo (históricamente zona de acumulación)' : dev < 0 ? 'por debajo del modelo' : dev < 100 ? 'por encima del modelo' : 'muy por encima del modelo');
  $('#s2f-leyenda').innerHTML = '<span><i style="background:var(--ambar)"></i>Modelo S2F</span><span><i style="background:' + (body.dataset.theme === 'baby' ? '#2a1d33' : '#fff') + '"></i>Precio BTC</span><span><i style="background:var(--ambar);opacity:.25"></i>Banda modelo ×3 / ÷3</span>';
  const tiles = [
    ['Ratio Stock-to-Flow', num(sf, 1), 'stock ' + num(btcSupply(now) / 1e6, 2) + ' M BTC ÷ flujo ' + num(btcFlow(now) / 1000, 0) + ' K BTC/año', true],
    ['Precio modelo S2F', usd(mp), 'e^−1.84 × S2F^3.3'],
    ['Precio spot', usd(p), 'desviación ' + pct(dev)],
    ['Stock / 21 M', num(btcSupply(now) / 21e6 * 100, 1) + '%', 'BTC ya emitidos (estimado por bloques)'],
    ['Próximo halving', next ? new Date(next[0]).toISOString().slice(0, 7) : '–', next ? 'en ~' + Math.round((next[0] - now) / DIA) + ' días · recompensa → ' + next[1] + ' BTC' : '']
  ];
  $('#s2f-tiles').innerHTML = tiles.map(t => '<div class="tile' + (t[3] ? ' dest' : '') + '"><div class="k">' + t[0] + '</div><div class="v">' + esc(t[1]) + '</div><div class="s">' + esc(t[2]) + '</div></div>').join('');
  drawS2F();
}
function bindS2FHover() {
  const cv = $('#s2f-canvas'), tip = $('#s2f-tip');
  cv.addEventListener('mousemove', e => {
    const geo = cv._geo; if (!geo) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, f = (x - geo.padL) / geo.pw;
    if (f < 0 || f > 1) { tip.hidden = true; S.s2fHover = null; drawS2F(); return; }
    S.s2fHover = f; S.s2fHoverY = e.clientY - r.top; const t = geo.t0 + (geo.t1 - geo.t0) * f;
    let best = null; geo.serie.forEach(p => { if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p; });
    const mp = s2fPrice(s2fAt(t));
    let txt = new Date(t).toISOString().slice(0, 10) + ' · modelo ' + usd(mp) + ' · S2F ' + num(s2fAt(t), 1);
    if (best && Math.abs(best.t - t) < 10 * DIA && t <= Date.now()) txt += ' · BTC ' + usd(best.close);
    tip.textContent = txt; tip.hidden = false;
    tip.style.left = Math.min(x + 14, r.width - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY - r.top + 14) + 'px';
    drawS2F();
  });
  cv.addEventListener('mouseleave', () => { tip.hidden = true; S.s2fHover = null; drawS2F(); });
}

/* ---------------- Sentimiento ---------------- */
S.fngHist = null;
async function loadFngHist() {
  try {
    const d = await getJSON('https://api.alternative.me/fng/?limit=90');
    if (d && Array.isArray(d.data)) { S.fngHist = d.data.map(x => ({ t: +x.timestamp * 1000, v: +x.value })).sort((a, b) => a.t - b.t); LS.set('ms31b.fnghist', S.fngHist); }
  } catch (e) { S.fngHist = LS.get('ms31b.fnghist', null); }
}
function fngLabel(v) { return v <= 25 ? 'Miedo extremo' : v <= 45 ? 'Miedo' : v < 55 ? 'Neutral' : v < 75 ? 'Codicia' : 'Codicia extrema'; }
function fngColor(v) { return v <= 25 ? '#e5534b' : v <= 45 ? '#ee8236' : v < 55 ? '#e2cf4a' : v < 75 ? '#8cc63f' : '#26a65b'; }
function drawGauge() {
  const cv = $('#gauge'); if (!cv || body.dataset.view !== 'terminal' || S.tab !== 'sentimiento') return;
  const g = cv.getContext('2d'); const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
  const css = getComputedStyle(body);
  const main = css.getPropertyValue('--txt').trim() || '#e6e8ee';
  const cx = W / 2, cy = H - 22, R = 148;
  const segs = [[0, 25, '#e5534b'], [25, 45, '#ee8236'], [45, 55, '#e2cf4a'], [55, 75, '#8cc63f'], [75, 100, '#26a65b']];
  segs.forEach(([a, b, col]) => {
    g.beginPath();
    g.arc(cx, cy, R, Math.PI + a / 100 * Math.PI, Math.PI + b / 100 * Math.PI);
    g.strokeStyle = col; g.lineWidth = 24; g.stroke();
  });
  const v = S.fng != null ? S.fng : 50;
  const ang = Math.PI + v / 100 * Math.PI;
  // Needle drawn cleanly; readout sits in .gauge-pill above canvas
  g.beginPath();
  g.moveTo(cx, cy);
  g.lineTo(cx + Math.cos(ang) * (R - 18), cy + Math.sin(ang) * (R - 18));
  g.strokeStyle = main; g.lineWidth = 4; g.lineCap = 'round'; g.stroke();
  g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fillStyle = main; g.fill();
  // Update glass readout pill
  const pv = $('#gp-val'), pl = $('#gp-lbl');
  if (pv) pv.textContent = String(v);
  if (pl) { pl.textContent = fngLabel(v); pl.style.color = fngColor(v); }
}
function drawFngHist() {
  const cv = $('#fng-canvas'); if (!cv || body.dataset.view !== 'terminal' || S.tab !== 'sentimiento') return;
  const c = prepCanvas(cv); if (!c) return;
  const { g, W, H } = c;
  const h = S.fngHist; if (!h || !h.length) { g.fillStyle = c.txt; g.font = '12px sans-serif'; g.fillText('Histórico de Fear & Greed no disponible (snapshot).', 14, 24); return; }
  const padL = 36, padR = 62, padT = 10, padB = 22;
  const t0 = h[0].t, t1 = h[h.length - 1].t;
  const X = t => padL + (t - t0) / ((t1 - t0) || 1) * (W - padL - padR);
  const Y = v => padT + (1 - v / 100) * (H - padT - padB);
  g.font = '11px "IBM Plex Mono", monospace';
  [[25, '#e5534b'], [50, '#e2cf4a'], [75, '#26a65b']].forEach(([v]) => { g.strokeStyle = c.grid; g.beginPath(); g.moveTo(padL, Y(v)); g.lineTo(W - padR, Y(v)); g.stroke(); });
  [0, 25, 50, 75, 100].forEach(v => { g.fillStyle = c.txt; g.textAlign = 'right'; g.fillText(String(v), padL - 6, Y(v) + 4); });
  const bw = Math.max(2, (W - padL - padR) / h.length - 1);
  h.forEach(p => { g.fillStyle = fngColor(p.v); g.globalAlpha = .8; g.fillRect(X(p.t) - bw / 2, Y(p.v), bw, Y(0) - Y(p.v)); }); g.globalAlpha = 1;
  // BTC
  const serie = btcSerie().filter(p => p.t >= t0 - DIA && p.t <= t1 + DIA);
  if (serie.length > 1) {
    const ps = serie.map(p => p.close), lo = Math.min(...ps), hi = Math.max(...ps);
    const YB = v => padT + (1 - (v - lo) / ((hi - lo) || 1)) * (H - padT - padB);
    g.beginPath(); serie.forEach((p, i) => i ? g.lineTo(X(p.t), YB(p.close)) : g.moveTo(X(p.t), YB(p.close)));
    g.strokeStyle = c.baby ? '#2a1d33' : '#ffffff'; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = c.txt; g.textAlign = 'left'; g.fillText(usd(hi), W - padR + 6, padT + 10); g.fillText(usd(lo), W - padR + 6, H - padB);
  }
  g.fillStyle = c.txt; g.textAlign = 'center';
  [0, .25, .5, .75, 1].forEach(f => { const t = t0 + (t1 - t0) * f; g.fillText(new Date(t).toISOString().slice(5, 10), X(t), H - 6); });
}
function cyclePhase() {
  const st = rainbowEstado(); const q = statsBTC(); const f = S.fng;
  if (!st) return ['–', ''];
  const mayer = q ? q.precio / q.sma200 : null;
  if (st.banda === 0) return ['Capitulación / suelo', 'Rainbow en Fire Sale' + (f != null && f <= 25 ? ' + miedo extremo' : '') + (mayer && mayer < 0.8 ? ' + Mayer < 0.8' : '') + ': históricamente fase final de mercados bajistas.'];
  if (st.banda <= 2) return ['Acumulación', 'Rainbow en bandas bajas: fase en la que históricamente se construyen suelos.'];
  if (st.banda <= 4) return [q && q.mom30 > 0 ? 'Recuperación' : 'Rango / consolidación', 'Rainbow en zona media' + (q ? ', momentum 30 d ' + pct(q.mom30) : '') + '.'];
  if (st.banda <= 6) return ['Expansión', 'Rainbow en bandas altas: fase alcista avanzada.'];
  return ['Euforia / techo', 'Rainbow en bandas extremas: históricamente cerca de techos de ciclo.'];
}
function renderSentiment() {
  const h = S.fngHist || [];
  const ago = d => { if (!h.length) return null; const target = h[h.length - 1].t - d * DIA; let best = h[0]; h.forEach(p => { if (Math.abs(p.t - target) < Math.abs(best.t - target)) best = p; }); return best.v; };
  const cur = S.fng;
  if ($('#gauge-hist')) $('#gauge-hist').innerHTML = [['Hoy', cur], ['Ayer', ago(1)], ['Hace 7 d', ago(7)], ['Hace 30 d', ago(30)]].map(([k, v]) => '<div class="tile"><div class="k">' + k + '</div><div class="v" style="color:' + (v != null ? fngColor(v) : 'inherit') + '">' + (v != null ? v : '–') + '</div><div class="s">' + (v != null ? fngLabel(v) : '') + '</div></div>').join('');
  const last30 = h.slice(-30).map(p => p.v);
  const avg30 = last30.length ? last30.reduce((a, b) => a + b, 0) / last30.length : null;
  const fearDays = last30.filter(v => v <= 25).length;
  const q = statsBTC(); const st = rainbowEstado();
  const mom = S.coins.map(id => S.markets[id]).filter(m => m && m.d7 != null);
  const upN = mom.filter(m => m.d7 > 0).length;
  const cards = [
    ['Media 30 d', avg30 != null ? num(avg30, 0) : '–', avg30 != null ? fngLabel(avg30) : ''],
    ['Días en miedo extremo', last30.length ? fearDays + ' / ' + last30.length : '–', 'últimos 30 días con F&G ≤ 25'],
    ['Amplitud 7 d', mom.length ? upN + ' / ' + mom.length : '–', 'monedas de tu lista en verde en 7 días'],
    ['Momentum BTC 30 d', q ? pct(q.mom30) : '–', q ? 'volatilidad 30 d ' + num(q.vol30, 0) + '% anualizada' : ''],
    ['Rainbow BTC', st ? st.nombre : '–', st ? 'banda ' + (st.banda + 1) + '/9' : ''],
    ['MVRV', S.snap.mvrv ? num(S.snap.mvrv.valor) : '–', S.snap.mvrv ? 'snapshot ' + S.snap.mvrv.fecha : '']
  ];
  $('#sent-tiles').innerHTML = cards.map(c => '<div class="tile"><div class="k">' + c[0] + '</div><div class="v">' + esc(c[1]) + '</div><div class="s">' + esc(c[2]) + '</div></div>').join('');
  const [fase, desc] = cyclePhase();
  $('#fase').innerHTML = '<div class="k">FASE DEL CICLO (lectura mecánica)</div><b class="f">' + esc(fase) + '</b><div>' + esc(desc) + '</div><div class="disc nota" style="margin-top:6px">Valoración cuantitativa — No es asesoría financiera.</div>';
  drawGauge(); drawFngHist();
}

/* ---------------- render global ---------------- */
function renderAll() {
  renderCoins(); renderScorecard(); renderRainbow(); renderS2F(); renderSentiment(); renderQuant(); renderEstado(); renderPose(); drawAllCharts();
  if (window.MS32_PRESTAMO) window.MS32_PRESTAMO.render();
}

/* ---------------- init ---------------- */
function bindUI() {
  $('#btn-tema').onclick = () => { toggleTheme(); drawAllCharts(); renderS2F(); };
  $('#btn-replay').onclick = () => { if (S.view !== 'landing') goLanding(true); else reveal(); };
    $('#btn-inicio').onclick = () => goLanding(true);
  $('#btn-entrar').onclick = () => enterTerminal('monedas');
  $('#bezos-hit').onclick = () => goLanding(true);
  $$('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
  $$('.modulo').forEach(m => {
    m.addEventListener('mouseenter', () => { S.hoverPose = 'pensando'; m.classList.add('previa'); renderPose(); });
    m.addEventListener('mouseleave', () => { S.hoverPose = null; m.classList.remove('previa'); renderPose(); });
    m.addEventListener('focus', () => { S.hoverPose = 'pensando'; renderPose(); });
    m.addEventListener('blur', () => { S.hoverPose = null; renderPose(); });
  });
  $('#form-coin').addEventListener('submit', e => { e.preventDefault(); const v = $('#in-coin').value; $('#in-coin').value = ''; addCoin(v); });
  $$('.quick-add').forEach(b => { b.onclick = () => addCoin(b.dataset.add); });
  const chipBar = $('#coin-chips-bar');
  if (chipBar) chipBar.addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { removeCoin(rm.dataset.rm); return; }
    const sel = e.target.closest('[data-sel]');
    if (sel) selectCoin(sel.dataset.sel);
  });
  $('#btn-reset-coins').onclick = () => { S.coins = DEFAULT_COINS.slice(); S.sel = null; LS.set('ms31b.coins', S.coins); loadMarkets().then(() => { renderAll(); coinsMsg('Lista restaurada: BTC, SOL, MOBY.'); }); Promise.all(S.coins.map(loadHist)).then(renderAll); };
  $('#coins-body').addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]');
    const tr = e.target.closest('tr');
    if (rm && e.target === rm) { removeCoin(rm.dataset.rm); return; }
    if (rm) selectCoin(rm.dataset.rm);
  });
  $('#chart-chips').addEventListener('click', e => { const b = e.target.closest('[data-sel]'); if (b) selectCoin(b.dataset.sel); });
  $('#chart-rango').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { S.rango = +b.dataset.d; ZOOM.coin = { a: 0, b: 1 }; drawCoinChart(); refreshZoomUI(); } });
  addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; applyTilt(); }, { passive: true });
  addEventListener('resize', () => { placeBezos(); applyTilt(); drawAllCharts(); fitTicker(); });
  addEventListener('wheel', e => { if (S.view === 'landing' && e.deltaY > 12) enterTerminal(LS.get('ms31b.tab', 'monedas')); }, { passive: true });
  let touchY = null;
  addEventListener('touchstart', e => { touchY = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchmove', e => { if (S.view === 'landing' && touchY != null && touchY - e.touches[0].clientY > 40) { touchY = null; enterTerminal('monedas'); } }, { passive: true });
  addEventListener('keydown', e => {
    if (/input|textarea/i.test(e.target.tagName)) return;
    const map = { F1: 'inicio', F2: 'monedas', F3: 'arcoiris', F4: 's2f', F5: 'sentimiento', F6: 'quant', F7: 'prestamo' };
    if (map[e.key]) { e.preventDefault(); go(map[e.key]); }
    else if (e.key === 'Escape' && S.view === 'terminal') goLanding(true);
  });
  bindRainbowHover(); bindCoinHover(); bindS2FHover();
  installZoomUI();
  bindZoom($('#arco-canvas'), () => 'rainbow', drawRainbow, () => $('#arco-canvas')._geo);
  bindZoom($('#s2f-canvas'), () => 's2f', drawS2F, () => $('#s2f-canvas')._geo);
  window.MS32_ZOOM_BIND = () => bindZoom($('#pr-canvas'), () => ($('#pr-view-mode button.on') || {}).dataset ? $('#pr-view-mode button.on').dataset.view : 'scatter', () => { window.MS32_PRESTAMO && MS32_PRESTAMO.draw(); if (window.MS32_ZOOM) MS32_ZOOM.refreshUI(); }, () => $('#pr-canvas')._zoomGeo);
  bindZoom($('#coin-canvas'), () => 'coin', drawCoinChart, () => { const cv = $('#coin-canvas'); return cv._pts ? { padL: 70, pw: cv.clientWidth - 82 } : null; });
  const reloj = () => { $('#reloj').textContent = new Date().toLocaleString(window.MS31_I18N && MS31_I18N.lang === 'en' ? 'en-US' : 'es-EC', { timeZone: 'America/Guayaquil', weekday: 'short', hour: '2-digit', minute: '2-digit' }) + ' · Guayaquil'; };
  reloj(); setInterval(reloj, 20000);
  addEventListener('ms31:lang', () => { updateLogo(); reloj(); renderAll(); setTimeout(fitTicker, 30); });
}
async function refresh() {
  await Promise.all([loadMarkets(), loadFng(), loadHash(), loadCoinbase(), loadFngHist()]);
  for (const id of S.coins) await loadHist(id);
  renderAll();
}

/* ---------------- mirada 3x3: mezcla bilineal continua ---------------- */
const GAZE_DIRS = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'];
const GAZE_GRID = [['tl', 't', 'tr'], ['l', 'c', 'r'], ['bl', 'b', 'br']];
const gazeState = { ready: false, cur: null, imgs: {}, bmps: {}, gx: 0, gy: 0, tx: 0, ty: 0, weights: null, drawn: '' };
const gazeCanvas = $('#gaze-canvas');
const gazeCtx = gazeCanvas ? gazeCanvas.getContext('2d') : null;
async function loadGaze() {
  try {
    if (location.protocol !== 'file:') {
      const m = await getJSON('assets/gaze.json', 4000);
      if (!m || !m.ready) return;
    }
    await Promise.all(GAZE_DIRS.map(async d => {
      const im = new Image();
      im.alt = ''; im.decoding = 'async'; im.fetchPriority = 'high';
      im.src = 'assets/gaze-' + d + '.png';
      try { await im.decode(); gazeState.imgs[d] = im; } catch (e) { /* sprite ausente */ }
    }));
    if (GAZE_DIRS.every(d => gazeState.imgs[d]) && gazeCtx) {
      // bitmaps pre-decodificados: dibujar es inmediato
      if (window.createImageBitmap) {
        await Promise.all(GAZE_DIRS.map(async d => { try { gazeState.bmps[d] = await createImageBitmap(gazeState.imgs[d]); } catch (e) {} }));
      }
      gazeState.ready = true; body.classList.add('gaze-ready');
      gazeSize(); gazeDraw(true);
    }
  } catch (e) { /* sin sprites: se queda bezos-original.png */ }
}
function gazeSize() {
  if (!gazeCanvas) return;
  const r = gazeCanvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (gazeCanvas.width !== w || gazeCanvas.height !== h) { gazeCanvas.width = w; gazeCanvas.height = h; gazeState.drawn = ''; }
}
// pesos bilineales de las 4 celdas vecinas para (gx, gy) en [-1,1]^2
function gazeWeights(gx, gy) {
  const u = clamp(gx, -1, 1) + 1, v = clamp(gy, -1, 1) + 1; // [0..2]
  const x0 = Math.min(1, Math.floor(u)), y0 = Math.min(1, Math.floor(v));
  const fx = u - x0, fy = v - y0;
  return [
    [GAZE_GRID[y0][x0], (1 - fx) * (1 - fy)],
    [GAZE_GRID[y0][x0 + 1], fx * (1 - fy)],
    [GAZE_GRID[y0 + 1][x0], (1 - fx) * fy],
    [GAZE_GRID[y0 + 1][x0 + 1], fx * fy],
  ];
}
// Pose única y nítida (sin mezcla alfa entre sprites: eso producía doble cara).
// Cada eje usa 3 zonas con histéresis: para salir de la zona actual hay que cruzar el borde + margen.
const GAZE_EDGE = 1 / 3, GAZE_HYST = 0.09;
function gazeAxisZone(v, cur) {
  // cur: -1, 0, 1
  if (cur === 0) {
    if (v < -GAZE_EDGE - GAZE_HYST) return -1;
    if (v > GAZE_EDGE + GAZE_HYST) return 1;
    return 0;
  }
  if (cur < 0) {
    if (v > GAZE_EDGE + GAZE_HYST) return 1;
    if (v > -GAZE_EDGE + GAZE_HYST) return 0;
    return -1;
  }
  if (v < -GAZE_EDGE - GAZE_HYST) return -1;
  if (v < GAZE_EDGE - GAZE_HYST) return 0;
  return 1;
}
function gazeDraw(force) {
  if (!gazeState.ready || !gazeCtx) return;
  gazeSize();
  const zx = gazeAxisZone(gazeState.gx, gazeState.zx || 0);
  const zy = gazeAxisZone(gazeState.gy, gazeState.zy || 0);
  gazeState.zx = zx; gazeState.zy = zy;
  const d = GAZE_GRID[zy + 1][zx + 1];
  const key = d + '@' + gazeCanvas.width;
  if (!force && key === gazeState.drawn) return;
  gazeState.drawn = key;
  const ctx = gazeCtx, W = gazeCanvas.width, H = gazeCanvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(gazeState.bmps[d] || gazeState.imgs[d], 0, 0, W, H);
  gazeState.cur = d;
  body.dataset.gaze = d;
  body.dataset.gazeMix = d + '=1.000';
}
function gazeFrame(dt) {
  const [tx, ty] = gazeTarget();
  gazeState.tx = tx; gazeState.ty = ty;
  // lerp ~0.12 por frame a 60fps, independiente de la tasa de refresco
  const k = REDUCED ? 1 : 1 - Math.pow(1 - 0.12, (dt || 1 / 60) * 60);
  gazeState.gx += (tx - gazeState.gx) * k;
  gazeState.gy += (ty - gazeState.gy) * k;
  if (Math.abs(tx - gazeState.gx) < 0.0004) gazeState.gx = tx;
  if (Math.abs(ty - gazeState.gy) < 0.0004) gazeState.gy = ty;
  const gx = gazeState.gx, gy = gazeState.gy;
  const amp = S.view === 'landing' ? 1 : 0.55;
  // micro-parallax 3D continuo
  const ry = S.view === 'landing' ? 4.5 : 11, rx = S.view === 'landing' ? 2.6 : 5;
  tilt.style.transform = 'perspective(900px) rotateY(' + (gx * ry * amp).toFixed(2) + 'deg) rotateX(' + (-gy * rx * amp).toFixed(2) + 'deg) translateX(' + (gx * (S.view === 'landing' ? 5 : 12) * amp).toFixed(1) + 'px) translateY(' + (gy * 3 * amp).toFixed(1) + 'px)';
  if (S.view === 'landing') gazeDraw(false);
}
function gazeKick() { /* el bucle rAF recoge el objetivo en el próximo frame */ }
function updateGaze() { gazeDraw(true); }
function gazeDir(dx, dy) {
  const col = dx < -0.33 ? 0 : dx > 0.33 ? 2 : 1;
  const row = dy < -0.33 ? 0 : dy > 0.33 ? 2 : 1;
  return GAZE_DIRS[row * 3 + col];
}

async function init() {
  setTheme(LS.get('ms31.theme', 'bloomberg'));
  updateLogo();
  bindUI();
  placeBezos(); applyTilt(); startIdle();
  reveal();
  loadGaze();
  await loadSnapshot();
  S.coins.forEach(id => { const f = S.snap.monedas && S.snap.monedas[id]; if (f && !S.markets[id]) S.markets[id] = Object.assign({ id, live: false }, f); });
  if (S.fng == null) S.fng = S.snap.fng;
  if (!S.hashEH) S.hashEH = S.snap.hashrate_ehs;
  renderAll();
  await refresh();
  setInterval(refresh, 120000);
  window.MS32_ZOOM = { state: ZOOM, refreshUI: refreshZoomUI };
  window.MS32_API = {
    btcSerie,
    modelo: () => S.snap.modelo,
    trendLog,
    bandaDe,
    BANDAS,
    btcPrecio,
    rainbowEstado,
    s2fAt,
    s2fPrice,
    statsBTC,
    hash30: () => S.hashEH,
    hash60: () => S.hash60EH || S.hashEH,
    mvrv: () => S.snap && S.snap.mvrv,
    currentTab: () => S.tab
  };
  if (window.MS32_PRESTAMO) window.MS32_PRESTAMO.init();
  if (window.MS32_QUANT3D) window.MS32_QUANT3D.init();
  window.MS31 = { S, rainbowEstado, valorar, go, s2fAt, s2fPrice, gazeState, gazeWeights, gazeTarget };
}
/* ---------------- v3.2.1: emojis de ánimo flotantes (solo Baby Bloomberg dentro de la terminal) ---------------- */
const MOOD_EMOJIS = {
  bear: ['🐻', '📉', '🧸', '😭'],
  bull: ['🐂', '🚀', '🤑', '✨'],
  neutral: ['🍼', '🧸', '📊', '✨'],
};
// carriles en los márgenes exteriores (y el canal central entre columnas cuando existe)
const MOOD_LANES = [
  { side: 'left', px: 2 }, { side: 'right', px: 3 }, { side: 'left', px: 4 }, { side: 'right', px: 1 },
  { side: 'left', px: 1 }, { side: 'right', px: 5 }, { side: 'left', px: 3 }, { side: 'right', px: 2 },
];
let moodKey = '';
function moodActual() {
  const st = (typeof rainbowEstado === 'function') ? rainbowEstado() : null;
  const f = S.fng;
  if ((st && st.fire) || (f != null && f <= 35)) return 'bear';
  if (f != null && f >= 60) return 'bull';
  if (st && st.banda >= 6) return 'bull';
  return 'neutral';
}
function updateMoodEmojis() {
  const layer = document.getElementById('mood-emojis');
  if (!layer) return;
  const active = document.body.dataset.theme === 'baby' && document.body.dataset.view === 'terminal';
  if (!active) {
    if (layer.childNodes.length) layer.replaceChildren();
    layer.removeAttribute('data-mood'); moodKey = '';
    return;
  }
  const mood = moodActual();
  const key = mood + '@' + innerWidth;
  if (key === moodKey && layer.childNodes.length) return;
  moodKey = key;
  layer.dataset.mood = mood;
  const set = MOOD_EMOJIS[mood];
  const frag = document.createDocumentFragment();
  MOOD_LANES.forEach((lane, i) => {
    const s = document.createElement('span');
    s.textContent = set[i % set.length];
    const size = 22 + (i % 3) * 4;
    s.style.setProperty('--fs', size + 'px');
    s.style.setProperty('--dur', (16 + (i * 2.3) % 9).toFixed(1) + 's');
    s.style.setProperty('--delay', (-(i * 2.7) % 16).toFixed(1) + 's');
    s.style.setProperty('--op', (0.28 + (i % 4) * 0.05).toFixed(2));
    s.style.setProperty('--dx', ((i % 2 ? -1 : 1) * (6 + (i % 3) * 4)) + 'px');
    s.style.setProperty('--top', (12 + (i * 9) % 70) + '%');
    if (lane.side === 'center') {
      if (innerWidth < 1240) return; // sin canal central visible
      s.style.left = 'calc(50% - ' + Math.round(size / 2) + 'px)';
    } else if (lane.side === 'left') {
      s.style.left = lane.px + 'px';
    } else {
      s.style.right = lane.px + 'px';
    }
    frag.appendChild(s);
  });
  layer.replaceChildren(frag);
}
(() => {
  new MutationObserver(updateMoodEmojis).observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-view'] });
  addEventListener('resize', () => { moodKey = ''; updateMoodEmojis(); });
  setInterval(updateMoodEmojis, 4000); // sigue el ánimo cuando llegan datos nuevos (F&G / Rainbow)
  updateMoodEmojis();
})();

init();
})();
