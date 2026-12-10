// PISTA-LAB · altura de la grada y la cubierta del ESTADIO DE NOCHE (noche-geo.js: cubierta a altura constante, sin
// silla de montar). Mismo nombre y firma que saddleY de stadium.js para que todas las piezas del laboratorio cuadren
// con la geometría que de verdad se dibuja; `en` (cuánto es fondo) se ignora.
import { yOf } from '../estadio/noche-geo.js';

export const saddleY = (y) => yOf(y);
