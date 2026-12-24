/* Monitor de la Situación v3.2 — 06 Borrow Lab (Backtest semanal 2011-2026 + Plano Cartesiano) */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const DIA = 86400000;

const ST = {
  amount: 10000,
  tea: 15,
  term: 24,
  mode: 'bullet',    // 'bullet' | 'amort'
  view: 'scatter',   // 'scatter' | 'timeline'
  hoverIdx: -1,
  points: [],
  bound: false,
  pulseT: 0,
  raf: 0
};

function lang() { return (window.MS31_I18N && window.MS31_I18N.lang === 'en') ? 'en' : 'es'; }
function T(es, en) { return lang() === 'en' ? en : es; }
function usd(v, d = 0) {
  if (v == null || !isFinite(v)) return '–';
  const s = v < 0 ? '−$' : '$';
  return s + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function signedUsd(v) {
  if (v == null || !isFinite(v)) return '–';
  const s = v >= 0 ? '+$' : '−$';
  return s + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
}
function signedPct(v, d = 0) {
  if (v == null || !isFinite(v)) return '–';
  return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) + '%';
}

function loanFactor(teaPct, months, mode) {
  const r = teaPct / 100;
  if (mode === 'amort') {
    const rm = Math.pow(1 + r, 1 / 12) - 1;
    if (rm <= 0) return { factor: 1, monthlyPer1: 1 / months };
    const pmt1 = rm / (1 - Math.pow(1 + rm, -months));
    return { factor: pmt1 * months, monthlyPer1: pmt1 };
  }
  const f = Math.pow(1 + r, months / 12);
  return { factor: f, monthlyPer1: 0 };
}

function interpPrice(series, targetT) {
  if (!series.length) return null;
  if (targetT < series[0].t || targetT > series[series.length - 1].t) return null;
  let lo = 0, hi = series.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t <= targetT) lo = mid; else hi = mid;
  }
  const a = series[lo], b = series[hi];
  if (b.t === a.t) return a.close;
  const f = (targetT - a.t) / (b.t - a.t);
  return Math.pow(10, Math.log10(a.close) * (1 - f) + Math.log10(b.close) * f);
}

function valScore(price, t, api) {
  const m = api.modelo();
  const r = Math.log10(Math.max(price, 0.01)) - api.trendLog(t);
  const lo = m.residuos[0] - 0.14;
  const hi = m.residuos[7] + 0.14;
  return Math.max(0, Math.min(100, ((r - lo) / (hi - lo)) * 100));
}

function median(arr) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function countEpisodes(pts) {
  if (!pts.length) return 0;
  let ep = 1;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].t - pts[i - 1].t > 60 * DIA) ep++;
  }
  return ep;
}

function computeBacktest(months, teaPct, mode) {
  const api = window.MS32_API;
  if (!api) return { pts: [], factor: 1, monthlyPer1: 0 };
  const raw = api.btcSerie();
  if (raw.length < 30) return { pts: [], factor: 1, monthlyPer1: 0 };

  // Keep weekly cadence (~7d spacing) so recent daily points don't overweight
  const weekly = [];
  for (let i = 0; i < raw.length; i++) {
    if (!weekly.length || raw[i].t - weekly[weekly.length - 1].t >= 6 * DIA) weekly.push(raw[i]);
  }
  const { factor, monthlyPer1 } = loanFactor(teaPct, months, mode);
  const horizonMs = months * 30.4375 * DIA;
  const pts = [];

  for (let i = 0; i < weekly.length; i++) {
    const p0 = weekly[i];
    const tEnd = p0.t + horizonMs;
    const pExit = interpPrice(raw, tEnd);
    if (pExit == null) break;

    let minP = p0.close;
    for (let j = i; j < weekly.length && weekly[j].t <= tEnd; j++) {
      if (weekly[j].close < minP) minP = weekly[j].close;
    }
    const mult = pExit / p0.close;
    const deltaPct = (mult - factor) * 100;
    const band = api.bandaDe(p0.close, p0.t);
    const xVal = valScore(p0.close, p0.t, api);
    const ddPct = (minP / p0.close - 1) * 100;
    pts.push({
      t: p0.t,
      date: new Date(p0.t).toISOString().slice(0, 10),
      exitDate: new Date(tEnd).toISOString().slice(0, 10),
      p0: p0.close,
      p1: pExit,
      mult,
      deltaPct,
      win: mult > factor,
      band,
      xVal,
      ddPct
    });
  }
  return { pts, factor, monthlyPer1 };
}

