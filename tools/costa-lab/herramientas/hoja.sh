#!/bin/sh
# hoja.sh salida.jpg a.jpg b.jpg …  → pega las capturas en fila (para mirarlas de un vistazo), a media resolución
out="$1"; shift
args=""; n=0
for f in "$@"; do args="$args -i $f"; n=$((n+1)); done
ffmpeg -y -loglevel error $args -filter_complex "hstack=inputs=$n,scale=iw/2:-1" -q:v 3 "$out"
