# Port Solana

A GTA-style open-world game that runs in the browser, set in a city built from the real street plan of Dortmund: about 6.5 x 5.8 km, from the harbour in the north to Westfalenpark, its tower and the Solana Arena in the south, and west to Barop with the FH and TU campus on Emil-Figge-Straße.

Play it here: https://skndmae.github.io/port-solana/

## Play it like an app

- On iPhone or iPad: open the link in Safari, tap Share, then Add to Home Screen. It opens full screen, and after the first visit the game is kept on the device, so it starts fast and even works without signal.
- When a new version is out, a green "New version ready" message appears on the title screen, in the pause menu or while you roam freely (never during a mission). Tap it to restart into the new version.
- A phone sometimes closes a page in the middle of the game, because it needs the memory for something else. The game then goes straight back to where you were: the same spot, the same car, the same stage of the job. If you leave by yourself, the title screen comes as always, and whoever you played last goes on from the same place (for two hours).
- The home-screen app keeps its own save. To bring your progress over, open Pause, Copy save code, then in the other place Pause, Paste save code.

## How to play

- Desktop: WASD or arrows to walk and drive, Shift to run, E to get in or out, talk, shop, buy food or take a wallet. Space or click attacks, Q or 1 to 6 switch equipment. In a car: Space drifts, H honks. R radio, M map, P pause.
- The camera is yours: the mouse wheel, two fingers or + and - zoom, dragging turns and tilts from straight above to looking up from the pavement, and it stays the way you set it (on foot and in the car separately, saved with your game). The CAM button has every view as a button: with you in the picture, through your own eyes, from above, from below. On a keyboard, C goes through the views and Z looks ahead again. Zoom all the way in, then a bit further, and you are in your own head.
- Through your own eyes in a car you sit at the wheel: your hands turn it, the speedometer and the map screen work, the mirror shows what is behind you and your partner sits next to you. On a computer the mouse then looks around by itself; Esc lets go of it, a click in the picture takes it again.
- Fast travel: walk up to a U-Bahn, S-Bahn or H-Bahn sign, press E or F (or tap the button that now says U-BAHN, S-BAHN or H-BAHN) and pick a station. It works on foot, outside missions and while your partner is not with you, and not while the police are after you.
- On foot: hold H to surrender, G to eat or use first aid, V to put a mask on or off, O to change into a spare outfit.
- Phone and tablet: left thumb on the stick, buttons on the right. In a car, push up for gas, pull down to brake and to the side to steer; near the middle it only turns a little. Pause has a setting for it: Steering (calm, normal, quick). In a small game (a dial, a signature, a candle) only the stick and one big button stay on the screen. Extra buttons (HANDS UP, EAT, MASK, CHANGE) appear when you need them.

## People you meet

