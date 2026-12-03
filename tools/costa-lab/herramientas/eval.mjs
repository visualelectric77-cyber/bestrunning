// node tools/costa-lab/herramientas/eval.mjs "<expresión JS>" [consulta de la URL]
// Abre lab.html en un Chrome sin ventana propio (puerto 9441) y evalúa la expresión (espera promesas).
// Necesita:  node tools/capture/lab-server.mjs docs/capturas/3d/costa-lab 8101   ·   CAP_PROFILE = carpeta del perfil
import { launchChrome, connect } from '../../capture/cdp.mjs';
const port = 9441;
await launchChrome({ port, profile: process.env.CAP_PROFILE });
const base = `http://127.0.0.1:8101/tools/costa-lab/lab.html?panel=0&${process.argv[3] || ''}`;
let list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
for (const t of list) if (t.url.includes('costa-lab/lab.html')) await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {});
const key = `r=${Date.now()}`;
await (await fetch(`http://127.0.0.1:${port}/json/new?${base}&${key}`, { method: 'PUT' })).json();
const page = await connect({ port, match: key });
for (let i = 0; i < 150; i++) { if (await page.eval('window.lab && window.lab.ready === true').catch(() => false)) break; await new Promise((r) => setTimeout(r, 200)); }
try { console.log(JSON.stringify(await page.eval(process.argv[2], { timeout: 580000 }))); } catch (e) { console.log('ERROR', e.message); }
if (page.logs.length) console.log('LOGS', page.logs.slice(0, 14).join('\n'));
page.close();
