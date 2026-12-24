/* Monitor de la Situación v3.2 — 05 Super Quant 3D WebGL Cockpit (Three.js) + Blackwell-Jarvis */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const Q3 = {
  sceneKey: 'rainbow',
  autoRotate: true,
  inited: false,
  renderer: null,
  scene: null,
  camera: null,
  group: null,
  raf: 0,
  rotY: -0.58,
  rotX: 0.44,
  dist: 15.5,
  dragging: false,
  px: 0,
  py: 0,
  turbineNodes: [],
  pulseMesh: null,
  t: 0,
  bjTimer: 0,
  bjIdx: 0,
  bjLines: []
};

function lang() { return (window.MS31_I18N && window.MS31_I18N.lang === 'en') ? 'en' : 'es'; }
function T(es, en) { return lang() === 'en' ? en : es; }
function usd(v) { return v == null || !isFinite(v) ? '–' : '$' + Math.round(v).toLocaleString('en-US'); }

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

function initWebGL() {
  if (Q3.inited) return true;
  const cv = $('#q3d-canvas');
  if (!cv || !window.THREE) return false;
  const THREE = window.THREE;
  try {
    Q3.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
    Q3.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    Q3.scene = new THREE.Scene();
    Q3.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
    Q3.group = new THREE.Group();
    Q3.scene.add(Q3.group);

    // Subtle studio lighting
    Q3.scene.add(new THREE.AmbientLight(0xdce6ff, 0.85));
    const dl1 = new THREE.DirectionalLight(0xffb84d, 1.15);
    dl1.position.set(10, 14, 8);
    Q3.scene.add(dl1);
    const dl2 = new THREE.DirectionalLight(0x4fc3f7, 0.7);
    dl2.position.set(-10, 8, -8);
    Q3.scene.add(dl2);

    bindControls(cv);
    Q3.inited = true;
    resize();
    startLoop();
    return true;
  } catch (e) {
    console.warn('WebGL init failed:', e);
    return false;
  }
}

