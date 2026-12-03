# La gente del paseo

Personas instanciadas con esqueleto en la GPU para `tools/costa-lab/`. Material: Quaternius «Universal Base
Characters» y «Universal Animation Library» (CC0), leídos de `tools/lucia-lab/third_party/` sin tocarlos.

- `bake.py` — Blender 5.1 sin ventana. Cuece `out/people/`.
- `crowd.js` — módulo ES (solo recibe `THREE`): `loadPeople`, `createCrowd`, `makeOutfit`, `rng`.
- `preview.html` — banco de pruebas. `herramientas/shot.mjs` — capturas con Chrome sin ventana.

## Regenerar

```
nice -n 10 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/costa-lab/people/bake.py
```

Tarda unos segundos. Opciones tras `--`: `--only m|f`, `--l1 1150` (triángulos del cuerpo lejano), `--jog 2.0`,
`--run 2.62` (zancadas en metros), `--out carpeta`. Imprime por clip lo que delata a un muñeco: giro del pecho,
cabeza, braceo, codo, distancia de las manos al centro, rebote de la cadera, tirones y resbalón de los pies.

## Qué sale (1.405 KB)

| archivo | KB | qué es |
|---|---|---|
| `people.bin` | 1.355 | vértices e índices de 2 cuerpos × 2 niveles + poses en half-float (330 columnas) |
| `people.json` | 5 | cabecera: desplazamientos, medidas del cuerpo, clips, peinados |
| `skin_m.jpg`, `skin_f.jpg` | 23 + 20 | dibujo de la piel 512² (la ropa interior pintada va borrada) |
| `eye.jpg` | 2,5 | ojos 128² |

Triángulos (en el archivo van todos los peinados; cada persona dibuja uno, los demás se colapsan en el vértice):

| cuerpo | L0 en archivo | L0 por persona | L1 en archivo | L1 por persona |
|---|---|---|---|---|
| m | 20.587 | 15.300–17.400 (+1.034 con barba) | 2.689 | 1.500–1.940 (+89 con barba) |
| f | 23.629 | 16.100–18.600 | 3.399 | 1.500–2.020 |

El pelo de L1 lleva ahora 238–760 triángulos por peinado (antes 110–320): a 5–9 m ya no se ve deshilachado.

## Formato

**Vértice, 24 bytes**: posición i16×3 normalizada a la caja (`center` ± `extent`) · parte u8 (0 cuerpo, 1 pelo,
2 ceja, 3 ojo) · sel u8 (0 siempre; 1–8 peinado; 9 barba) · normal octaédrica i8×2 · ao u8 · sombra del mechón u8 ·
uv u16×2 · 4 huesos u8 · 4 pesos u8. Índices u16.

**Poses**: textura RGBA16F, 22 huesos × 2 filas (cuaternión xyzw; traslación). Por clip, `n` columnas de pose, una
de cierre (repite la primera, para interpolar LINEAR sin salto) y una con la **pose media** del ciclo (con ella se
varía el braceo y el rebote por persona). Las matrices ya llevan la inversa de reposo y están en el espacio de three
(Y arriba, mirando a +Z): `p' = R·(p − center) + t`. Los dedos van cocidos en la malla, cada uno con su curva (índice
más abierto, meñique más recogido, pulgar suelto): no hay huesos de dedos.

**Instancia**: 36 números = 9 vec4 (`iA`…`iI`; antes 7). Con los del vértice son 15 atributos: no cabe ni uno más
(el tope de WebGL2 es 16); quedan dos números libres en `iI`.

**Ropa**: no hay modelos de ropa ni campos cocidos por vértice. Las prendas se deciden por píxel a partir de la
posición de reposo y de las medidas del cuerpo que van en `people.json` (`landmarks`), y la tela gana volumen en el
sombreador de vértices. Así los bordes salen limpios en L0 y en L1. Sentado (clips de tipo `sit`), `update()` sube el
bajo de la camiseta a la cadera: el faldón va cosido al muslo y dejaba una «cola» sobre el regazo.

## Clips

Velocidad natural = zancada / duración. Hay que mover a cada persona a esa velocidad (±10 %) y pasar esa misma
velocidad en `speed`: la fase avanza con la distancia y el pie de apoyo no se mueve (resbalón medido: 0,00–0,04 mm).
`crowd.speedOf(body, clip, scale)` la da ya escalada.