function summarize(pts, amount, factor) {
  if (!pts.length) return { n: 0, ep: 0, winRate: null, medDeltaPct: null, medNet: null, worstNet: null, worstDD: null, medMult: null };
  const wins = pts.filter(p => p.win).length;
  const deltas = pts.map(p => p.deltaPct);
  const mults = pts.map(p => p.mult);
  const medDeltaPct = median(deltas);
  const worstDeltaPct = Math.min(...deltas);
  const worstDD = Math.min(...pts.map(p => p.ddPct));
  return {
    n: pts.length,
    ep: countEpisodes(pts),
    winRate: (wins / pts.length) * 100,
    medDeltaPct,
    medNet: amount * (medDeltaPct / 100),
    worstNet: amount * (worstDeltaPct / 100),
    worstDeltaPct,
    worstDD,
    medMult: median(mults)
  };
}

// Signed symlog transform for Y-axis so negative [-100..0] and large positive [+100..+3000] are both crystal clear
function symlog(v) { return Math.sign(v) * Math.log10(1 + Math.abs(v) / 60); }

function drawCartesian() {
  const cv = $('#pr-canvas');
  const api = window.MS32_API;
  if (!cv || !api || document.body.dataset.view !== 'terminal' || api.currentTab() !== 'prestamo') return;

  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const rect = cv.getBoundingClientRect();
  const W = Math.max(320, Math.round(rect.width));
  const H = Math.max(260, Math.round(rect.height || 370));
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  const isBaby = document.body.dataset.theme === 'baby';
  const css = getComputedStyle(document.body);
  const txtCol = css.getPropertyValue('--txt').trim() || '#e6e8ee';
  const tenueCol = css.getPropertyValue('--tenue').trim() || '#8b93a5';
  const ambCol = css.getPropertyValue('--ambar').trim() || '#ff9900';
  const gridCol = isBaby ? 'rgba(60,40,80,.10)' : 'rgba(255,255,255,.07)';

  const padL = 62, padR = 22, padT = 26, padB = 42;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const pts = ST.points;
  if (!pts.length) return;

  const yVals = pts.map(p => p.deltaPct);
  const yMinRaw = Math.min(-100, Math.min(...yVals));
  const yMaxRaw = Math.max(150, Math.max(...yVals));
  const sMin = symlog(yMinRaw * 1.08), sMax = symlog(yMaxRaw * 1.12);
  const Y = v => padT + (1 - (symlog(v) - sMin) / (sMax - sMin)) * plotH;

  const btcNow = api.btcPrecio() || 47000;
  const xTodayVal = valScore(btcNow, Date.now(), api);

  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const ZK = ST.view === 'scatter' ? 'scatter' : 'timeline';
  const ZZ = (window.MS32_ZOOM && window.MS32_ZOOM.state[ZK]) || { a: 0, b: 1 };
  const zOn = ZZ.a > 1e-6 || ZZ.b < 1 - 1e-6;
  const [zt0, zt1] = [t0 + ZZ.a * (t1 - t0), t0 + ZZ.b * (t1 - t0)];
  const X = p => ST.view === 'scatter'
    ? padL + (p.xVal / 100 - ZZ.a) / (ZZ.b - ZZ.a) * plotW
    : padL + ((p.t - zt0) / ((zt1 - zt0) || 1)) * plotW;
  cv._zoomGeo = { padL, pw: plotW };

  g.save(); g.beginPath(); g.rect(padL, 0, plotW, H); g.clip();
  // Shaded Strategic vs Risk zones (in scatter mode)
  if (ST.view === 'scatter') {
    const xStratEnd = padL + (0.25 - ZZ.a) / (ZZ.b - ZZ.a) * plotW;
    const xRiskStart = padL + (0.72 - ZZ.a) / (ZZ.b - ZZ.a) * plotW;
    g.fillStyle = isBaby ? 'rgba(18,122,68,.09)' : 'rgba(31,214,122,.08)';
    g.fillRect(padL, padT, xStratEnd - padL, plotH);
    g.fillStyle = isBaby ? 'rgba(196,35,72,.08)' : 'rgba(255,77,94,.08)';
    g.fillRect(xRiskStart, padT, padL + plotW - xRiskStart, plotH);

    g.font = '600 10.5px "IBM Plex Mono", monospace';
    g.textAlign = 'left';
    g.fillStyle = isBaby ? '#0f6b3a' : '#4ae89a';
    g.fillText(T('ZONA ESTRATÉGICA (B1–B2)', 'STRATEGIC ZONE (B1–B2)'), padL + 8, padT + 14);
    g.textAlign = 'right';
    g.fillStyle = isBaby ? '#b91c1c' : '#ff7b88';
    g.fillText(T('ZONA DE RIESGO / FOMO (B7–B9)', 'RISK / FOMO ZONE (B7–B9)'), padL + plotW - 8, padT + 14);
  }

  // Horizontal grid + Y ticks
  const yTicks = [-100, -50, 0, 50, 150, 500, 2000, 10000].filter(v => v >= yMinRaw * 1.05 && v <= yMaxRaw * 1.05);
  if (!yTicks.includes(0)) yTicks.push(0);
  g.font = '11px "IBM Plex Mono", monospace';
  yTicks.forEach(v => {
    const yy = Y(v);
    g.beginPath();
    if (v === 0) {
      g.setLineDash([6, 4]);
      g.strokeStyle = isBaby ? 'rgba(27,23,41,.65)' : 'rgba(255,255,255,.55)';
      g.lineWidth = 1.6;
    } else {
      g.setLineDash([]);
      g.strokeStyle = gridCol;
      g.lineWidth = 1;
    }
    g.moveTo(padL, yy); g.lineTo(padL + plotW, yy); g.stroke();
    g.setLineDash([]);
    g.textAlign = 'right';
    g.fillStyle = v === 0 ? txtCol : tenueCol;
    const lbl = v === 0 ? '0% BE' : (v > 0 ? '+' + v + '%' : v + '%');
    g.fillText(lbl, padL - 8, yy + 3.5);
  });

  // X ticks
  g.textAlign = 'center';
  g.fillStyle = tenueCol;
  if (ST.view === 'scatter') {
    for (let b = 1; b <= 9; b++) {
      const xx = padL + ((b - 0.5) / 9 - ZZ.a) / (ZZ.b - ZZ.a) * plotW;
      if (xx < padL - 1 || xx > padL + plotW + 1) continue;
      g.beginPath(); g.strokeStyle = gridCol; g.moveTo(xx, padT); g.lineTo(xx, padT + plotH); g.stroke();
      g.fillText('B' + b, xx, H - 20);
    }
    g.fillStyle = txtCol;
    g.font = '11px "IBM Plex Sans", sans-serif';
    g.fillText(T('Valoración Rainbow de entrada (B1 Fire Sale → B9 Burbuja máxima)', 'Rainbow Entry Valuation (B1 Fire Sale → B9 Max Bubble)'), padL + plotW / 2, H - 5);
  } else {
    const spanDays = (zt1 - zt0) / DIA;
    if (zOn && spanDays < 365 * 3) {
      const MES = lang() === 'en' ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'] : ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
      const d0 = new Date(zt0); let yr = d0.getUTCFullYear(), mo = d0.getUTCMonth();
      const stepM = spanDays > 400 ? 3 : spanDays > 150 ? 2 : 1;
      mo = Math.ceil(mo / stepM) * stepM; if (mo > 11) { mo = 0; yr++; }
      for (let i = 0; i < 80; i++) {
        const ty = Date.UTC(yr, mo, 1); if (ty > zt1) break;
        if (ty >= zt0) { const xx = padL + ((ty - zt0) / (zt1 - zt0)) * plotW; g.beginPath(); g.strokeStyle = gridCol; g.moveTo(xx, padT); g.lineTo(xx, padT + plotH); g.stroke(); g.fillText(MES[mo] + ' ' + String(yr).slice(2), xx, H - 20); }
        mo += stepM; if (mo > 11) { mo -= 12; yr++; }
      }
    } else
    for (let yr = 2012; yr <= 2026; yr += 2) {
      const ty = Date.UTC(yr, 0, 1);
      if (ty < t0 || ty > t1) continue;
      const xx = padL + ((ty - zt0) / ((zt1 - zt0) || 1)) * plotW;
      if (xx < padL - 1 || xx > padL + plotW + 1) continue;
      g.beginPath(); g.strokeStyle = gridCol; g.moveTo(xx, padT); g.lineTo(xx, padT + plotH); g.stroke();
      g.fillText(String(yr), xx, H - 20);
    }
    g.fillStyle = txtCol;
    g.font = '11px "IBM Plex Sans", sans-serif';
    g.fillText(T('Fecha semanal de entrada del préstamo (2011–2026)', 'Weekly Loan Entry Date (2011–2026)'), padL + plotW / 2, H - 5);
  }

  // Timeline connecting line (in timeline mode)
  if (ST.view === 'timeline') {
    g.beginPath();
    pts.forEach((p, i) => {
      const xx = X(p), yy = Y(p.deltaPct);
      if (i === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy);
    });
    g.strokeStyle = isBaby ? 'rgba(60,40,80,.22)' : 'rgba(255,255,255,.16)';
    g.lineWidth = 1.2;
    g.stroke();
  }

  // Plot every historical week as a glowing dot
  const screenPts = [];
  pts.forEach((p, i) => {
    const xx = X(p), yy = Y(p.deltaPct);
    screenPts.push([xx, yy, i]);
    const isHov = i === ST.hoverIdx;
    const col = p.win ? (isBaby ? '#128a4b' : '#1fd67a') : (isBaby ? '#b91c1c' : '#ff4d5e');
    g.beginPath();
    g.arc(xx, yy, isHov ? 6.5 : 3.2, 0, Math.PI * 2);
    g.fillStyle = col;
    g.globalAlpha = isHov ? 1 : (isBaby ? 0.78 : 0.72);
    g.fill();
    if (isHov) {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.stroke();
    }
  });
  g.globalAlpha = 1;
  cv._screenPts = screenPts;

  // Pulsing HOY / TODAY vertical marker (in scatter mode)
  if (ST.view === 'scatter') {
    const xToday = padL + (xTodayVal / 100 - ZZ.a) / (ZZ.b - ZZ.a) * plotW;
    const pulse = 0.55 + 0.45 * Math.sin(ST.pulseT * 3.2);
    g.save();
    g.strokeStyle = ambCol;
    g.lineWidth = 2.2;
    g.setLineDash([4, 3]);
    g.beginPath(); g.moveTo(xToday, padT); g.lineTo(xToday, padT + plotH); g.stroke();
    g.setLineDash([]);

    // Glow halo
    g.fillStyle = isBaby ? 'rgba(194,51,111,' + (0.15 * pulse).toFixed(2) + ')' : 'rgba(255,153,0,' + (0.22 * pulse).toFixed(2) + ')';
    g.fillRect(xToday - 6, padT, 12, plotH);

    // Callout badge
    const badge = T('HOY · BTC ', 'TODAY · BTC ') + usd(btcNow, 0);
    g.font = '700 11px "IBM Plex Mono", monospace';
    const bw = g.measureText(badge).width + 16;
    const bx = Math.min(Math.max(padL + 4, xToday - bw / 2), padL + plotW - bw - 4);
    const by = padT + 22;
    g.fillStyle = ambCol;
    g.beginPath();
    if (g.roundRect) g.roundRect(bx, by, bw, 20, 6); else g.rect(bx, by, bw, 20);
    g.fill();
    g.fillStyle = isBaby ? '#ffffff' : '#0a0b0f';
    g.textAlign = 'center';
    g.fillText(badge, bx + bw / 2, by + 13.5);
    g.restore();
  }
  g.restore(); // fin del clip del área de trazado (zoom)
}