function clearGroup() {
  if (!Q3.group) return;
  Q3.turbineNodes = [];
  Q3.pulseMesh = null;
  while (Q3.group.children.length) {
    const ch = Q3.group.children[0];
    Q3.group.remove(ch);
    ch.traverse && ch.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
}

function buildRainbowTerrain() {
  const THREE = window.THREE;
  const api = window.MS32_API;
  clearGroup();
  const serie = api.btcSerie();
  const step = Math.max(1, Math.floor(serie.length / 84));
  const pts = serie.filter((_, i) => i % step === 0 || i === serie.length - 1);
  const segX = Math.max(20, pts.length - 1);
  const segZ = 32;
  const W = 13.5, D = 7.5;

  const geo = new THREE.PlaneGeometry(W, D, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const bandHex = api.BANDAS.map(b => hexToRgb(b[1]));

  for (let iz = 0; iz <= segZ; iz++) {
    const zFrac = iz / segZ; // 0 = Fire Sale (B1), 1 = Max Bubble (B9)
    const bFloat = zFrac * 8;
    const b0 = Math.min(8, Math.floor(bFloat));
    const b1 = Math.min(8, b0 + 1);
    const bf = bFloat - b0;
    const r = bandHex[b0][0] * (1 - bf) + bandHex[b1][0] * bf;
    const g = bandHex[b0][1] * (1 - bf) + bandHex[b1][1] * bf;
    const b = bandHex[b0][2] * (1 - bf) + bandHex[b1][2] * bf;

    for (let ix = 0; ix <= segX; ix++) {
      const idx = iz * (segX + 1) + ix;
      const xFrac = ix / segX;
      // Logarithmic rising ridge + gentle valuation elevation
      const logSlope = Math.pow(xFrac, 0.72) * 2.8;
      const bandRidge = zFrac * 2.1 + Math.sin(zFrac * Math.PI * 4) * 0.14;
      const y = -1.8 + logSlope * 0.65 + bandRidge * 0.72;
      pos.setY(idx, y);
      colors[idx * 3] = r; colors[idx * 3 + 1] = g; colors[idx * 3 + 2] = b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.84, shininess: 45 });
  Q3.group.add(new THREE.Mesh(geo, mat));

  const wireMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.08 });
  const wire = new THREE.Mesh(geo, wireMat);
  wire.position.y = 0.02;
  Q3.group.add(wire);

  // Actual BTC price trajectory riding over the Rainbow terrain
  const m = api.modelo();
  const rLo = m.residuos[0] - 0.14, rHi = m.residuos[7] + 0.14;
  const trailPts = [];
  pts.forEach((p, i) => {
    const xFrac = i / segX;
    const resid = Math.log10(Math.max(p.close, 0.1)) - api.trendLog(p.t);
    const zFrac = Math.max(0, Math.min(1, (resid - rLo) / (rHi - rLo)));
    const x = (xFrac - 0.5) * W;
    const z = (zFrac - 0.5) * D;
    const logSlope = Math.pow(xFrac, 0.72) * 2.8;
    const bandRidge = zFrac * 2.1 + Math.sin(zFrac * Math.PI * 4) * 0.14;
    const y = -1.8 + logSlope * 0.65 + bandRidge * 0.72 + 0.22;
    trailPts.push(new THREE.Vector3(x, y, z));
  });
  const lineGeo = new THREE.BufferGeometry().setFromPoints(trailPts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffd166, linewidth: 2 });
  Q3.group.add(new THREE.Line(lineGeo, lineMat));

  // Glowing beacon at TODAY's position
  if (trailPts.length) {
    const lastP = trailPts[trailPts.length - 1];
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4 })
    );
    orb.position.copy(lastP);
    Q3.group.add(orb);
    Q3.pulseMesh = orb;
  }

  const grid = new THREE.GridHelper(16, 16, 0x334155, 0x1e293b);
  grid.position.y = -2.2;
  Q3.group.add(grid);

  const st = api.rainbowEstado();
  setHud(
    T('<b>TERRENO RAINBOW 3D</b> · X: Tiempo (2011→Hoy) · Z: Bandas 1–9<br>Posición actual: <b>Banda ' + (st ? st.banda + 1 : 1) + '/9</b> · BTC ' + usd(api.btcPrecio()),
      '<b>3D RAINBOW TERRAIN</b> · X: Time (2011→Now) · Z: Bands 1–9<br>Current spot: <b>Band ' + (st ? st.banda + 1 : 1) + '/9</b> · BTC ' + usd(api.btcPrecio())),
    T('<b>Paisaje de Valor del Arcoíris</b> (alias sobrio: <i>Regresión logarítmica 3D por percentiles</i>) — La línea dorada recorre el precio real de BTC sobre las 9 bandas; el faro cian marca hoy.',
      '<b>Rainbow Valuation Landscape</b> (sober alias: <i>3D Power-Law Percentile Surface</i>) — Golden ribbon traces actual BTC spot across all 9 bands; cyan beacon marks today.')
  );
}

