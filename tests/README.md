# Checks for Port Solana

Two scripts that open the game in a browser and check it still works. Run them after changing something.

- `smoke.py`: the game starts, you can walk, drive, sit, wave, open the moves and pause menus, and switch to winter and back. Add `phone` to check the iPhone layout.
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
   python3 tests/app.py
   ```

Each line ends with ALL PASS or names what failed. Screenshots from `smoke.py` land in `tests/out/` (not uploaded to GitHub).

## Before pushing

Run `python3 tools/release.py`. It gives the app a new version number and refreshes the list of files the app keeps, so phones show "New version ready".