function render() {
  const api = window.MS32_API;
  if (!api || !$('#prestamo')) return;

  const { pts, factor, monthlyPer1 } = computeBacktest(ST.term, ST.tea, ST.mode);
  ST.points = pts;

  const btcNow = api.btcPrecio() || 47000;
  const stNow = api.rainbowEstado();
  const bandToday = stNow ? stNow.banda : 0;
  const breakeven = btcNow * factor;
  const totalDebt = ST.amount * factor;
  const monthlyPmt = ST.mode === 'amort' ? ST.amount * monthlyPer1 : 0;

  // S2F context badge
  const sf = api.s2fAt(Date.now());
  const s2fP = api.s2fPrice(sf);
  const s2fRatioPct = (btcNow / s2fP) * 100;
  const badge = $('#pr-s2f-badge');
  if (badge) {
    badge.textContent = T(
      'Contexto S2F: BTC al ' + s2fRatioPct.toFixed(1) + '% del modelo · Banda hoy: B' + (bandToday + 1) + '/9',
      'S2F Context: BTC at ' + s2fRatioPct.toFixed(1) + '% of model · Today: Band ' + (bandToday + 1) + '/9'
    );
  }

  // Plane legend
  const winsAll = pts.filter(p => p.win).length;
  const leg = $('#pr-plane-legend');
  if (leg) {
    leg.innerHTML =
      '<span><i style="background:#1fd67a"></i>' + T('Superó el préstamo (' + winsAll + ' sem)', 'Beat loan cost (' + winsAll + ' wks)') + '</span>' +
      '<span><i style="background:#ff4d5e"></i>' + T('Bajo el préstamo (' + (pts.length - winsAll) + ' sem)', 'Below loan cost (' + (pts.length - winsAll) + ' wks)') + '</span>' +
      '<span><i style="background:var(--ambar)"></i>' + T('Equilibrio hoy: ' + usd(breakeven, 0) + ' (Deuda total ' + usd(totalDebt, 0) + ')', 'Breakeven today: ' + usd(breakeven, 0) + ' (Total debt ' + usd(totalDebt, 0) + ')') + '</span>' +
      (ST.mode === 'amort' ? '<span>' + T('Cuota mensual ≈ ', 'Monthly payment ≈ ') + '<b>' + usd(monthlyPmt, 0) + '/m</b></span>' : '');
  }

  // Side-by-side comparison: Today's Zone (B1-2) vs Tops (B7-9)
  const hoyPts = pts.filter(p => p.band <= 1);
  const topPts = pts.filter(p => p.band >= 6);
  const sHoy = summarize(hoyPts, ST.amount, factor);
  const sTop = summarize(topPts, ST.amount, factor);

  const cmp = $('#pr-compare');
  if (cmp) {
    const cardHTML = (cls, title, sub, s) =>
      '<div class="pr-card ' + cls + '">' +
        '<div class="pr-card-head"><h4>' + title + '</h4><span class="pr-card-sub num">' + sub + '</span></div>' +
        '<div class="pr-metrics">' +
          '<div class="pr-m"><div class="k">' + T('Win-Rate histórico', 'Historical Win-Rate') + '</div><div class="v num ' + (s.winRate >= 70 ? 'up' : 'dn') + '">' + (s.winRate != null ? s.winRate.toFixed(0) + '%' : '–') + '</div><div class="s num">' + s.n + ' ' + T('sem · ', 'wks · ') + s.ep + ' ' + T('episodios', 'episodes') + '</div></div>' +
          '<div class="pr-m"><div class="k">' + T('Neto mediano', 'Median Net P/L') + '</div><div class="v num ' + (s.medNet >= 0 ? 'up' : 'dn') + '">' + signedUsd(s.medNet) + '</div><div class="s num">' + signedPct(s.medDeltaPct, 0) + '</div></div>' +
          '<div class="pr-m"><div class="k">' + T('Peor caso', 'Worst Case') + '</div><div class="v num ' + (s.worstNet >= 0 ? 'up' : 'dn') + '">' + signedUsd(s.worstNet) + '</div><div class="s num">' + signedPct(s.worstDeltaPct, 0) + '</div></div>' +
          '<div class="pr-m"><div class="k">' + T('Peor caída en camino', 'Max Drawdown') + '</div><div class="v num dn">' + (s.worstDD != null ? s.worstDD.toFixed(0) + '%' : '–') + '</div><div class="s">' + T('mínimo intra-plazo', 'intra-term trough') + '</div></div>' +
          '<div class="pr-m"><div class="k">' + T('BTC equilibrio hoy', 'Today Breakeven') + '</div><div class="v num">' + usd(breakeven, 0) + '</div><div class="s num">' + signedPct((breakeven / btcNow - 1) * 100, 1) + ' ' + T('vs spot', 'vs spot') + '</div></div>' +
          '<div class="pr-m"><div class="k">' + T('Múltiplo mediano', 'Median Multiple') + '</div><div class="v num">' + (s.medMult != null ? s.medMult.toFixed(2) + '×' : '–') + '</div><div class="s num">' + T('deuda ', 'debt ') + factor.toFixed(2) + '×</div></div>' +
        '</div>' +
      '</div>';

    cmp.innerHTML =
      cardHTML('hoy',
        T('Entrar HOY · Zona Actual (Bandas 1–2)', 'Entering TODAY · Current Zone (Bands 1–2)'),
        T('BTC hoy en Banda ' + (bandToday + 1) + '/9 · ' + ST.term + 'm · TEA ' + ST.tea + '%', 'BTC today in Band ' + (bandToday + 1) + '/9 · ' + ST.term + 'm · ' + ST.tea + '% APR'),
        sHoy
      ) +
      cardHTML('top',
        T('Entrar en TECHOS · FOMO / Burbuja (Bandas 7–9)', 'Entering at TOPS · FOMO / Bubble (Bands 7–9)'),
        T('Comparación histórica · ' + ST.term + 'm · TEA ' + ST.tea + '%', 'Historical benchmark · ' + ST.term + 'm · ' + ST.tea + '% APR'),
        sTop
      );
  }

  // 9x4 Heatmap (9 Rainbow bands × 12, 24, 36, 48m)
  const horizons = [12, 24, 36, 48];
  const btByH = {};
  horizons.forEach(h => { btByH[h] = computeBacktest(h, ST.tea, ST.mode).pts; });

  const hm = $('#pr-heatmap');
  if (hm) {
    const bandas = api.BANDAS;
    let html = '<thead><tr><th>' + T('Banda Rainbow', 'Rainbow Band') + '</th>' +
      horizons.map(h => '<th class="r" style="text-align:center">' + h + 'm</th>').join('') + '</tr></thead><tbody>';
    for (let b = 0; b < 9; b++) {
      const isToday = b === bandToday;
      html += '<tr class="' + (isToday ? 'is-today' : '') + '"><td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:' + bandas[b][1] + ';margin-right:7px"></span><b>B' + (b + 1) + '</b> · ' + bandas[b][0] + (isToday ? ' <b style="color:var(--ambar)">◀ ' + T('HOY', 'TODAY') + '</b>' : '') + '</td>';
      horizons.forEach(h => {
        const sub = btByH[h].filter(p => p.band === b);
        if (!sub.length) { html += '<td class="hm-cell nota">–</td>'; return; }
        const wr = (sub.filter(p => p.win).length / sub.length) * 100;
        const mm = median(sub.map(p => p.mult));
        const bg = wr >= 85 ? 'rgba(31,214,122,.22)' : wr >= 60 ? 'rgba(226,207,74,.20)' : wr >= 35 ? 'rgba(238,130,54,.22)' : 'rgba(255,77,94,.24)';
        const col = wr >= 85 ? 'var(--verde)' : wr < 40 ? 'var(--rojo)' : 'var(--txt)';
        html += '<td class="hm-cell num" style="background:' + bg + ';color:' + col + '">' + wr.toFixed(0) + '%<span class="hm-sub">' + mm.toFixed(2) + '× · n=' + sub.length + '</span></td>';
      });
      html += '</tr>';
    }
    html += '</tbody>';
    hm.innerHTML = html;
  }

  // Honest Caveats
  const cav = $('#pr-caveats');
  if (cav) {
    cav.innerHTML =
      '<b>' + T('⚠ Simulación histórica cuantitativa — No es asesoría financiera.', '⚠ Quantitative historical simulation — Not financial advice.') + '</b> ' +
      T('Una deuda debe pagarse incluso si BTC cae.', 'A loan must still be repaid even if BTC drops.') +
      '<ul>' +
        '<li>' + T('<b>Muestra pequeña:</b> Bandas 1–2 históricas con horizonte cumplido son solo 6 episodios (4 en Banda 1, 2012–2016). El "100%" significa que ganó en los episodios pasados, no garantía futura.', '<b>Small sample:</b> Historical Bands 1–2 with completed horizons cover only 6 episodes (4 in Band 1, 2012–2016). "100%" means past episodes won, not a future guarantee.') + '</li>' +
        '<li>' + T('<b>Ciclos más maduros:</b> En el ciclo más reciente en Banda 2 (nov 2022–ene 2023), el múltiplo a 12m fue ~2.5× (muy por debajo de los ×20 de 2012–2013).', '<b>Maturing cycles:</b> In the most recent Band 2 cycle (Nov 2022–Jan 2023), the 12m multiple was ~2.5× (much lower than 2012–2013).') + '</li>' +
        '<li>' + T('<b>Riesgo de liquidación (margin call):</b> Si el préstamo usa BTC como colateral (ej. LTV 50%), caídas de ~25–30% pueden detonar llamadas de margen antes del vencimiento.', '<b>Margin-call risk:</b> If the loan is BTC-collateralized (e.g., 50% LTV), a ~25–30% intra-term drawdown can trigger forced liquidation.') + '</li>' +
        '<li>' + T('<b>S2F es solo contexto secundario:</b> Desde 2024 BTC cotiza muy debajo del modelo S2F; el clasificador principal aquí es el Rainbow Chart.', '<b>S2F is secondary context only:</b> Since 2024 BTC trades far below S2F; the primary valuation classifier here is the Rainbow Chart.') + '</li>' +
      '</ul>';
  }

  drawCartesian();
}

