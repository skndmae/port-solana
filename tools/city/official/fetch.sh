#!/bin/sh
# Downloads the official 3D buildings (LoD2) and aerial photos for the map from Geobasis NRW, 1 km square by square.
# Both are under Datenlizenz Deutschland - Zero - Version 2.0.   Usage: sh fetch.sh /tmp/ps-official
set -e
mkdir -p "$1/lod2" "$1/dop"; cd "$1"
for e in 389 390 391 392 393 394 395; do for n in 5704 5705 5706 5707 5708 5709 5710; do
  [ -s lod2/$e-$n.gml ] || curl -sS --fail --retry 4 --compressed -o lod2/$e-$n.gml "https://www.opengeodata.nrw.de/produkte/geobasis/3dg/lod2_gml/lod2_gml/LoD2_32_${e}_${n}_1_NW.gml"
  [ -s dop/$e-$n.jpg ] || curl -sS --fail --retry 4 -o dop/$e-$n.jpg "https://www.wms.nrw.de/geobasis/wms_nw_dop?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=nw_dop_rgb&STYLES=&CRS=EPSG:25832&BBOX=${e}000,${n}000,$((e+1))000,$((n+1))000&WIDTH=1429&HEIGHT=1429&FORMAT=image/jpeg"
  echo "$e $n"
done; done
