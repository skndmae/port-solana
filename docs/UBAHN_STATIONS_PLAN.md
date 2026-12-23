# U-Bahn and S-Bahn stations with fast travel

## Goal

Build recognizable Dortmund U-Bahn and S-Bahn station entrances that the player can approach, interact with, and use to travel between stations. Start with the U-Bahn network; keep the data model open to S-Bahn stations as a separate transport type.

## Implementation plan

### 1. Preserve named stations and link entrances in the city data pipeline

- Extend `tools/city/build_city.py` so the generated `assets/city.json` retains named railway stations and station metadata instead of exporting subway and train entrances as anonymous coordinate pairs.
- Collect U-Bahn station features and S-Bahn station features separately. Preserve stable station IDs when OSM IDs are available, names, transport type, and coordinates.
- Link each entrance to its parent station using explicit OSM station/stop-area membership or station references when present. Use a documented spatial fallback only when the source data has no explicit relationship; avoid silently merging nearby but distinct stations.
- Export station records and entrance-to-station links in a compact schema. Keep the existing `ents` field temporarily if other code depends on it, then migrate consumers and remove it only after confirming it is unused.
- Add validation/reporting to the build output for unnamed stations, unlinked entrances, duplicate stations, and entrances linked to more than one station.
- Rebuild `assets/city.json` from the checked-in OSM extract and document the schema and source tags in `tools/city/README.md`.

### 2. Add station records to the runtime city model

- Parse and expose typed station and entrance objects from `assets/city.json` in `js/city.js`.
- Provide helpers to find stations, list entrances for a station, and resolve a station by ID.
- Reuse the same station records for visuals, GPS/search, interaction, and fast travel so their names and coordinates stay consistent.

### 3. Render recognizable station landmarks

- Add the supplied blue-and-white U sign image (`assets/u-bahn-sign.png`) to the streamed station entrance visuals.
- Place and orient the sign at each linked U-Bahn entrance, with a collision-free post or frame and scale appropriate to the existing street geometry.
- Reuse the code-built entrance geometry for stairs/railings and add simple variation where source data indicates multiple entrances or accessibility features.
- Add station name and line information to the entrance where available; keep S-Bahn visuals distinct (for example, an S marker) rather than using the U sign.
- Ensure station meshes are assigned to city tiles and unload with them, matching the existing streamed street-furniture pattern in `js/gfx.js`.

### 4. Add approach interaction and destination selection

- Detect when the player is on foot and within interaction range of a station entrance; do not activate while in a car, seated, in a cutscene, or during a mission state that disallows interaction.
- Integrate with the existing contextual action button and `E`/`F` keyboard action flow rather than introducing a separate control convention.
- On interaction, open a station travel panel showing destination names and transport type. Initially list reachable U-Bahn stations; include S-Bahn only after S-Bahn records and travel rules are ready.
- Show the destination distance or line where available, and provide cancel/back behavior consistent with existing pause/map dialogs.
- Prevent selecting the station the player is already at and handle stations without a usable entrance gracefully.

### 5. Implement fast travel

- On destination selection, place the player at a safe surface-level arrival point linked to the destination entrance, oriented toward the street and adjusted to avoid buildings, traffic, and collision circles.
- Clear or safely resolve carried state such as car occupancy, active movement, camera targeting, and transient interactions before teleporting.
- Update camera position/yaw, nearby city streaming, NPC population, and minimap/GPS state after travel.
- Do not simulate underground train movement in the first version; present the interaction as entering the station and arriving at the selected stop. This keeps the feature focused while preserving a path to animated trains later.
- Keep U-Bahn and S-Bahn route eligibility separate so later line-specific travel rules can be added without changing station identity.

### 6. Add station search and navigation

- Add named stations and aliases to `js/gps.js` using the shared station records.
- Let GPS route to the surface entrance for each station; keep teleport destinations in the interaction panel, not implicit in ordinary GPS route selection.
- Add station markers to the map/minimap only if they remain legible at the current icon density.

### 7. Verify and release

- Validate the generated station schema and all entrance links against the OSM extract.
- Check representative central, interchange, and outer-area stations for correct name, sign orientation, approach point, and arrival point.
- Manually verify approach interaction, destination selection, cancellation, teleportation, and continued walking/driving after arrival on desktop and phone layouts.
- Check that streamed station visuals appear/disappear with their tiles and that the service worker asset list includes the supplied sign image when preparing a release.
- Update README credits/asset notes for the supplied station sign and document the fast-travel controls.

## Data and implementation notes

- The current city builder writes subway entrances (`railway=subway_entrance`) and train station entrances (`railway=train_station_entrance`) into one flat `ents` coordinate array. It currently does not preserve station names or parent relationships for those entrances.
- The current city builder filters underground/tunnel rail geometry from `railLines`; U-Bahn fast travel should therefore use station/entrance records rather than depend on the surface rail mesh.
- Existing interaction patterns are in `js/game.js`; streamed entrance geometry and street furniture are in `js/gfx.js`; GPS place indexing is in `js/gps.js`.
- Keep the user-provided sign file at `assets/u-bahn-sign.png` as the visual source for the U-Bahn marker.