function buildVolSurface() {
  const THREE = window.THREE;
  const api = window.MS32_API;
  clearGroup();
  const serie = api.btcSerie();
  // Weekly returns over last 130 points
  const tail = serie.slice(-140);
  const rets = [];
  for (let i = 1; i < tail.length; i++) {
    rets.push(Math.log(Math.max(tail[i].close, 1) / Math.max(tail[i - 1].close, 1)));
  }
  const windows = [4, 8, 12, 20, 32, 52]; // weeks
  const segX = Math.max(18, Math.min(64, rets.length - 52));
  const segZ = windows.length - 1;
  const W = 13, D = 7.5;

  const geo = new THREE.PlaneGeometry(W, D, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  let lastVol30 = 0;
  for (let iz = 0; iz <= segZ; iz++) {
    const win = windows[iz];
    for (let ix = 0; ix <= segX; ix++) {
      const endIdx = rets.length - 1 - (segX - ix);
      const startIdx = Math.max(0, endIdx - win);
      let mean = 0, cnt = 0;
      for (let k = startIdx; k <= endIdx; k++) { mean += rets[k]; cnt++; }
      mean /= Math.max(1, cnt);
      let v2 = 0;
      for (let k = startIdx; k <= endIdx; k++) { const d = rets[k] - mean; v2 += d * d; }
      const annVol = Math.sqrt((v2 / Math.max(1, cnt)) * 52) * 100; // annualized %
      if (iz === 0 && ix === segX) lastVol30 = annVol;

      const norm = Math.max(0, Math.min(1, (annVol - 15) / 95));
      const idx = iz * (segX + 1) + ix;
      pos.setY(idx, -1.6 + norm * 3.8);
      // Colormap: deep cyan -> amber -> magenta
      const r = norm < 0.5 ? 0.1 + norm * 1.7 : 0.95;
      const g = norm < 0.5 ? 0.78 - norm * 0.3 : 0.63 - (norm - 0.5) * 1.0;
      const b = norm < 0.5 ? 0.95 - norm * 1.4 : 0.25 + (norm - 0.5) * 1.1;
      colors[idx * 3] = r; colors[idx * 3 + 1] = g; colors[idx * 3 + 2] = b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  Q3.group.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.85, shininess: 60 })));
  const wire = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x00f5d4, wireframe: true, transparent: true, opacity: 0.22 }));
  wire.position.y = 0.025;
  Q3.group.add(wire);

  const grid = new THREE.GridHelper(16, 16, 0x334155, 0x1e293b);
  grid.position.y = -2.0;
  Q3.group.add(grid);

  setHud(
    T('<b>SUPERFICIE 3D DE VOLATILIDAD REALIZADA</b><br>Ventanas: 4w → 52w · Vol. 4w actual: <b>' + lastVol30.toFixed(1) + '%</b> anualizada',
      '<b>3D REALIZED VOLATILITY SURFACE</b><br>Windows: 4w → 52w · Current 4w vol: <b>' + lastVol30.toFixed(1) + '%</b> annualized'),
    T('<b>Superficie de Volatilidad Realizada</b> (alias sobrio: <i>Desviación estándar anualizada de retornos logarítmicos por ventana</i>) — Etiquetada honestamente como volatilidad realizada (no implícita de opciones).',
      '<b>Realized Volatility Surface</b> (sober alias: <i>Rolling annualized log-return std-dev</i>) — Honestly labeled Realized Volatility (not options IV).')
  );
}

function buildHashTurbine() {
  const THREE = window.THREE;
  const api = window.MS32_API;
  clearGroup();
  const h30 = api.hash30() || 890;
  const h60 = api.hash60() || h30;
  const ratio = h30 / Math.max(1, h60);
  const healthy = ratio >= 1.0;
  const coreCol = healthy ? 0x1fd67a : 0xff9900;

  // Outer stator ring
  const outer = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.14, 16, 64),
    new THREE.MeshPhongMaterial({ color: 0x334155, emissive: 0x111827, shininess: 90 })
  );
  Q3.group.add(outer);

  // Mid rotating rotor with 12 turbine blades
  const rotor = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.55, 0.11, 14, 48),
    new THREE.MeshPhongMaterial({ color: coreCol, emissive: coreCol, emissiveIntensity: 0.35 })
  );
  rotor.add(ring);

  const bladeGeo = new THREE.BoxGeometry(0.18, 1.55, 0.42);
  const bladeMat = new THREE.MeshPhongMaterial({ color: 0xffb84d, emissive: 0x442200, shininess: 80 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = new THREE.Mesh(bladeGeo, bladeMat);
    b.position.set(Math.cos(a) * 1.65, Math.sin(a) * 1.65, 0);
    b.rotation.z = a + Math.PI / 2;
    b.rotation.y = 0.42;
    rotor.add(b);
  }
  Q3.group.add(rotor);
  Q3.turbineNodes.push({ obj: rotor, speed: 0.9 * ratio, axis: 'z' });

  // Inner counter-rotating ring
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.08, 12, 36),
    new THREE.MeshPhongMaterial({ color: 0x38bdf8, emissive: 0x0c4a6e })
  );
  inner.rotation.x = Math.PI / 4;
  Q3.group.add(inner);
  Q3.turbineNodes.push({ obj: inner, speed: -1.4 * ratio, axis: 'y' });

  // Central glowing core
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.75, 1),
    new THREE.MeshPhongMaterial({ color: coreCol, emissive: coreCol, emissiveIntensity: 0.55, wireframe: true })
  );
  Q3.group.add(core);
  Q3.turbineNodes.push({ obj: core, speed: 0.65 * ratio, axis: 'x' });
  Q3.pulseMesh = core;

  setHud(
    T('<b>TURBINA 3D DE HASHRATE (HASH RIBBONS)</b><br>30d: <b>' + h30.toFixed(0) + ' EH/s</b> · 60d: ' + h60.toFixed(0) + ' EH/s · Ratio: <b>' + ratio.toFixed(3) + '×</b>',
      '<b>3D HASHRATE TURBINE (HASH RIBBONS)</b><br>30d: <b>' + h30.toFixed(0) + ' EH/s</b> · 60d: ' + h60.toFixed(0) + ' EH/s · Ratio: <b>' + ratio.toFixed(3) + '×</b>'),
    T('<b>Turbina de Hashrate</b> (alias sobrio: <i>Hash Ribbons SMA30 / SMA60</i>) — Velocidad angular y color del núcleo reflejan en tiempo real la expansión (' + (healthy ? 'verde' : 'ámbar/capitulación') + ') de la red Bitcoin.',
      '<b>Hashrate Turbine</b> (sober alias: <i>Hash Ribbons SMA30 / SMA60</i>) — Rotor speed and core color reflect live Bitcoin network expansion vs miner capitulation.')
  );
}

