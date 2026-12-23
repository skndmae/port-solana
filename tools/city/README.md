# Building the city

These scripts turn OpenStreetMap data of Dortmund into `assets/city.json`, the map the game loads.
Map data © OpenStreetMap contributors, available under the Open Database License (ODbL).

- `build_city.py`: the converter (roads, lanes, traffic lights, footpaths, buildings with roofs, parks, water, trees, lamps, benches, parking).
- `common.py`: reads the OpenStreetMap extract.
- `convert_overpass.py`: merges map pieces downloaded from the Overpass API into one extract.
- `fix_trees.py`: moves street trees that the map puts inside a driving lane out to the kerb, and drops parking bays that would put a car through a trunk. `build_city.py` runs it at the end; `python3 tools/city/fix_trees.py assets/city.json` fixes an existing map without rebuilding it.
- `link_stations.py`: names the stations outside the centre extract, links entrances that belong to no station yet, and gives street level stops a sign beside the footpath, so every station works for fast travel. `build_city.py` runs it at the end; `python3 tools/city/link_stations.py assets/city.json` fixes an existing map without rebuilding it.
- `tile_ground.py`: cuts the driving surface, pavements, lawns and squares into the squares the game streams in (needs shapely). `build_city.py` runs it at the end; `python3 tools/city/tile_ground.py assets/city.json` fixes an existing map.
- `data/outer_transit.json`: those outer stations (names from the stops on top of them) and the sign positions.
- `data/centre_osm.json.gz`: the extract for today's map (Dortmund city centre inside the Wallring).

## Needed once

```
python3 -m pip install --user shapely numpy mapbox-earcut
```

## Today's map (city centre)

```
python3 tools/city/build_city.py
```

It writes `assets/city.json`. With the extract in `data/` the result is the same file the game ships.

## The bigger maps

`DORT_BIG=2` builds today's map: 6.5 x 5.8 km, from the harbour to Barop with the FH and TU campus on Emil-Figge-Straße (bounding box lat 51.4840 to 51.5366, lon 7.4050 to 7.4996). `DORT_BIG=1` builds the earlier 5 x 5 km map.

## The 5 x 5 km map

1. Download the map pieces (Overpass API, bounding box lat 51.4914 to 51.5366, lon 7.4274 to 7.4996) as `.json.gz` files.
2. Merge them:
   ```
   python3 tools/city/convert_overpass.py big_osm.json 51.4914,7.4274,51.5366,7.4996 piece1.json.gz piece2.json.gz ...
   ```
3. Build:
   ```
   DORT_BIG=1 DORT_OSM=big_osm.json python3 tools/city/build_city.py
   ```

Then run `python3 tools/release.py` so phones offer the update.

## The official buildings and ground

Since December 2026 every building comes from the state's 3D city model (LoD2: land registry outline, measured height, true roof
surfaces, use) and the colours of roofs and open ground from the official aerial photos. Streets, footpaths, trees, stops, shops and
names still come from OpenStreetMap. The order after `build_city.py` (or on the map before this step):

1. `sh tools/city/official/fetch.sh /tmp/ps-official` downloads the 49 squares of 1 km (about 1.1 GB, delete them afterwards).
2. `cd /tmp/ps-official && python3 <repo>/tools/city/official/extract.py` packs the buildings into `lod2.jsonl.gz` (12 MB).
3. `python3 tools/city/official/buildings.py /tmp/ps-official/lod2.jsonl.gz /tmp/ps-official/dop assets/city.json`
4. `python3 tools/city/official/ground.py /tmp/ps-official/dop assets/city.json assets/tex/ground.jpg`

Needs `numpy shapely pyproj mapbox-earcut opencv-python-headless`.

### Wall colours

They are read from the state's 3D photo model (3D-Mesh, flown from the air) and kept in `data/wall_colours.json.gz`, by official building
number, so step 3 above needs nothing more. To make that file again (needs `numpy pillow shapely` and a C compiler):

```
cd tools/city/official/walls
python3 1_fetch.py /tmp/ps-mesh                                  # about 600 MB, delete it afterwards
python3 2_edges.py /tmp/ps-official/lod2.jsonl.gz /tmp/ps-mesh
python3 3_sample.py /tmp/ps-mesh
python3 4_colours.py /tmp/ps-mesh ../../data/wall_colours.json.gz
```

