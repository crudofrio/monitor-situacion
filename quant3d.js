/* Monitor de la Situación v3.2.2 — 05 Super Quant 3D WebGL Cockpit (Three.js) + Blackwell-Jarvis */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const Q3 = {
  sceneKey: 'rainbow',
  autoRotate: false,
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
  Q3.pulseMesh = null;
  while (Q3.group.children.length) {
    const ch = Q3.group.children[0];
    Q3.group.remove(ch);
    ch.traverse && ch.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }
}

/* ---------- v3.2.2: etiquetas de texto 3D (sprites con canvas, siempre miran a la cámara) ---------- */
function usdK(v) {
  if (v >= 1e6) return '$' + (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + 'M';
  if (v >= 1000) { const k = v / 1000; return '$' + (k >= 10 ? Math.round(k) : +k.toFixed(1)) + 'k'; }
  return '$' + Math.round(v);
}
function mkLabel(text, o = {}) {
  const THREE = window.THREE;
  const lines = String(text).split('\n');
  const fs = o.fs || 30, padX = o.padX != null ? o.padX : 14, padY = o.padY != null ? o.padY : 8;
  const c = document.createElement('canvas');
  let g = c.getContext('2d');
  const font = (o.weight || 700) + ' ' + fs + 'px "IBM Plex Mono", "DejaVu Sans Mono", Menlo, monospace';
  g.font = font;
  const tw = Math.max(...lines.map(l => g.measureText(l).width));
  const lh = fs * 1.22;
  c.width = Math.ceil(tw + padX * 2 + 6);
  c.height = Math.ceil(lh * lines.length + padY * 2 + 6);
  g = c.getContext('2d');
  g.font = font;
  if (o.bg !== false) {
    const r = Math.min(14, c.height / 3);
    g.beginPath();
    const x0 = 3, y0 = 3, w = c.width - 6, h = c.height - 6;
    g.moveTo(x0 + r, y0); g.arcTo(x0 + w, y0, x0 + w, y0 + h, r); g.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
    g.arcTo(x0, y0 + h, x0, y0, r); g.arcTo(x0, y0, x0 + w, y0, r); g.closePath();
    g.fillStyle = o.bg || 'rgba(5,7,12,.82)';
    g.fill();
    if (o.border) { g.lineWidth = o.bw || 3; g.strokeStyle = o.border; g.stroke(); }
  }
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = 14; }
  g.fillStyle = o.color || '#f1f5f9';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, c.width / 2, 3 + padY + lh * (i + 0.5)));
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  const hWorld = (o.h || 0.42) * (lines.length > 1 ? 1 + 0.55 * (lines.length - 1) : 1);
  sp.scale.set(hWorld * c.width / c.height, hWorld, 1);
  sp.renderOrder = 20;
  if (o.pos) sp.position.copy(o.pos);
  Q3.group.add(sp);
  return sp;
}
function mkLine(pts, color, opacity) {
  const THREE = window.THREE;
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = opacity != null && opacity < 1 ? new THREE.LineBasicMaterial({ color, transparent: true, opacity }) : new THREE.LineBasicMaterial({ color });
  const ln = new THREE.Line(geo, mat);
  Q3.group.add(ln);
  return ln;
}
function v3(x, y, z) { return new window.THREE.Vector3(x, y, z); }