| clip | zancada m (m / f) | duración s | velocidad m/s (m / f) | pasos/min |
|---|---|---|---|---|
| `walk` (paseo tranquilo) | 1,303 / 1,268 | 1,15 | 1,13 / 1,10 | 104 |
| `brisk` (paso vivo) | 1,441 / 1,401 | 1,00 | 1,44 / 1,40 | 120 |
| `jog` (trote suelto) | 2,000 / 1,910 | 0,714 | 2,80 / 2,67 | 168 |
| `run` (carrera) | 2,620 / 2,502 | 0,680 | 3,85 / 3,68 | 176 |

La zancada es por ciclo (dos pasos) y se multiplica por `scale`.

Quietos (la fase avanza con el tiempo: una vuelta cada `dur` segundos):

| clip | `dur` s | qué hace | cómo se coloca |
|---|---|---|---|
| `idle` | 7,5 | de pie, cambia el peso y mira a los lados | — |
| `talk` | 11,73 | habla con las dos manos media vuelta y escucha la otra media | cara a cara con un `talk2` |
| `talk2` | 11,73 | el complementario: escucha (asiente, cabeza ladeada) cuando `talk` habla, y luego habla con una mano | **misma fase** que su `talk` |
| `sit` | 6 | sentado derecho, manos en los muslos | banco |
| `sit2` | 7 | recostado, tobillos cruzados, brazo izquierdo sobre el respaldo | banco |
| `sit3` | 8 | echado adelante, manos entre las rodillas, mirando al suelo | banco |
| `lean` | 9 | de pie, antebrazos sobre la barandilla, tronco 29–30° adelante, mira el mar | tubo: `rail` 0,38 |
| `phone` | 8 | de pie, peso en una pierna, antebrazo derecho arriba, cabeza baja | — |
| `stretch` | 8 | estira el gemelo: manos en el tubo, pierna derecha atrás con el talón en el suelo | tubo: `rail` 0,62 |

Medidas para colocarlos, en `people.json` → `bodies.<m|f>.clips.<clip>`, en metros **a escala 1**:

- `rail`: del origen de la persona (el punto que colocas con `x`, `z`) al eje del tubo, hacia donde mira. `railH`:
  altura del eje (1,10; tubo de unos 5 cm). `lean` lleva además `lean` (grados del tronco).
- `seat`: altura a la que queda de verdad la nalga (0,45 / 0,44 / 0,47 para `sit` / `sit2` / `sit3`): el banco va
  siempre a 0,45. `back` (0,19): del origen al pie del respaldo, hacia atrás. Con el respaldo tumbado 16° hasta 0,93 m,
  su borde queda a 0,33 m detrás del origen; la muñeca de `sit2` descansa en (0,50 a su izquierda · 0,30 atrás · 0,96 alto).
- Las manos y la nalga solo casan con el tubo y el banco a `scale: 1`. Cada 1 % de escala son 1,1 cm de error en la
  mano y 0,45 cm en el asiento: con 0,97–1,03 aún cuela; más allá, no.

Lo que se le hace a la biblioteca (que anda y corre como un videojuego):

- **Andar**: tronco erguido (venía 9° encorvado), cabeza sobre los hombros y mirando al frente, pecho que gira ±3°
  (±4,5° en paso vivo), braceo corto (±10° / ±14°) con los brazos a 9–10° del cuerpo y la muñeca algo retrasada
  respecto al antebrazo, pies a ±7 cm del centro (venían a ±11,6, de vaquero). Pisada: el pie se levanta antes de
  entrar, entra de talón con la puntera 20–23° arriba y la rodilla casi recta, rueda a plano y despega levantando el
  talón 58–62° con los dedos planos. La cadera sube 3,5 cm.
- **Trote** (de `Jog_Fwd_Loop`): apoyo del 38 % del ciclo, piernas a 0,46 de la amplitud del clip (pies bajos, poco
  vuelo), codo a 98° con braceo corto (±13°), tronco 2° adelante, cadera que sube 4,8 cm.
- **Carrera** (de `Sprint_Loop`, ya no del mismo clip que el trote): apoyo del 20 %, vuelo visible, rodilla delantera
  alta y talón trasero arriba, codo a 90° con braceo de ±18°, tronco 7,5° adelante, cadera que sube 10 cm.
- **Quietos**: pies clavados con cinemática inversa, respiración y cambio de peso lento. Los de banco y tubo se
  construyen sobre `Sitting_Idle_Loop` e `Idle_Loop` llevando pelvis, pies y muñecas a su sitio.

## Por persona (`setInstance`)