What to expect: light, beige and grey walls are mostly right, and about half of the brick buildings are recognised as brick. The photos are
overexposed, so white and cream look the same in them, and a building gets one colour even if its sides differ. A colour entered in
OpenStreetMap comes before the one from the photos, and `js/looks.js` before both: to give a building its exact colours, add its address there.
Buildings the photos do not show (mostly garages and sheds) still get a guessed colour.

## Rail station data

The builder retains `ents` (flat entrance x/y pairs) for existing renderers and
adds two arrays. Coordinates use the same game units as `ents`:

- `stations`: `{id, name, aliases, type, x, y, lines, wheelchair}`. `type` is
  `u` (U-Bahn), `s` (S-Bahn), or `h` (H-Bahn), `lines` contains OSM route refs, and names are
  literal strings. Aliases come from `alt_name`, `official_name`, `short_name`,
  `loc_name`, and `old_name` (in that order); `wheelchair` is the station value
  when tagged and otherwise empty.
- `stationEntrances`: `{id, stationId, type, x, y, link}`. `stationId` is a
  station ID or `null` when unresolved/ambiguous; `link` is `osm`, `distance`,
  or `null`; each entrance also carries its own `wheelchair` value when tagged.
  Entrance IDs are `<node|way>/<OSM ID>`; station IDs are
  `<node|way|relation>/<OSM ID>:<u|s|h>` so an interchange has separate modes.

Sources: `railway=station|halt`, `public_transport=station`, and
`public_transport=stop_area` relations. Mode evidence comes from
`station=subway|light_rail|s_bahn`, `subway=yes`, `s-bahn=yes`, subway entrance
members, and route membership (`route=subway|light_rail|tram` with U refs;
`route=train` with S-number refs; `station=monorail`, `monorail=yes`, and
`route=monorail` identify H-Bahn records). Generic train stations are not automatically
classified as S-Bahn. Stop areas use a matching station feature's ID and name
when available, otherwise the relation's ID/name and mean member coordinate.
Distinct OSM features are never merged just because their names or positions
match. Station metadata includes names, modes, positions and line refs.
Nested relation coordinates are traversed with cycle protection. If a stop area
contains multiple same-mode station features, the stop-area relation ID is used
as the station identity and the builder reports the competing feature IDs.

Node and way entrances (`railway=subway_entrance|train_station_entrance`) first use explicit
stop-area membership and dedicated `station`, `station:ref`, or `ref:station`
references matching OSM IDs or station refs (`ref`, `ref:IFOPT`, `ref:station`).
Only entrances with no explicit relationship may use the distance fallback:
nearest same-mode station within **180 real metres**, provided the next nearest
station is at least **75 metres farther away**. Explicit conflicts and unresolved
references stay unlinked, as do ambiguous distance matches. The build prints
station counts and lists of unnamed stations, unlinked entrances, duplicate
same-mode names (retained for inspection), and multiple explicit matches.

For the shipped 6.5 x 5.8 km coordinate frame, regenerate with:

```
DORT_BIG=2 python3 tools/city/build_city.py
```

The checked-in centre extract is smaller than the currently shipped larger city:
its station pass currently produces 22 stations (19 U-Bahn, 3 S-Bahn) and 63
entrances, versus 111 legacy entrances in the shipped asset. It can supply the
station arrays for matching coordinates, while preserving the larger asset's
existing roads and city coverage. Stations beyond the extract remain absent
until a matching larger extract is supplied through `DORT_OSM`, except for the
four campus stops in the supplement and the ten outer stations that
`link_stations.py` adds (36 stations and 124 entrances in the shipped map). The
`campus_transit.json` supplement preserves four OSM-identified stops in the
expanded map: Dortmund Universität (S1), Universität S, Campus Nord, and
Technologiezentrum. Their node IDs and coordinates come from the OSM map API;
H-Bahn line refs are H1/H2/H3/HB5/HB7. Their station coordinates come from the
mapped nodes; access positions are snapped to nearby walk edges in the expanded
map geometry so arrival uses the normal surface safety checks. Use
`DORT_OUT=/tmp/city.json` to inspect a rebuild.
