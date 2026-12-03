// node tools/costa-lab/people/herramientas/shot.mjs <salida.jpg> "<consulta de la URL>" ["<JS a evaluar antes de capturar>"] [ancho] [alto]
// Captura preview.html en un Chrome sin ventana propio (puerto 9442). Necesita el servidor estático de la raíz del repo en
// http://127.0.0.1:8101/ y CAP_PROFILE = carpeta del perfil. Varias capturas en una sola carga:  salida = "a.jpg|b.jpg" y
// JS = "expr1|expr2" (se evalúa cada expresión y se captura).
import { launchChrome, connect, shot } from '../../../capture/cdp.mjs';
const port = 9442;
await launchChrome({ port, profile: process.env.CAP_PROFILE });
const [outs, query = '', js = '', w = '1600', h = '900'] = process.argv.slice(2);
let list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
for (const t of list) if (t.url.includes('people/preview.html') || t.url.startsWith('about:blank?r=')) await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {});
const key = `r=${Date.now()}`;
await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank?${key}`, { method: 'PUT' })).json();
const page = await connect({ port, match: key });
await page.send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
await page.send('Network.enable'); await page.send('Network.setCacheDisabled', { cacheDisabled: true });   // que no sirva un people.bin viejo
await page.send('Page.navigate', { url: `http://127.0.0.1:8101/tools/costa-lab/people/preview.html?hud=0&${query}&${key}` });   // (por /json/new la consulta se corta en el primer &)
await new Promise((r) => setTimeout(r, 300));
let ok = false;
for (let i = 0; i < 100; i++) { if (await page.eval('window.P && window.P.ready === true').catch(() => false)) { ok = true; break; } await new Promise((r) => setTimeout(r, 200)); }
if (!ok) console.log('NO ARRANCA');
const files = outs.split('|'), exprs = js ? js.split('|') : [];
for (let i = 0; i < files.length; i++) {
  try { const r = await page.eval(exprs[i] || 'P.set({})', { timeout: 120000 }); if (r) console.log(JSON.stringify(r)); } catch (e) { console.log('ERROR', e.message); }
  if (files[i] && files[i] !== '-') { await shot(page, files[i], { quality: 90 }); console.log(files[i]); }
}
if (page.logs.length) console.log('LOGS', page.logs.slice(0, 12).join('\n'));
page.close();