function bindEvents() {
  if (ST.bound) return;
  ST.bound = true;

  const amtRange = $('#pr-amount-range'), amtNum = $('#pr-amount');
  const teaRange = $('#pr-tea-range'), teaVal = $('#pr-tea-val');

  if (amtRange && amtNum) {
    amtRange.oninput = () => { ST.amount = Number(amtRange.value); amtNum.value = ST.amount; render(); window.dispatchEvent(new CustomEvent('ms32:loan')); };
    amtNum.oninput = () => { const v = Math.max(500, Number(amtNum.value) || 10000); ST.amount = v; amtRange.value = Math.min(100000, v); render(); window.dispatchEvent(new CustomEvent('ms32:loan')); };
  }
  if (teaRange && teaVal) {
    teaRange.oninput = () => { ST.tea = Number(teaRange.value); teaVal.textContent = ST.tea.toFixed(1) + '%'; render(); window.dispatchEvent(new CustomEvent('ms32:loan')); };
  }
  $$('#pr-term button').forEach(b => {
    b.onclick = () => {
      ST.term = Number(b.dataset.m);
      $$('#pr-term button').forEach(x => x.classList.toggle('on', x === b));
      render();
      window.dispatchEvent(new CustomEvent('ms32:loan'));
    };
  });
  $$('#pr-mode button').forEach(b => {
    b.onclick = () => {
      ST.mode = b.dataset.mode;
      $$('#pr-mode button').forEach(x => x.classList.toggle('on', x === b));
      render();
      window.dispatchEvent(new CustomEvent('ms32:loan'));
    };
  });
  window.MS32_ZOOM_BIND && window.MS32_ZOOM_BIND();
  $$('#pr-view-mode button').forEach(b => {
    b.onclick = () => {
      ST.view = b.dataset.view;
      $$('#pr-view-mode button').forEach(x => x.classList.toggle('on', x === b));
      drawCartesian();
    };
  });

  const cv = $('#pr-canvas'), tip = $('#pr-tip');
  if (cv && tip) {
    cv.addEventListener('mousemove', e => {
      const sp = cv._screenPts; if (!sp || !sp.length) return;
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      let best = -1, bestD = 18 * 18;
      for (let i = 0; i < sp.length; i++) {
        const dx = sp[i][0] - mx, dy = sp[i][1] - my;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD) { bestD = d2; best = sp[i][2]; }
      }
      if (best !== ST.hoverIdx) { ST.hoverIdx = best; drawCartesian(); }
      if (best >= 0) {
        const p = ST.points[best];
        const netUsd = ST.amount * (p.deltaPct / 100);
        tip.innerHTML = '<b>' + p.date + '</b> (B' + (p.band + 1) + ') · ' + usd(p.p0, 0) + ' → ' + usd(p.p1, 0) +
          ' · <b class="' + (p.win ? 'up' : 'dn') + '">' + signedPct(p.deltaPct, 1) + ' (' + signedUsd(netUsd) + ')</b>';
        tip.hidden = false;
        tip.style.left = Math.min(mx + 14, r.width - tip.offsetWidth - 8) + 'px';
        tip.style.top = Math.max(8, my - 34) + 'px';
      } else {
        tip.hidden = true;
      }
    });
    cv.addEventListener('mouseleave', () => { ST.hoverIdx = -1; tip.hidden = true; drawCartesian(); });
  }

  // Gentle pulse for HOY marker when tab is visible
  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const api = window.MS32_API;
    if (!document.hidden && api && document.body.dataset.view === 'terminal' && api.currentTab() === 'prestamo' && ST.view === 'scatter') {
      ST.pulseT += dt;
      drawCartesian();
    }
    ST.raf = requestAnimationFrame(tick);
  }
  ST.raf = requestAnimationFrame(tick);
}

window.MS32_PRESTAMO = {
  init() { bindEvents(); render(); },
  render,
  draw: drawCartesian,
  getParams() {
    const { factor } = loanFactor(ST.tea, ST.term, ST.mode);
    return { amount: ST.amount, tea: ST.tea, term: ST.term, mode: ST.mode, factor };
  }
};
})();