Todo es opcional y se suma a lo que ya había (sitio, rumbo, escala, clip, atuendo). `setInstance` solo cambia los
campos que le pasas: lo demás se queda como estaba (para dejar de mezclar hay que pasar `mix: 0`).

| campo | unidad | por defecto | qué hace |
|---|---|---|---|
| `swing` | × | 1 | braceo (0,6–1,3) |
| `lean` | grados | 0 | tronco adelante (+) |
| `bounce` | × | 1 | rebote de la cadera |
| `asym` | −0,3…0,3 | 0 | un brazo bracea más que el otro |
| `clip2` | nombre | `null` | segundo clip que se mezcla con `clip` |
| `mix` | 0…1 | 0 | 0 = solo `clip`, 1 = solo `clip2`. A 0 no se lee la segunda pose |
| `phase2` | vueltas | 0 | fase de `clip2`; `update(dt)` la avanza sola: con la distancia (`speed`) si `clip2` anda, con el tiempo si está quieto |
| `look` | radianes | 0 | cabeza girada a SU izquierda (+) o derecha (−); útil ±0,9; 45 % lo pone el cuello |
| `nod` | radianes | 0 | cabeza hacia abajo (+); útil 0…0,5 |

`makeOutfit` reparte `swing`, `lean`, `bounce` y `asym` (0,72–1,22 · −1…2,5° · 0,8–1,2 · ±0,15). `build` solo
ensancha: a lo largo cambiaría la zancada. La mezcla es de poses (cuaterniones por hueso), vale en L0, L1 y en la
multitud de sombras (`share`), y con `mix` entre 0 y 1 los pies ya no están clavados: úsala para transiciones
cortas (0,3–0,6 s) o entre clips quietos. `look` y `nod` se suman a lo que ya haga el clip con la cabeza.

## Coste

Mac M3 Pro, Chrome sin ventana, 1600×900 con MSAA ×4, leyendo un píxel para obligar a terminar el dibujo
(`gl.finish` en Chrome no espera): 6 personas en L0 + 34 en L1 con sus sombras aplastadas, 0,97 ms por fotograma
(0,9 antes de los 9 vec4), y 1,0–1,1 ms con las 40 mezclando dos clips y girando la cabeza; la medida baila
±0,3 ms entre tandas. `P.bench()` en la consola de `preview.html?view=paseo&l0n=6`.

En `preview.html`, `P.set({ ex: [{ clip2: 'idle', mix: 0.5 }, { look: 0.9 }] })` reparte campos extra por persona
(en rueda) para probar mezclas y miradas; `view=fases&clip=lean` dibuja el tubo o el banco de cada clip.

## Lo que sigue tosco

- La ropa es piel hinchada: sin arrugas de verdad, la manga larga y el pantalón ancho quedan acartonados y de
  cerca el bajo de la camiseta es una sombra, no una tela que cuelga. Al correr, el bajo se quiebra sobre el muslo.
- Las caras son las de la biblioteca (estilizadas, sin expresión ni parpadeo). En L1 los ojos son dos manchas.
- Manos: los dedos ya no son un rastrillo pero siguen sin moverse; quien se apoya o mira el móvil no agarra nada
  (no hay móvil: es la postura).
- `lean`: los antebrazos cruzan el tubo y las manos cuelgan cruzadas; de frente convence, de perfil el codo queda
  algo alto y las rodillas un poco flexionadas. El antebrazo se mete unos 2 cm en el tubo.
- `sit2`: el brazo del respaldo sale recto hacia un lado; sin el respaldo de verdad no se ha podido comprobar el
  contacto. `sit3` apoya las manos entre las rodillas, no los antebrazos enteros en los muslos.
- `phone`: la mano queda en puño frente al pecho y la pierna libre algo metida hacia dentro.
- `run`: la cadera sube 10 cm (algo saltarín) y el braceo sigue siendo más corto que el de un corredor rápido.
- `talk` y `talk2` repiten el mismo gesto en sus cuatro tandas; a los 12 s se nota el bucle.
- Sin oclusión cocida ni sombras propias: axilas y entrepierna quedan planas con sol de frente.
- `swing` mezcla hacia la pose media: por debajo de 0,6 el brazo se acorta un poco; `lean` gira desde la cadera
  de pie y no sirve sentado.
- No hay giros ni arranques propios: con `clip2`/`mix` se puede pasar de andar a quieto, pero durante la mezcla los
  pies resbalan unos centímetros.