const T0 = Date.UTC(2011, 7, 1);
function Xtime(t, t1) { return -7.2 + (t - T0) / (t1 - T0) * 14.0; }
function Yprice(p) { const lo = Math.log10(500), hi = Math.log10(400000); return -2.7 + (Math.log10(Math.max(p, 500)) - lo) / (hi - lo) * 6.3; }
function bandEdges(api, t) {
  const m = api.modelo(), base = api.trendLog(t), q = m.residuos;
  const low = q[0] - (q[1] - q[0]) * 1.2, high = q[7] + (q[7] - q[6]) * 0.8;
  return [low].concat(q, [high]).map(r => Math.pow(10, base + r));
}
function btcAt(serie, t) {
  let best = serie[0];
  for (const p of serie) { if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p; }
  return best;
}
const ATHS = [
  { t: Date.UTC(2017, 11, 17), p: 19700, lbl: '$19.7k (2017)' },
  { t: Date.UTC(2021, 10, 10), p: 69000, lbl: '$69k (2021)' },
  { t: Date.UTC(2025, 9, 6), p: 126000, lbl: '$126k (2025)' }
];
const PRICE_TICKS = [1000, 10000, 50000, 100000, 250000];
const YEARS = [2014, 2018, 2021, 2024, 2026];

function buildRainbowTerrain() {
  const THREE = window.THREE;
  const api = window.MS32_API;
  clearGroup();
  const serie = api.btcSerie().filter(p => p.t >= T0);
  const tNow = Date.now();
  const tEnd = tNow;
  const N = 110;
  const ts = Array.from({ length: N + 1 }, (_, i) => T0 + (tEnd - T0) * i / N);
  const E = ts.map(t => bandEdges(api, t));
  const zB = -1.4, zF = 1.4;
  const bandHex = api.BANDAS.map(b => b[1]);

  // 9 bandas reales del Rainbow como cintas 3D (altura = precio logarítmico real)
  for (let k = 0; k < 9; k++) {
    const posArr = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const x = Xtime(ts[i], tEnd);
      const yb = Yprice(E[i][k]), yt = Yprice(E[i][k + 1]);
      posArr.push(x, yb, zF, x, yt, zF, x, yb, zB, x, yt, zB);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 4, b = (i + 1) * 4;
      idx.push(a, b, a + 1, a + 1, b, b + 1);             // frente
      idx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2); // atrás
      idx.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3); // tapa superior
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const col = new THREE.Color(bandHex[k]);
    Q3.group.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.8, shininess: 30 })));
    // borde superior de cada banda
    mkLine(ts.map((t, i) => v3(Xtime(t, tEnd), Yprice(E[i][k + 1]), zF + 0.01)), 0xffffff, 0.22);
  }

  // Línea del precio real de BTC (cierres semanales) sobre las bandas
  const trail = serie.map(p => v3(Xtime(p.t, tEnd), Yprice(p.close), zF + 0.12));
  const spot = api.btcPrecio() || (serie.length ? serie[serie.length - 1].close : 47000);
  trail.push(v3(Xtime(tNow, tEnd), Yprice(spot), zF + 0.12));
  Q3.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(trail), new THREE.LineBasicMaterial({ color: 0xffffff })));
  // segunda línea desplazada para dar grosor
  Q3.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(trail.map(p => v3(p.x, p.y + 0.025, p.z))), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })));

  // Ejes: precio (izquierda) y tiempo (frente inferior)
  const yB = -2.95;
  mkLine([v3(-7.2, Yprice(500), zF), v3(-7.2, Yprice(400000), zF)], 0x94a3b8, 0.8);
  mkLine([v3(-7.2, yB, zF), v3(7.1, yB, zF)], 0x94a3b8, 0.8);
  PRICE_TICKS.forEach(p => {
    const y = Yprice(p);
    mkLine([v3(-7.35, y, zF), v3(-7.2, y, zF)], 0xcbd5e1);
    mkLine([v3(-7.2, y, zF), v3(6.8, y, zF)], 0xffffff, 0.07);
    mkLabel(usdK(p), { pos: v3(-8.05, y, zF), h: 0.46, color: '#f8fafc', border: 'rgba(255,255,255,.25)' });
  });
  mkLabel(T('PRECIO (USD, log)', 'PRICE (USD, log)'), { pos: v3(-8.05, Yprice(400000) + 0.45, zF), h: 0.36, color: '#ffd080', bg: false });
  YEARS.forEach(yr => {
    const t = Date.UTC(yr, 0, 1);
    if (t > tEnd) return;
    const x = Xtime(t, tEnd);
    mkLine([v3(x, yB, zF), v3(x, yB - 0.18, zF)], 0xcbd5e1);
    mkLabel(String(yr), { pos: v3(x, yB - 0.5, zF), h: 0.42, color: '#e2e8f0', border: 'rgba(255,255,255,.2)' });
  });

  // Etiquetas de bandas en el extremo derecho (hoy)
  const last = E[N];
  [[0, 'B1 Fire Sale', '#9fb0ff'], [8, T('B9 Burbuja', 'B9 Bubble'), '#ff8a90']].forEach(([k, txt, col]) => {
    const yc = (Yprice(last[k]) + Yprice(last[k + 1])) / 2;
    mkLine([v3(6.8, yc, zF), v3(7.15, yc, zF)], 0xffffff, 0.5);
    mkLabel(txt, { pos: v3(8.25, yc + (k === 8 ? 0.25 : 0), zF), h: 0.44, color: col, border: col });
  });
  {
    // B5 en 2022, dentro de la banda amarilla, lejos del callout HOY
    const t22 = Date.UTC(2019, 6, 1), e22 = bandEdges(api, t22);
    const yc = (Yprice(e22[4]) + Yprice(e22[5])) / 2;
    mkLabel(T('B5 Justo', 'B5 Fair'), { pos: v3(Xtime(t22, tEnd) - 0.3, yc + 0.75, zF + 0.25), h: 0.42, color: '#3a3200', bg: '#f5ea7a', border: '#fff4b0' });
  }

  // Máximos históricos
  ATHS.forEach(a => {
    const x = Xtime(a.t, tEnd), y = Yprice(a.p);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 14), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
    m.position.set(x, y, zF + 0.16); Q3.group.add(m);
    mkLabel(a.lbl, { pos: v3(x, y + 0.55, zF + 0.2), h: 0.4, color: '#ffe08a', border: 'rgba(255,209,102,.7)' });
  });

  // Faro HOY + callout
  const st = api.rainbowEstado();
  const bx = Xtime(tNow, tEnd), by = Yprice(spot);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 20), new THREE.MeshBasicMaterial({ color: 0x00f5d4 }));
  orb.position.set(bx, by, zF + 0.18);
  Q3.group.add(orb);
  Q3.pulseMesh = orb;
  const bandTxt = st ? 'B' + (st.banda + 1) + ' ' + (st.banda === 0 ? 'Fire Sale' : st.nombre) : '';
  mkLine([v3(bx, by, zF + 0.18), v3(bx - 3.2, by + 1.3, zF + 0.2)], 0x00f5d4, 0.9);
  mkLabel(T('HOY ', 'TODAY ') + usd(spot) + ' · ' + bandTxt, { pos: v3(bx - 6.2, by + 1.6, zF + 0.2), h: 0.54, color: '#04261f', bg: '#00f5d4', border: '#b8fff2', bw: 4 });

  const grid = new THREE.GridHelper(18, 18, 0x334155, 0x1e293b);
  grid.position.y = -3.3;
  Q3.group.add(grid);

  setHud(
    T('<b>TERRENO RAINBOW 3D</b> · X: Tiempo (2011→Hoy) · Y: Precio real de BTC (log)<br>Posición actual: <b>' + bandTxt + '</b> · BTC ' + usd(spot),
      '<b>3D RAINBOW TERRAIN</b> · X: Time (2011→Now) · Y: Real BTC price (log)<br>Current spot: <b>' + bandTxt + '</b> · BTC ' + usd(spot)),
    T('<b>Paisaje de Valor del Arcoíris</b> — Las 9 bandas reales del Rainbow Chart en 3D; la línea blanca es el precio real de BTC, los puntos dorados los máximos históricos y el faro cian marca hoy.',
      '<b>Rainbow Valuation Landscape</b> — The 9 real Rainbow Chart bands in 3D; the white line is the real BTC price, gold dots are historical all-time highs and the cyan beacon marks today.')
  );
}