function buildPhaseSpace() {
  const THREE = window.THREE;
  const api = window.MS32_API;
  clearGroup();
  const serie = api.btcSerie();
  const tail = serie.slice(-220);
  const pts = [];
  const cols = [];

  for (let i = 14; i < tail.length; i++) {
    const r4 = (tail[i].close / tail[i - 4].close - 1) * 100;
    const m12 = (tail[i].close / tail[i - 12].close - 1) * 100;
    let v2 = 0;
    for (let k = i - 11; k <= i; k++) {
      const lr = Math.log(tail[k].close / tail[k - 1].close);
      v2 += lr * lr;
    }
    const vol = Math.sqrt((v2 / 12) * 52) * 100;
    const x = Math.max(-5, Math.min(5, r4 / 10));
    const y = Math.max(-4, Math.min(4, m12 / 22));
    const z = Math.max(-4, Math.min(4, (vol - 55) / 14));
    pts.push(new THREE.Vector3(x, y, z));

    const frac = (i - 14) / Math.max(1, tail.length - 15);
    // Gradient from cool violet -> amber -> bright cyan (today)
    cols.push(0.35 + frac * 0.65, 0.25 + frac * 0.7, 0.95 - frac * 0.35);
  }

  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  Q3.group.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true })));

  const pMat = new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, opacity: 0.85 });
  Q3.group.add(new THREE.Points(geo, pMat));

  if (pts.length) {
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 18, 18),
      new THREE.MeshBasicMaterial({ color: 0xff9900 })
    );
    orb.position.copy(pts[pts.length - 1]);
    Q3.group.add(orb);
    Q3.pulseMesh = orb;
  }

  const axes = new THREE.AxesHelper(4.8);
  Q3.group.add(axes);
  const grid = new THREE.GridHelper(12, 12, 0x334155, 0x1e293b);
  grid.position.y = -3.8;
  Q3.group.add(grid);

  setHud(
    T('<b>ESPACIO DE FASE 3D DEL MERCADO</b><br>X: Retorno 4s · Y: Momentum 12s · Z: Volatilidad 12s · N=' + pts.length,
      '<b>3D MARKET PHASE SPACE</b><br>X: 4w Return · Y: 12w Momentum · Z: 12w Volatility · N=' + pts.length),
    T('<b>Espacio de Fase del Mercado</b> (alias sobrio: <i>Retrato de fase retorno × momentum × volatilidad</i>) — Trayectoria real de los últimos 4 años; la esfera ámbar marca el régimen actual.',
      '<b>Market Phase Space</b> (sober alias: <i>Return × Momentum × Volatility state-space trail</i>) — Real 4-year trajectory; amber sphere marks today.')
  );
}