- The story has 47 missions per run so far: chapter 1 (New in Town), chapter 2 (Small Fish), chapter 3 (Harbour Lights), chapter 4 (The Mole) and chapter 5 (Mae's Secret). Some missions only exist after certain choices (`if` in `js/missions3.js` and `js/missions5.js`). The plan is seven chapters and five endings.
- The harbour has a container yard, a crane and a barge that are not on the map: `js/sets.js` builds them, along with the rooms some scenes play in. The rooms you can walk around in (the Coral Club and its cellar, the scrap hall, the ballet room, the stairs of the Florianturm) are in `js/sets2.js`; the places of chapter 5 (the PHOENIX Halle, the city archive, the Reinoldikirche, the glasshouses of the Rombergpark, the scaffold on the Rathaus) are in `js/sets3.js`. `js/rooms.js` gives a room its floor, walls and light, and `js/mirror.js` is the mirror on the wall of the ballet room (a real one: it shows whoever stands in front of it).
- The Dortmunder U stands on its real outline, with its golden U, the moving pictures under the roof (pigeons, beer, fish, waves) and a roof terrace (`js/utower.js`). At night the letter shines through the haze, so you can find your way back to the centre.
- The Florianturm (visible from all over town), the stadium with its yellow pylons, the front of the Coral Club and the fountains are built by hand in `js/landmarks.js`. The tunnel in the stadium's south-west corner is wide enough for a car.
- In some scenes you choose what to do (tap a button, or press 1, 2 or 3). A choice counts once and changes later scenes: how much Mae trusts you, your partner's heart meter, whether you act with Heart or Edge, how thick Kommissar Brandt's file on you gets, whether Juan is a friend or an enemy, and who joins your crew. Press J, or open Your story in the pause menu, to see where you stand.
- You can end a mission before it is done: Pause, End this mission (tap twice). Everything goes back to how it was before, also what you chose in it, and the mission waits at its start for as long as you like. If you leave the game in the middle of a mission, it asks when you come back: go on from the last stage, or end it for now.
- If a story job goes wrong, your partner asks if you want to try again. It starts from the last stage, not from the beginning, and what went wrong gets a bit easier with every new try.
- Mae runs the Coral Club and the story is her job list. She waits by the club door, says hello when you walk up, and hands out some of the jobs in person.
- Pia, the cookie angel, finds you at the station when you start and after every story mission. Her cookies fill up your health and give you two snacks.

## A day in the park

- The Westfalenpark in the south has its tower, its chairlift and a rose garden. At the foot of the Florianturm, E (or LIFT UP) takes you to the platform, 142 m up, with the whole city below you, by day, at sunset or at night. The sun comes up in the east and goes down in the west, so in the evening you want to stand by the sign that says STADION. The signs on the railing say what you are looking at and how far away it is.
- Next to a telescope, E (or LOOK) shows the city up close. Drag or use the stick to look around, E again to stop.
- The chairlift runs from the tower to the roses: stand on the platform and press E (or CHAIRLIFT). None of this works with the police behind you or during a mission.

## Traffic

- Drivers keep a safe distance, brake smoothly and wait at red lights instead of creeping or rolling back. Where there are no lights, the bigger road goes first, then whoever comes from the right, and cars turning left wait for oncoming traffic.
- They pick their lane before a turn, take corners on a curve, ease past cars parked at the kerb, and when a parked car narrows the street, whoever has it on their side waits.

## The Christmas tree

- From 23 November to 30 December (or with the season set to winter) the biggest Christmas tree in the world stands on Hansaplatz, like the real one: 45 m of spruces, an angel on top and market huts around it. The lights change colour every half hour after dark and put on a light show every full hour. Search "Christmas tree" on the GPS to drive there.

## GPS

- Open the big map (M, or tap the minimap) and type an address like "Kampstraße 12", a street, or a place like "Coral Club". Pick a result and a purple route shows the way on the minimap. It clears itself when you arrive, or with Clear route.

## Moves

- B (or the MOVES button on a phone) opens your moves: sit, lie down, wave, cheer, clap, dance, cross your arms, shrug, a phone call and a selfie. Walking stops a move.
- Next to a bench, E (or SIT) sits you down and E again stands you up. If your partner is with you, they take the other seat, lie down next to you, dance and cheer with you, and get in your selfies.

## The police

- Police only know what someone saw or a camera recorded: your outfit, your face (or your mask), your car, and CCTV footage. The icons under the stars show what they have.
- Hollow stars: a crime was reported, they don't know who you are yet. Solid: they see you. Flashing: they lost you and are searching. Red: you got away, but the area is still hot.
- Shake the heat by changing what they know: new clothes or a spare outfit, a haircut at a salon, a mask, a new paint job at Fresh Coat, a different car, or shooting the CCTV camera that filmed you.
- Up to six stars: roadblocks from four, SWAT vans and a helicopter from five. Police cars have trackers. You can surrender up to four stars and keep your gear.
- Locals fight back. Some carry guns, take cover and shoot. Kiosks and food carts can be held up, but clerks hit silent alarms.

## Seasons

- From December to February Port Solana is in winter: snow on roofs, lawns and pavements, slush on the roads, bare trees with snow on their branches, snow showers instead of rain, and fewer people lingering outside. The rest of the year it is summer.
- Pause, Season switches between Auto (follows the calendar), Summer and Winter.

## Love profile

- Whoever you are not playing (Nova or Dex) can hang out with you. They walk beside you, ride along, shoot from the passenger seat in a chase and back you up in fights. Call them over from the love profile (L, or the heart button).
- The heart meter grows with time together: street food, sunsets at the U, dancing at the Coral Club, jobs, getting away from the police together. It drops when you ignore their texts (Y or N to answer) or drive off without them.
- Romance is optional. In a quiet moment you choose: a kiss, best friends, or not now. Romance adds holding hands and warmer texts. It never changes how hard the game is.
- While together, X switches who you play. Talk to them (T) to start the next story job. Police remember if the two of you were seen together.

## Working on it

- `tests/` has scripts that open the game in a browser and check it still works (see `tests/README.md`). A few of them play whole chapters.
- Before pushing, run `python3 tools/release.py`: it gives the app a new version number so phones offer the update. Every file gets a fingerprint, so an update only downloads what has changed.
- Phones get lighter copies of the main characters (`assets/*.light.gltf.json`), because Safari closes a page that needs too much memory. After changing a character, run `python3 tools/light_models.py`.
- `tools/city/` turns OpenStreetMap data into the map (`assets/city.json`); its README explains how, including the 5 x 5 km map.

## Credits

- Map data © OpenStreetMap contributors, available under the Open Database License (ODbL). The city data in `assets/city.json` is derived from OpenStreetMap and is shared under the same licence: https://www.openstreetmap.org/copyright
- Buildings (outlines, heights, roofs, use) and the colours of roofs and open ground: 3D-Gebäudemodell LoD2 and Digitale Orthophotos, Geobasis NRW, Datenlizenz Deutschland - Zero - Version 2.0 (https://www.govdata.de/dl-de/zero-2-0).
- U-Bahn entrance sign image: provided by the project owner.
- Pedestrians: Microsoft Rocketbox Avatar Library, Copyright (c) 2020 Microsoft, MIT License.
- Motion: Mixamo samples from the three.js examples.
- Juan Faraz: 3D model made with Meshy (meshy.ai), licensed CC BY 4.0, then textured and rigged by hand.
- Engine: three.js (MIT License), loaded from jsDelivr.
