# RITMUP · recursos de los escenarios realistas

Cielos, texturas y ramas de los escenarios Costa, Desierto, Neón, Túnel, Bosque y Navidad
(`js/player/scene3d/themes/`). Los prepara `tools/world/build-assets.py` a partir de las descargas originales.

No van en el precache: el service worker los guarda en la caché `br-world` la primera vez que se elige cada
escenario, y no los vuelve a pedir. **Si cambias un archivo, cámbiale el nombre**, o los iPhone que ya lo tengan
seguirán usando el viejo.

## Origen y licencias

Todo es **CC0** (dominio público) de [Poly Haven](https://polyhaven.com), salvo `costa/water_nor.jpg`.

| Escenario | Archivo | Origen |
|---|---|---|
| Costa | `sky.jpg`, `env.jpg` | HDRI «Blouberg Sunrise 2» (recorte del panorama tonemapped) |
| Costa | `paving_*` | textura «Rectangular Paving» |
| Costa | `beach_*` | textura «Damp Beach Sand» |
| Costa | `dune_*` | textura «Coast Sand 01» |
| Costa | `water_nor.jpg` | `examples/textures/waternormals.jpg` de three.js r186 (licencia MIT) |
| Desierto | `sky.jpg`, `env.jpg` | HDRI «Qwantani Night (Pure Sky)» |
| Desierto | `sand_*` | textura «Aerial Sand» |
| Desierto | `road_*` | textura «Asphalt 02» |
| Neón | `sky.jpg`, `env.jpg` | HDRI «Shanghai Bund» |
| Neón | `road_*` | textura «Asphalt 02» |
| Neón | `facade_*` | textura «Concrete Tile Facade» |
| Neón | `walk_*` | textura «Patterned Paving 02» |
| Túnel | `env.jpg` | HDRI «Shanghai Bund» (solo reflejos) |
| Bosque | `sky.jpg`, `env.jpg` | HDRI «Kloofendal Misty Morning (Pure Sky)» |
| Bosque | `floor_*` | textura «Forest Floor» |
| Bosque, Navidad | `branch.webp`, `bark.jpg` | modelo «Fir Tree 01»: ramitas recortadas de su atlas `twig_diff` y `twig_alpha`, y su corteza `bark_diff` |
| Navidad | `sky.jpg`, `env.jpg` | HDRI «Kloppenheim 07 (Pure Sky)» |
| Navidad | `snow_*` | textura «Snow 02» |

Los rótulos de Neón (HOTEL, BAR, CINE…) se dibujan en la app. No hay marcas reales.

## Escenarios de siempre con texturas de foto (web 1.14)

| Escenario | Archivo | Origen |
|---|---|---|
| Carrera | (usa `neon/`) | cielo «Shanghai Bund», asfalto «Asphalt 02», aceras «Patterned Paving 02», fachadas «Concrete Tile Facade» |
| Estadio | `tartan_*` | textura «Rubberized Track» |
| Estadio | `grass_*` | textura «Leafy Grass» |
| Cordillera | `rock_*` | textura «Aerial Rocks 02» |
| Cordillera | `snow_*` | textura «Snow 02» |
| Aurora | (usa `desierto/sky.*`) | HDRI «Qwantani Night (Pure Sky)»: estrellas y Vía Láctea |
| Halloween | `mud_*` | textura «Forest Floor» |
| Grafito | `floor_*` | textura «Smooth Concrete Floor» |
| Box (AMRAP) | `tex/caucho*` | textura «Rubber Tiles» (Amal Kumar) |
| Box (AMRAP) | `tex/pista*` | textura «Rubberized Track» (Charlotte Baglioni) |
| Box (AMRAP) | `tex/ladrillo*` | textura «Red Brick 03» (Rob Tuytel) |

El resto del Box (`box/mod-*.bin`, `cinta.bin`, `lm.jpg`, `env.png`, `meta.json`) es geometría y luz propias, modeladas y
horneadas en Blender con `tools/box-bake/`.


## Ciudades reales (prototipos ocultos: Berlín, Berlín 10 km y Madrid)

`ciudad/<ruta>/` (`route.json` y los trozos `c<k>.json`): calles, edificios con su altura, parques, fuentes, árboles y
farolas de **OpenStreetMap**. **© colaboradores de OpenStreetMap**, datos bajo licencia
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) (https://www.openstreetmap.org/copyright). Estos JSON son
una base de datos derivada: se publican con la misma licencia ODbL. La escena muestra «© OpenStreetMap» en una esquina.
Los genera `tools/ciudad/bake.mjs` con las consultas `tools/ciudad/*.overpassql`. Los árboles de parques y bulevares
que OSM no tiene uno a uno los siembra el script, y las fuentes de Cibeles y Neptuno se ponen a mano.
Texturas y cielo: los de Neón, Costa y Bosque (CC0, ver arriba). El público y las hojas se dibujan en la app.

## Lucía (`assets/world/lucia/`)

- Cuerpo base y esqueleto: «Universal Base Characters» (Superhero Female), **Quaternius**, CC0 — https://quaternius.com/packs/universalbasecharacters.html
- Animaciones (reposo, hablar, andar, trote, sprint): «Universal Animation Library», **Quaternius**, CC0 — https://quaternius.com/packs/universalanimationlibrary.html
- La conversión a androide (carcasa, juntas, máscara, pecho con marcador de pulso, pelo, zapatillas), la sala y la cinta son propias
  (`tools/lucia-lab/`). `voz.json` es la envolvente de volumen de los clips del pack de voz `audio/packs/lucia/` (no contiene audio).
- Lucía nueva (beta, Perfil › Laboratorio): manos (en `lucia7.bin`) de **MakeHuman**, CC0 — http://www.makehumancommunity.org ·
  carrera y marcha (`carrera.bin`, `andar.bin`): capturas de corredoras en cinta de **Riglet et al. (2024)**, figshare 25592865, CC0 ·
  final (`final.bin`): **CMU Graphics Lab Motion Capture Database**, http://mocap.cs.cmu.edu (uso libre; financiada por la NSF, EIA-0196217)
- La nave (`nave-1/`): puente grúa, conductos, tuberías, lámparas, cables, chapa y hormigón de **Poly Haven**, CC0 — https://polyhaven.com.
  La construye y hornea `tools/lucia-lab/salas/hornear-nave.py`

## Lucía humana · «Respirar» y «Nave con Lucía» (`assets/world/lucia-humana-3/`)

Sale en `themes/respira.js` y `themes/nave-lucia.js`. Se hace en `tools/respira-lab/humana/` (rama del taller) y se junta con `empaqueta.mjs`; si cambia un
archivo ya publicado, subir el número de la carpeta: la app los guarda sin conexión.

- Cuerpo y manos (`lucia.bin`): **MHR, Momentum Human Rig v1.2.2, de Meta** — https://github.com/facebookresearch/MHR, **Apache License 2.0**
  (copia en `LICENSE-MHR.txt`). Modificado: forma, postura, malla y pesos pasados al esqueleto de Lucía.
- Cabeza, pala de las zapatillas (`shoes05`, modificada) y base de la piel (`young_caucasian_female2`): **MakeHuman**, CC0.
- Cara, piel, manos y ropa (`*.webp`): fotos de una mujer ficticia generadas con IA (ChatGPT), retocadas. No es una persona real.
- El relieve de la cara y del cuerpo sale de esas fotos con **Marigold** (ETH Zúrich, Apache License 2.0), afinado a mano.
- Suela, cordones y dibujo de las zapatillas, y los logos RITMUP de la ropa: propios.
- La nave (`nave/`): chapa `worn_corrugated_iron` y hormigón `concrete_wall_007`, de **Poly Haven**, CC0 (https://polyhaven.com), con la luz de la sala horneada aparte
  (`nave-hd.py`).
- Pelo, tela, luz y movimiento del cuerpo: propios. La carrera es la de Lucía (Riglet et al., CC0).

## Costa nuevo · paseo a la hora dorada (`assets/world/paseo/`, beta en Perfil › Laboratorio)

El código sale de `tools/costa-lab/` con `tools/costa-lab/herramientas/a-la-app.sh` (no editar la copia de la app). Si
cambia un binario ya publicado, subir `REV` en ese guion: las carpetas llevan la revisión en el nombre (`people-1`, `cars-1`).

- **Coches** (`cars-1/cars.bin`, `atlas.webp`, `atlas_m.webp`): «Generic passenger car pack», de **Comrade1280**, licencia
  **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/) —
  https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5. Cambios: ocho de los diez
  coches, mallas soldadas y aligeradas, un solo atlas, pintura pasada a gris para teñirla por coche
  (`tools/costa-lab/cars/bake.py`). Son coches sin marca. **La licencia obliga a nombrar al autor**: está en Perfil › Acerca de › Créditos.
- **Personas** (`people-1/people.bin`, `skin_m.jpg`, `skin_f.jpg`, `eye.jpg`), todo **CC0**:
  - Cuerpo base, ojos, cejas (`eyebrow001`, `eyebrow010`) y pestañas (`eyelashes01`): **MakeHuman** (MakeHuman Community;
    titulares al liberarlo a CC0 en 2020: Joel Palmius, Jonas Hauquier y Data Collection AB), paquetes «makehuman system
    assets», «eyebrows01» y «eyelashes01» — https://static.makehumancommunity.org/assets/assetpacks.html
  - Piel (`toigo_light_skin_male_bronze`, `toigo_light_skin_female_bronze`): autor **toigo**, paquetes «skins01» y «skins02»
    (CC0) de la misma página. Cejas y pestañas van pintadas sobre esa piel; pezones repintados.
  - Generado con el complemento MPFB 2.0.18 para Blender (https://extensions.blender.org/add-ons/mpfb/; GPL: solo
    herramienta, no se distribuye nada suyo).
  - Esqueleto, animaciones (andar, trote, correr, sentarse, bici…), pelo y barba: «Universal Base Characters» y «Universal
    Animation Library», **Quaternius**, CC0 — https://quaternius.com/packs/universalbasecharacters.html y
    https://quaternius.com/packs/universalanimationlibrary.html
  - Cocido con `tools/costa-lab/people/bake_mh.py` (que usa `bake.py`).
- Losas, arena, asfalto y agua: las texturas de Costa y Neón de arriba (CC0 y MIT).
- Lo demás (palmeras, edificios, mobiliario, bicis, señal, cielo y luz) se genera por código en la app.