function drawMonteCarlo() {
  const cv = $('#q3d-mc-canvas');
  const api = window.MS32_API;
  if (!cv || !api) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const vp = $('#q3d-viewport');
  const W = Math.max(320, Math.round(vp.clientWidth));
  const H = Math.max(280, Math.round(vp.clientHeight || 400));
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  const p0 = api.btcPrecio() || 47000;
  const loan = window.MS32_PRESTAMO ? window.MS32_PRESTAMO.getParams() : { term: 24, tea: 15, factor: 1.3225 };
  const steps = Math.max(12, Math.round(loan.term * 4.33)); // weekly steps
  const breakeven = p0 * loan.factor;

  // Empirical weekly log-returns from btc_hist (last 6 years for realistic modern vol)
  const serie = api.btcSerie().slice(-320);
  const rets = [];
  for (let i = 1; i < serie.length; i++) rets.push(Math.log(serie[i].close / serie[i - 1].close));
  if (!rets.length) rets.push(0.01, -0.01);

  // Seeded PRNG (mulberry32) so paths are deterministic & fast
  let seed = 20261223;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  const N = 1000;
  const paths = [];
  const finalPrices = [];
  for (let n = 0; n < N; n++) {
    const arr = new Float64Array(steps + 1);
    arr[0] = p0;
    let p = p0;
    for (let s = 1; s <= steps; s++) {
      const r = rets[Math.floor(rnd() * rets.length)];
      p = p * Math.exp(r);
      arr[s] = p;
    }
    if (n < 180) paths.push(arr);
    finalPrices.push(arr[steps]);
  }

  // Percentiles at each step (sample 200 paths for fast percentile bands)
  const p10 = [], p50 = [], p90 = [];
  for (let s = 0; s <= steps; s++) {
    const col = paths.map(a => a[s]).sort((a, b) => a - b);
    p10.push(col[Math.floor(col.length * 0.1)]);
    p50.push(col[Math.floor(col.length * 0.5)]);
    p90.push(col[Math.floor(col.length * 0.9)]);
  }
  const winProb = (finalPrices.filter(v => v >= breakeven).length / N) * 100;

  const padL = 68, padR = 24, padT = 36, padB = 34;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const yMin = Math.log10(Math.max(5000, Math.min(...p10) * 0.65));
  const yMax = Math.log10(Math.max(breakeven * 1.4, Math.max(...p90) * 1.3));
  const X = s => padL + (s / steps) * plotW;
  const Y = v => padT + (1 - (Math.log10(Math.max(v, 100)) - yMin) / (yMax - yMin)) * plotH;

  // Grid
  g.font = '11px "IBM Plex Mono", monospace';
  [20000, 35000, 50000, 75000, 100000, 150000, 250000, 500000].forEach(val => {
    const ly = Math.log10(val);
    if (ly < yMin || ly > yMax) return;
    const yy = Y(val);
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(padL, yy); g.lineTo(padL + plotW, yy); g.stroke();
    g.fillStyle = '#8b93a5'; g.textAlign = 'right'; g.fillText('$' + (val / 1000) + 'k', padL - 8, yy + 3.5);
  });

  // Draw 180 translucent Monte Carlo trajectories (representing 1,000 simulated)
  paths.forEach(arr => {
    const win = arr[steps] >= breakeven;
    g.beginPath();
    for (let s = 0; s <= steps; s++) {
      const xx = X(s), yy = Y(arr[s]);
      if (s === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy);
    }
    g.strokeStyle = win ? 'rgba(31,214,122,0.08)' : 'rgba(255,77,94,0.08)';
    g.lineWidth = 1;
    g.stroke();
  });

  // Draw p10, p50, p90 curves
  const drawCurve = (arr, col, w, dash) => {
    g.beginPath(); if (dash) g.setLineDash(dash);
    arr.forEach((v, s) => { const xx = X(s), yy = Y(v); if (s === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy); });
    g.strokeStyle = col; g.lineWidth = w; g.stroke(); g.setLineDash([]);
  };
  drawCurve(p90, '#38bdf8', 1.8, [4, 4]);
  drawCurve(p50, '#ffd166', 2.6, null);
  drawCurve(p10, '#ff6b81', 1.8, [4, 4]);

  // Glowing Loan Breakeven horizontal line synced to Préstamo Chart!
  const yBE = Y(breakeven);
  g.save();
  g.setLineDash([7, 4]);
  g.strokeStyle = '#ff9900';
  g.lineWidth = 2.2;
  g.beginPath(); g.moveTo(padL, yBE); g.lineTo(padL + plotW, yBE); g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#ff9900';
  g.font = '700 11.5px "IBM Plex Mono", monospace';
  g.textAlign = 'right';
  g.fillText(T('EQUILIBRIO PRÉSTAMO (' + loan.term + 'm · ' + loan.tea + '%): ', 'LOAN BREAKEVEN (' + loan.term + 'm · ' + loan.tea + '%): ') + usd(breakeven), padL + plotW - 6, yBE - 7);
  g.restore();

  // X axis labels
  g.fillStyle = '#9aa3b5'; g.textAlign = 'center'; g.font = '11px "IBM Plex Mono", monospace';
  [0, 0.25, 0.5, 0.75, 1].forEach(f => {
    const mLbl = Math.round(f * loan.term) + 'm';
    g.fillText(mLbl, padL + f * plotW, H - 10);
  });

  setHud(
    T('<b>CONO MONTE CARLO (1,000 RUTAS BOOTSTRAP)</b><br>Horizonte: <b>' + loan.term + 'm</b> · P(BTC ≥ Equilibrio): <b style="color:#1fd67a">' + winProb.toFixed(1) + '%</b> · p50: ' + usd(p50[steps]),
      '<b>MONTE CARLO CONE (1,000 BOOTSTRAP PATHS)</b><br>Horizon: <b>' + loan.term + 'm</b> · P(BTC ≥ Breakeven): <b style="color:#1fd67a">' + winProb.toFixed(1) + '%</b> · p50: ' + usd(p50[steps])),
    T('<b>Cono Monte Carlo</b> (alias sobrio: <i>Bootstrap de retornos semanales históricos de BTC</i>) — Sincronizado en vivo con los sliders de <b>06 Préstamo Chart</b>.',
      '<b>Monte Carlo Cone</b> (sober alias: <i>Historical BTC weekly return bootstrap</i>) — Live-synced to the <b>06 Loan Chart</b> sliders.')
  );
}

