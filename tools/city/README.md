# Building the city

These scripts turn OpenStreetMap data of Dortmund into `assets/city.json`, the map the game loads.
Map data © OpenStreetMap contributors, available under the Open Database License (ODbL).

- `build_city.py`: the converter (roads, lanes, traffic lights, footpaths, buildings with roofs, parks, water, trees, lamps, benches, parking).
- `common.py`: reads the OpenStreetMap extract.
- `convert_overpass.py`: merges map pieces downloaded from the Overpass API into one extract.
- `fix_trees.py`: moves street trees that the map puts inside a driving lane out to the kerb, and drops parking bays that would put a car through a trunk. `build_city.py` runs it at the end; `python3 tools/city/fix_trees.py assets/city.json` fixes an existing map without rebuilding it.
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
