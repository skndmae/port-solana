// How particular buildings really look, matched by their address: colours, bands and window walls taken from photos.
// Everything the map does not know (OpenStreetMap has shapes and heights, but hardly any colours) can be added here.
//   wall, roof: colours          base: [storeys, colour] from the ground up      top: [storeys, colour] below the roof
//   ends: the short sides have no windows; 'end' is the colour of the wide part, a narrow step between them is the glazed stairwell
import { CD, BLD, buildingAt } from './city.js';

const range = (a, b, step = 2) => { const o = []; for (let i = a; i <= b; i += step) o.push(String(i)); return o; };
export const LOOKS = [
  // the student towers (1975, renovated 2005-2007): white render, beige top floors, pale blue ground floor, blue gable ends
  { street: 'Emil-Figge-Straße', no: ['3', '5', '7', '9', '11'], wall: '#f2efe7', base: [1, '#c6d0ea'], top: [2, '#d9c0a4'], ends: true, end: '#8ea1dc', step: '#a9b7e4', roof: '#8d8a84' },
  // the student houses next door (1994/95): white render under red tiled roofs
  { street: 'Emil-Figge-Straße', no: range(15, 39), wall: '#efeee9', roof: '#9a5442' },
];

let MAP = null;
// building id -> its look (worked out once, from the addresses in the map data)
export function lookOf(b) {
  if (!MAP) {
    MAP = new Map();
    for (const L of LOOKS) { const s = CD.names.indexOf(L.street); if (s < 0) continue; const nos = new Set(L.no);
      for (const [x, y, i, h] of CD.addr) if (i === s && nos.has(String(h).replace(/\s*[a-z]$/i, ''))) { const t = buildingAt(x, y) || nearest(x, y); if (t && !MAP.has(t.id)) MAP.set(t.id, L); } }
  }
  return MAP.get(b.id) || null;
}
// some addresses sit on the doorstep instead of inside the outline
function nearest(x, y) { let best = null, bd = 60; for (const b of BLD) { const d = Math.max(b.x0 - x, x - b.x1, b.y0 - y, y - b.y1); if (d < bd) { bd = d; best = b; } } return best; }