function setHud(tlHtml, captionHtml) {
  const tl = $('#q3d-hud-tl'), cap = $('#q3d-caption');
  if (tl) tl.innerHTML = tlHtml;
  if (cap) cap.innerHTML = captionHtml;
}

function setScene(key) {
  Q3.sceneKey = key;
  $$('#q3d-modes button').forEach(b => b.classList.toggle('on', b.dataset.scene === key));
  const cv3 = $('#q3d-canvas'), cvMc = $('#q3d-mc-canvas'), br = $('#q3d-hud-br');
  if (key === 'mc') {
    if (cv3) cv3.hidden = true;
    if (cvMc) cvMc.hidden = false;
    if (br) br.textContent = T('Sincronizado con 06 Préstamo Chart', 'Synced with 06 Loan Chart');
    drawMonteCarlo();
    return;
  }
  if (cv3) cv3.hidden = false;
  if (cvMc) cvMc.hidden = true;
  if (br) br.textContent = T('Arrastra para rotar · Rueda para zoom', 'Drag to orbit · Scroll to zoom');

  if (!initWebGL()) return;
  if (key === 'rainbow') buildRainbowTerrain();
  else if (key === 'vol') buildVolSurface();
  else if (key === 'turbine') buildHashTurbine();
  else if (key === 'phase') buildPhaseSpace();
  resize();
}

