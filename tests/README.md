# Checks for Port Solana

Scripts that open the game in a browser and check it still works. Run them after changing something.

- `smoke.py`: the game starts, you can walk, drive, sit, wave, open the moves and pause menus, and switch to winter and back. Add `phone` to check the iPhone layout.
- `stations.py`: fast travel. Every station can be reached and left again, the action button picks the right thing next to an entrance, and there are no trains during a police chase. Add `phone` for an iPhone held sideways.
- `minimap_heading.py`: the white arrow on the minimap points where the player looks.
- `streets.py`: streets have their asphalt everywhere on the map.
- `story.py`: the story. The rules for the five endings, then chapter 2 played from start to finish by a test player (it follows the car, runs the races and wins the fight, so it takes several minutes). Add `other` to play it with the opposite choices.
- `story3.py`: chapter 3, once for each owner of the black book: `mae`, `ilka` or `me`. Add mission names to play only those, for example `story3.py mae c3m9,c3m10`.
- `story4.py`: chapter 4, once for each answer to the big decision about Lio: `protect`, `hand` or `use`. Mission names work here too.
- `story5.py`: chapter 5, with the same three roads. Each one also ends on another side: Mae's, your own, or Sabine Voss's.
- `park.py`: free play in the Westfalenpark: up the Florianturm, a telescope, down again, the chairlift. Add `phone` for a touch screen.
- `camera.py`: zoom, tilt, every view, through your own eyes on foot and at the wheel. Add `phone` for two fingers on a touch screen.
- `fixes.py`: things that went wrong once (starting over, switching heroes in a car, trams, photos, landmarks on the GPS, ending a mission half way, shadows that hang behind and more), so they do not come back.
- `drive.py`: driving on a phone. The stick is calm near the middle, the camera turns with the car, nothing keeps moving when no finger is on the glass (also when the phone never said that it left), a keyboard steers as before, and no bench, lamp or bus shelter stands on the roadway.
- `again.py`: the page is killed in the middle of the game, the way a phone does it when the memory runs out. It has to come back to the same spot, the same car and the same stage of a job.
- `app.py`: the home-screen app parts (kept on the device, works offline, save code, "New version ready").

## Run them on a Mac

1. Open Terminal (Cmd+Space, type Terminal, press Enter).
2. One time only, install the browser driver:
   ```
   python3 -m pip install --user playwright
   python3 -m playwright install chromium
   ```
3. Each time:
   ```
   cd "/Users/maede/OneDrive - FH Dortmund/Games/port-solana"
   python3 tests/smoke.py
   python3 tests/smoke.py phone
   python3 tests/stations.py
   python3 tests/minimap_heading.py
   python3 tests/streets.py
   python3 tests/story.py
   python3 tests/story.py other
   python3 tests/story3.py mae
   python3 tests/story3.py ilka
   python3 tests/story3.py me
   python3 tests/story4.py protect
   python3 tests/story4.py hand
   python3 tests/story4.py use
   python3 tests/story5.py protect
   python3 tests/story5.py hand
   python3 tests/story5.py use
   python3 tests/park.py
   python3 tests/park.py phone
   python3 tests/camera.py
   python3 tests/camera.py phone
   python3 tests/fixes.py
   python3 tests/drive.py
   python3 tests/again.py
   python3 tests/app.py
   ```

Each line ends with ALL PASS or names what failed. Screenshots from `smoke.py` land in `tests/out/` (not uploaded to GitHub).

## Before pushing

Run `python3 tools/release.py`. It gives the app a new version number and refreshes the list of files the app keeps, so phones show "New version ready".
