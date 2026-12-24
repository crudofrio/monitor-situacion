# Monitor de la Situación / Monitoring the Situation — v3.2

Dashboard estático de valoración cuantitativa de Bitcoin (ES/EN), con modo **Super Quant 3D** (Three.js) y **Préstamo Chart** (simulación semanal histórica de préstamos sobre BTC).

**Demo:** https://crudofrio.github.io/monitor-situacion/

## Uso
- En línea: abre la demo de arriba.
- Local (Windows): doble clic en `Abrir_Monitor_v3.2.bat`, o abre `index.html` directamente en el navegador.

## Estructura
- `index.html`, `styles.css`, `app.js`, `i18n.js` — interfaz, lógica e idiomas.
- `quant3d.js` — escenas 3D del modo Super Quant.
- `prestamo.js` — simulación del Préstamo Chart.
- `data/` — instantánea de datos de mercado (`snapshot.js` / `snapshot.json`).
- `assets/` — logos, imágenes, fuentes (OFL) y Three.js (`assets/vendor`, MIT).

Los datos en vivo vienen de APIs públicas sin clave (CoinGecko, Coinbase, alternative.me, mempool.space). No es consejo financiero.