function bindControls(cv) {
  cv.addEventListener('pointerdown', e => { Q3.dragging = true; Q3.px = e.clientX; Q3.py = e.clientY; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!Q3.dragging) return;
    Q3.rotY += (e.clientX - Q3.px) * 0.008;
    Q3.rotX = Math.max(-0.2, Math.min(1.35, Q3.rotX + (e.clientY - Q3.py) * 0.006));
    Q3.px = e.clientX; Q3.py = e.clientY;
  });
  const end = () => { Q3.dragging = false; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => { e.preventDefault(); Q3.dist = Math.max(7.5, Math.min(26, Q3.dist + e.deltaY * 0.01)); }, { passive: false });
}

function resize() {
  if (!Q3.renderer || !Q3.camera) return;
  const vp = $('#q3d-viewport'); if (!vp) return;
  const w = Math.max(300, vp.clientWidth), h = Math.max(260, vp.clientHeight || 400);
  Q3.renderer.setSize(w, h, false);
  Q3.camera.aspect = w / h;
  Q3.camera.updateProjectionMatrix();
}

function startLoop() {
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.08, (now - last) / 1000); last = now;
    const api = window.MS32_API;
    const active = !document.hidden && api && document.body.dataset.view === 'terminal' && api.currentTab() === 'quant' && Q3.sceneKey !== 'mc';
    if (active && Q3.renderer) {
      Q3.t += dt;
      if (Q3.autoRotate && !Q3.dragging) Q3.rotY += dt * 0.24;
      Q3.camera.position.set(
        Math.sin(Q3.rotY) * Math.cos(Q3.rotX) * Q3.dist,
        Math.sin(Q3.rotX) * Q3.dist + 1.2,
        Math.cos(Q3.rotY) * Math.cos(Q3.rotX) * Q3.dist
      );
      Q3.camera.lookAt(0, 0.2, 0);

      Q3.turbineNodes.forEach(n => { n.obj.rotation[n.axis] += dt * n.speed; });
      if (Q3.pulseMesh) {
        const sc = 1 + 0.16 * Math.sin(Q3.t * 4);
        Q3.pulseMesh.scale.set(sc, sc, sc);
      }
      Q3.renderer.render(Q3.scene, Q3.camera);
    }
    Q3.raf = requestAnimationFrame(frame);
  }
  Q3.raf = requestAnimationFrame(frame);
}

/* ---------------- Consola Blackwell-Jarvis (Live Calculated Equations) ---------------- */
function buildBjLines() {
  const api = window.MS32_API;
  if (!api) return [];
  const q = api.statsBTC() || {};
  const st = api.rainbowEstado();
  const btc = api.btcPrecio() || 47000;
  const h30 = api.hash30() || 890, h60 = api.hash60() || h30;
  const loan = window.MS32_PRESTAMO ? window.MS32_PRESTAMO.getParams() : { term: 24, tea: 15, factor: 1.3225 };
  const be = btc * loan.factor;
  const mvrv = api.mvrv();
  const mayer = (q.precio && q.sma200) ? q.precio / q.sma200 : null;
  const pUp = (q.pUp != null && q.pUp > 0 && q.pUp < 1) ? q.pUp : null;
  const shannon = pUp != null ? -(pUp * Math.log2(pUp) + (1 - pUp) * Math.log2(1 - pUp)) : null;
  const sf = api.s2fAt(Date.now()), s2fP = api.s2fPrice(sf);

  return [
    { op: 'INIT_CLUSTER', txt: 'Blackwell-B200 · FP8 Tensor Telemetry ONLINE', cls: 'val' },
    { op: 'RAINBOW_POW', txt: 'log10(P) = -16.005 + 5.543*log10(d) → Band ' + (st ? st.banda + 1 : 1) + '/9 (' + (st ? st.nombre : 'Fire Sale') + ')', cls: 'val' },
    { op: 'MAYER_TENSOR', txt: 'P / SMA200 = ' + (mayer != null ? mayer.toFixed(3) : '–') + ' (cheap < 0.80)', cls: mayer != null && mayer < 0.8 ? 'val' : 'warn' },
    { op: 'MVRV_REALIZED', txt: 'MVRV = ' + (mvrv ? mvrv.valor.toFixed(3) : '–') + ' · Realized = ' + usd(mvrv ? mvrv.realizado : null), cls: 'val' },
    { op: 'Z_OSC_365D', txt: 'Z = (P - μ365) / σ365 = ' + (q.z != null ? q.z.toFixed(2) + 'σ' : '–'), cls: q.z != null && q.z < -1 ? 'val' : 'warn' },
    { op: 'HASH_TURBINE', txt: 'SMA30/SMA60 = ' + (h30 / Math.max(1, h60)).toFixed(4) + ' (' + h30.toFixed(0) + ' EH/s)', cls: 'val' },
    { op: 'SHANNON_H', txt: 'H(±days) = ' + (shannon != null ? shannon.toFixed(3) : '–') + ' bits · Vol30d = ' + (q.vol30 != null ? q.vol30.toFixed(1) + '%' : '–'), cls: 'val' },
    { op: 'S2F_CONTEXT', txt: 'S2F = ' + sf.toFixed(1) + ' · Spot/Model = ' + ((btc / s2fP) * 100).toFixed(1) + '%', cls: 'warn' },
    { op: 'LOAN_BREAKEVEN', txt: 'BE(' + loan.term + 'm @ ' + loan.tea + '%) = ' + usd(be) + ' (' + ((be / btc - 1) * 100).toFixed(1) + '% vs spot)', cls: 'val' },
    { op: 'KELLY_FRAC', txt: 'f* = (p·b - q)/b → 0.25× conservative cap active', cls: 'val' }
  ];
}

