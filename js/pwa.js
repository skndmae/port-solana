// Port Solana as a home-screen app: the service worker (sw.js) keeps the game on the device,
// "Update ready" appears when a new version has downloaded (only when it is safe to restart),
// iPhone and iPad players get a tip to add the game to the home screen, and a save code moves
// progress between Safari and the home-screen app (they keep separate saves on iOS).
import { G, save, saveRaw, saveReplace } from './core.js';
import { avatarsReady, MODEL_FILES } from './avatars.js';
import { restart, forget } from './here.js';
const $ = s => document.querySelector(s);

let waiting = null, wantReload = false;
export const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
const isIOS = () => /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initPWA() {
  saveCodeUI();
  const tip = $('#a2hs'); if (tip && isIOS() && !standalone()) tip.classList.remove('hide');
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const sw = navigator.serviceWorker;
  sw.addEventListener('message', e => { if (e.data && e.data.psVersion) { G.version = e.data.psVersion; const v = $('#pVer'); if (v) v.textContent = 'Version ' + G.version; } });
  sw.addEventListener('controllerchange', () => { if (wantReload) again(); else { askVersion(); keepModels(); } });
  // register once the heroes have arrived (or after 30 s), so the first visit does not download them twice
  const t0 = performance.now(), go = () => sw.register('sw.js').then(reg => {
    const watch = w => { if (!w) return; const check = () => { if (w.state === 'installed' && sw.controller) ready(w); }; w.addEventListener('statechange', check); check(); };
    if (reg.waiting && sw.controller) ready(reg.waiting);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    setInterval(() => reg.update().catch(() => { }), 20 * 60 * 1000);
  }).catch(() => { });
  if (sw.controller) go(); else { const wait = setInterval(() => { if (avatarsReady || performance.now() - t0 > 30000) { clearInterval(wait); go(); } }, 1000); }
  askVersion(); keepModels();
  // the update message only shows when restarting loses nothing: title, pause, or free roaming
  let later = 0, since = 0; const lt = $('#updLater'); if (lt) lt.addEventListener('click', () => { later = Date.now() + 10 * 60 * 1000; $('#upd').classList.add('hide'); lt.classList.add('hide'); });
  setInterval(() => { const el = $('#upd'); if (!el) return; const ok = waiting && Date.now() > later && (G.state === 'title' || G.state === 'pause' || (G.state === 'play' && !G.mission)); if (ok && el.classList.contains('hide')) since = performance.now(); el.classList.toggle('hide', !ok); if (lt) lt.classList.toggle('hide', !ok); }, 1000);
  // only the white button restarts, and not in its first second: the message comes up right where the thumbs are
  const u = $('#upd'); if (u) u.addEventListener('click', e => { e.preventDefault(); if (!waiting || performance.now() - since < 900 || (e.detail && !e.target.closest('u'))) return; save(); wantReload = true; u.innerHTML = '<b>Updating...</b>'; if (lt) lt.classList.add('hide'); waiting.postMessage('skip'); setTimeout(again, 4000); });
}
// the new version starts where the old one stopped
const again = () => { if (G.state === 'title') location.reload(); else { if (G.state === 'pause') G.state = 'play'; restart('new'); } };
// the main characters, in the size this device uses, for playing without a connection (once they are here anyway)
function keepModels() { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (!c) return; if (!avatarsReady) { setTimeout(keepModels, 2000); return; } c.postMessage({ models: MODEL_FILES }); }
function askVersion() { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage('version'); }
function ready(w) { waiting = w; }

/* ---------- save code: copy here, paste there ---------- */
const PRE = 'PS1.';
const enc = s => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i += 4096) bin += String.fromCharCode.apply(null, b.subarray(i, i + 4096));
  return PRE + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
function dec(code) {
  const c = (code || '').replace(/\s+/g, ''); if (!c.startsWith(PRE)) return null;
  try { let b = c.slice(PRE.length).replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b), ch => ch.charCodeAt(0))));
    return o && typeof o === 'object' && typeof o.cash === 'number' && typeof o.story === 'number' ? o : null; } catch (e) { return null; }
}
function saveCodeUI() {
  const ov = $('#saveov'); if (!ov) return; const ta = $('#saveTa'), msg = $('#saveMsg'), go = $('#saveGo'), back = $('#saveBack');
  let mode = 'copy', armed = false;
  const open = m => { mode = m; armed = false; G.state = 'savecode'; $('#pause').classList.add('hide'); ov.classList.remove('hide'); msg.textContent = '';
    if (m === 'copy') { save(); ta.value = enc(saveRaw() || '{}'); ta.readOnly = true; go.textContent = 'Copy code'; $('#saveH').textContent = 'YOUR SAVE CODE';
      $('#saveHelp').textContent = 'Copy this code, open Port Solana where you want to keep playing (Safari or the home-screen app), then Pause, Paste save code.'; }
    else { ta.value = ''; ta.readOnly = false; go.textContent = 'Load this save'; $('#saveH').textContent = 'PASTE A SAVE CODE';
      $('#saveHelp').textContent = 'Paste the code you copied. It replaces the progress on this device.'; }
  };
  const close = () => { ov.classList.add('hide'); G.state = 'pause'; $('#pause').classList.remove('hide'); };
  ta.addEventListener('keydown', e => e.stopPropagation());
  back.addEventListener('click', close);
  go.addEventListener('click', async () => {
    if (mode === 'copy') {
      ta.focus(); ta.select(); let ok = false;
      try { await navigator.clipboard.writeText(ta.value); ok = true; } catch (e) { try { ok = document.execCommand('copy'); } catch (_) { } }
      msg.textContent = ok ? 'Copied. Now paste it on the other side.' : 'Select the code and copy it by hand.';
      return;
    }
    const o = dec(ta.value); if (!o) { msg.textContent = 'That does not look like a Port Solana save code.'; return; }
    if (!armed) { armed = true; go.textContent = 'Tap again to replace progress'; msg.textContent = `This save: $${Math.round(o.cash).toLocaleString()}, ${o.story} story missions done.`; return; }
    if (saveReplace(o)) { msg.textContent = 'Loaded. Restarting...'; forget(); setTimeout(() => location.reload(), 600); } else msg.textContent = 'Could not save on this device.';
  });
  const c = $('#pCopy'), p = $('#pPaste');
  if (c) c.addEventListener('click', () => open('copy'));
  if (p) p.addEventListener('click', () => open('paste'));
}
