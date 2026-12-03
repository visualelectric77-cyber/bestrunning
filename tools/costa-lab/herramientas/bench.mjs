// node tools/costa-lab/herramientas/bench.mjs [look=a] [t=400] → ms por fotograma del paseo (tools/scene-bench.js, 880×1912, calidad alta)
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(HERE, '..', '..', 'scene-bench.js'), 'utf8');
const look = process.argv[2] || 'a'; const t = Number(process.argv[3]) || 400;
const theme = process.argv[4] || 'paseo';
const expr = `(async()=>{${src};window.PASEO.look='${look}';const r=[];for(let i=0;i<3;i++)r.push(await bench('${theme}',${t},400,'pyramid',30));return r})()`;
const r = spawnSync('node', [join(HERE, 'eval.mjs'), expr], { encoding: 'utf8', env: process.env });
console.log(r.stdout.split('\n').filter((l) => !/vida\.js/.test(l)).join('\n'), r.stderr);