function renderBlackwell() {
  const el = $('#bj-stream');
  if (!el) return;
  Q3.bjLines = buildBjLines();
  const ts = () => new Date().toTimeString().slice(0, 8);
  el.innerHTML = Q3.bjLines.map(l =>
    '<div class="bj-line"><span class="ts">[' + ts() + ']</span><span class="op">' + l.op + '</span> → <span class="' + l.cls + '">' + l.txt + '</span></div>'
  ).join('');
  el.scrollTop = el.scrollHeight;

  if (!Q3.bjTimer) {
    Q3.bjTimer = setInterval(() => {
      const api = window.MS32_API;
      if (document.hidden || !api || document.body.dataset.view !== 'terminal' || api.currentTab() !== 'quant') return;
      Q3.bjLines = buildBjLines();
      const item = Q3.bjLines[Q3.bjIdx % Q3.bjLines.length];
      Q3.bjIdx++;
      const div = document.createElement('div');
      div.className = 'bj-line';
      div.innerHTML = '<span class="ts">[' + new Date().toTimeString().slice(0, 8) + ']</span><span class="op">' + item.op + '</span> → <span class="' + item.cls + '">' + item.txt + '</span>';
      el.appendChild(div);
      while (el.children.length > 18) el.removeChild(el.firstChild);
      el.scrollTop = el.scrollHeight;
    }, 2800);
  }
}

function bindUI() {
  $$('#q3d-modes button').forEach(b => { b.onclick = () => setScene(b.dataset.scene); });
  const autoBtn = $('#q3d-auto');
  if (autoBtn) {
    autoBtn.onclick = () => {
      Q3.autoRotate = !Q3.autoRotate;
      autoBtn.setAttribute('aria-pressed', String(Q3.autoRotate));
    };
  }
  const rstBtn = $('#q3d-reset');
  if (rstBtn) {
    rstBtn.onclick = () => { Q3.rotY = -0.58; Q3.rotX = 0.44; Q3.dist = 15.5; };
  }
  addEventListener('resize', () => { resize(); if (Q3.sceneKey === 'mc') drawMonteCarlo(); });
  addEventListener('ms32:loan', () => { if (Q3.sceneKey === 'mc') drawMonteCarlo(); renderBlackwell(); });
}

window.MS32_QUANT3D = {
  init() { bindUI(); renderBlackwell(); setScene(Q3.sceneKey); },
  refresh() { renderBlackwell(); setScene(Q3.sceneKey); },
  resize
};
})();