function buildPhaseSpace() {
  const THREE = window.THREE;
  const api = window.MS32_API;
  clearGroup();
  const serie = api.btcSerie().filter(p => p.t >= T0);
  const spot = api.btcPrecio() || 47000;
  const now = Date.now();
  const XP = p => { const lo = Math.log10(500), hi = Math.log10(400000); return -6 + (Math.log10(Math.max(p, 500)) - lo) / (hi - lo) * 12; };
  const YR = r => -3 + (Math.max(-80, Math.min(250, r)) + 80) / 330 * 6;
  const ZB = b => -3 + b / 8 * 6;
  const bandHex = api.BANDAS.map(b => b[1]);

  const pts = [], cols = [], meta = [];
  for (let i = 13; i < serie.length; i++) {
    const p = serie[i];
    const r90 = (p.close / serie[i - 13].close - 1) * 100;
    const b = api.bandaDe(p.close, p.t);
    pts.push(v3(XP(p.close), YR(r90), ZB(b)));
    const c = new THREE.Color(bandHex[b]);
    cols.push(c.r, c.g, c.b);
    meta.push({ p: p.close, t: p.t, r90, b });
  }
  // retorno 90d de hoy usando el precio spot
  const ref = btcAt(serie, now - 91 * 86400000);
  const r90Now = (spot / ref.close - 1) * 100;
  const st = api.rainbowEstado();
  const bNow = st ? st.banda : 0;
  const hoy = v3(XP(spot), YR(r90Now), ZB(bNow));
  pts.push(hoy);

  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const cLast = new THREE.Color(bandHex[bNow]);
  cols.push(cLast.r, cLast.g, cLast.b);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  Q3.group.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 })));
  Q3.group.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.17, vertexColors: true, transparent: true, opacity: 0.95 })));

  // Ejes
  const y0 = -3.3, z0 = -3.3;
  mkLine([v3(-6, y0, z0), v3(6.2, y0, z0)], 0x94a3b8, 0.85);   // X precio
  mkLine([v3(-6, -3, z0), v3(-6, 3.2, z0)], 0x94a3b8, 0.85);   // Y retorno
  mkLine([v3(-6, y0, -3), v3(-6, y0, 3.2)], 0x94a3b8, 0.85);   // Z banda
  [1000, 10000, 50000, 126000].forEach(p => {
    const x = XP(p);
    mkLine([v3(x, y0, z0), v3(x, y0 - 0.15, z0)], 0xcbd5e1);
    mkLabel(usdK(p), { pos: v3(x, y0 - 0.5, z0), h: 0.4, color: '#f8fafc', border: 'rgba(255,255,255,.22)' });
  });
  mkLabel(T('PRECIO: $1k → $126k (log)', 'PRICE: $1k → $126k (log)'), { pos: v3(0.2, y0 - 1.1, z0), h: 0.4, color: '#ffd080', bg: false });
  [-50, 0, 100, 200].forEach(r => {
    const y = YR(r);
    mkLine([v3(-6.15, y, z0), v3(-6, y, z0)], 0xcbd5e1);
    mkLabel((r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + '%', { pos: v3(-6.85, y, z0), h: 0.38, color: '#e2e8f0', border: 'rgba(255,255,255,.2)' });
  });
  mkLabel(T('RETORNO 90d (%)', '90d RETURN (%)'), { pos: v3(-6.9, 3.75, z0), h: 0.38, color: '#ffd080', bg: false });
  [[0, 'B1 Fire Sale', '#9fb0ff'], [4, T('B5 Justo', 'B5 Fair'), '#f5ea7a'], [8, T('B9 Burbuja', 'B9 Bubble'), '#ff8a90']].forEach(([b, txt, col]) => {
    mkLabel(txt, { pos: v3(-7.3, y0 - 0.35, ZB(b)), h: 0.38, color: col, border: col });
  });
  mkLabel(T('BANDA RAINBOW →', 'RAINBOW BAND →'), { pos: v3(-7.3, y0 - 1.05, 0), h: 0.34, color: '#ffd080', bg: false });

  // Picos y suelos históricos de cada ciclo
  const EV = [
    { t: Date.UTC(2017, 11, 17), lbl: T('Pico 2017', 'Peak 2017'), p: 19700, dx: -0.6, dy: 2.1 },
    { t: Date.UTC(2018, 11, 15), lbl: T('Suelo 2018', 'Bottom 2018'), dx: -1.6, dy: -1.0 },
    { t: Date.UTC(2021, 10, 10), lbl: T('Pico 2021', 'Peak 2021'), p: 69000, dx: 2.3, dy: -0.2 },
    { t: Date.UTC(2022, 10, 21), lbl: T('Suelo 2022', 'Bottom 2022'), dx: 1.7, dy: -1.0 },
    { t: Date.UTC(2025, 9, 6), lbl: T('Pico 2025', 'Peak 2025'), p: 126000, dx: -1.6, dy: 1.5 }
  ];
  EV.forEach(e => {
    let k = 0;
    meta.forEach((m, i) => { if (Math.abs(m.t - e.t) < Math.abs(meta[k].t - e.t)) k = i; });
    const pos = pts[k];
    const price = e.p || meta[k].p;
    const mk = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 14), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
    mk.position.copy(pos); Q3.group.add(mk);
    const lp = v3(pos.x + e.dx, pos.y + e.dy, pos.z);
    mkLine([pos, lp], 0xffd166, 0.55);
    mkLabel(e.lbl + ' · ' + usd(price), { pos: lp, h: 0.36, color: '#ffe08a', border: 'rgba(255,209,102,.65)' });
  });

  // HOY
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 18), new THREE.MeshBasicMaterial({ color: 0x00f5d4 }));
  orb.position.copy(hoy);
  Q3.group.add(orb);
  Q3.pulseMesh = orb;
  mkLine([hoy, v3(hoy.x - 0.8, hoy.y + 1.2, hoy.z)], 0x00f5d4, 0.9);
  mkLabel(T('HOY ', 'TODAY ') + usd(spot) + '\n' + T('Retorno 90d ', '90d return ') + (r90Now >= 0 ? '+' : '−') + Math.abs(r90Now).toFixed(0) + '% · B' + (bNow + 1),
    { pos: v3(hoy.x - 2.3, hoy.y + 1.6, hoy.z), h: 0.46, color: '#04261f', bg: '#00f5d4', border: '#b8fff2', bw: 4 });

  const grid = new THREE.GridHelper(13, 13, 0x334155, 0x1e293b);
  grid.position.y = -3.6;
  Q3.group.add(grid);

  setHud(
    T('<b>ESPACIO DE FASE 3D · CICLOS BTC</b><br>X: Precio ($1k → $126k) · Y: Retorno 90d (%) · Z: Banda Rainbow · N=' + pts.length,
      '<b>3D PHASE SPACE · BTC CYCLES</b><br>X: Price ($1k → $126k) · Y: 90d Return (%) · Z: Rainbow Band · N=' + pts.length),
    T('<b>Espacio de Fase de los Ciclos BTC</b> — Cada punto es una semana real de BTC (2011→hoy) ubicada por su precio, su retorno de 90 días y su banda Rainbow; los puntos dorados marcan picos y suelos de cada ciclo y la esfera cian marca hoy.',
      '<b>BTC Cycle Phase Space</b> — Each dot is a real BTC week (2011→today) placed by price, 90-day return and Rainbow band; gold dots mark cycle peaks and bottoms and the cyan sphere marks today.')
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

  // Glowing Loan Breakeven horizontal line synced to Borrow Lab!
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

  // v3.2.2: insignias de precio P10 / P50 / P90 al final del cono + HOY al inicio
  const badge = (txt, x, y, bg, fg, align) => {
    g.font = '700 12px "IBM Plex Mono", monospace';
    const w = g.measureText(txt).width + 14, h = 20;
    const bx = align === 'right' ? x - w : x;
    g.fillStyle = bg; g.beginPath();
    if (g.roundRect) g.roundRect(bx, y - h / 2, w, h, 6); else g.rect(bx, y - h / 2, w, h);
    g.fill();
    g.fillStyle = fg; g.textAlign = 'left'; g.fillText(txt, bx + 7, y + 4);
    return { bx, w };
  };
  const ends = [
    { v: p90[steps], txt: 'P90 ' + usd(p90[steps]), bg: '#38bdf8' },
    { v: p50[steps], txt: T('P50 Mediana ', 'P50 Median ') + usd(p50[steps]), bg: '#ffd166' },
    { v: p10[steps], txt: 'P10 ' + usd(p10[steps]), bg: '#ff6b81' }
  ].map(e => ({ ...e, y: Y(e.v) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 23) ends[i].y = ends[i - 1].y + 23;
  ends.forEach(e => {
    const yy = Math.max(padT + 10, Math.min(H - padB - 10, e.y));
    g.fillStyle = e.bg; g.beginPath(); g.arc(X(steps), Y(e.v), 4, 0, Math.PI * 2); g.fill();
    badge(e.txt, X(steps) - 8, yy, e.bg, '#06101a', 'right');
  });
  g.fillStyle = '#00f5d4'; g.beginPath(); g.arc(X(0), Y(p0), 5, 0, Math.PI * 2); g.fill();
  badge(T('HOY ', 'TODAY ') + usd(p0), X(0) + 10, Math.max(padT + 10, Y(p0) - 22), '#00f5d4', '#04261f', 'left');

  // X axis labels
  g.fillStyle = '#9aa3b5'; g.textAlign = 'center'; g.font = '11px "IBM Plex Mono", monospace';
  [0, 0.25, 0.5, 0.75, 1].forEach(f => {
    const mLbl = Math.round(f * loan.term) + 'm';
    g.fillText(mLbl, padL + f * plotW, H - 10);
  });

  setHud(
    T('<b>CONO MONTE CARLO (1,000 RUTAS BOOTSTRAP)</b><br>Horizonte: <b>' + loan.term + 'm</b> · P(BTC ≥ Equilibrio): <b style="color:#1fd67a">' + winProb.toFixed(1) + '%</b> · p50: ' + usd(p50[steps]),
      '<b>MONTE CARLO CONE (1,000 BOOTSTRAP PATHS)</b><br>Horizon: <b>' + loan.term + 'm</b> · P(BTC ≥ Breakeven): <b style="color:#1fd67a">' + winProb.toFixed(1) + '%</b> · p50: ' + usd(p50[steps])),
    T('<b>Cono Monte Carlo</b> (alias sobrio: <i>Bootstrap de retornos semanales históricos de BTC</i>) — Sincronizado en vivo con los sliders de <b>06 Borrow Lab</b>.',
      '<b>Monte Carlo Cone</b> (sober alias: <i>Historical BTC weekly return bootstrap</i>) — Live-synced to the <b>06 Borrow Lab</b> sliders.')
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
    if (br) br.textContent = T('Sincronizado con 06 Borrow Lab', 'Synced with 06 Borrow Lab');
    drawMonteCarlo();
    return;
  }
  if (cv3) cv3.hidden = false;
  if (cvMc) cvMc.hidden = true;
  if (br) br.textContent = T('Arrastra para rotar · Rueda para zoom', 'Drag to orbit · Scroll to zoom');

  if (!initWebGL()) return;
  if (key === 'phase') buildPhaseSpace();
  else buildRainbowTerrain();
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
