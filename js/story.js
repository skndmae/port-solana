// Port Solana: the story's memory. Who trusts you, what you chose, who is on your side, and which of the five endings is open.
// Nothing in here draws or needs the city, so tests can run it on its own.
import { G } from './core.js';

export const clampN = (v, a, b) => v < a ? a : v > b ? b : v;
// mae: Mae's trust 0..100 · soul: Heart (+) or Edge (-) -100..100 · file: pages in Kommissar Brandt's file 0..10
// juan: his mood -3..3 (he starts at -1, you punched him) · pick: choice id -> option · flag: small facts
export const freshStory = () => ({ v: 1, mae: 50, soul: 0, file: 0, juan: -1, allies: [], foes: [], dead: [], pick: {}, flag: {}, log: [], ends: [] });
G.st = freshStory();
export function loadStory(s) { const f = freshStory(); G.st = s && typeof s === 'object' ? Object.assign(f, s, { pick: { ...(s.pick || {}) }, flag: { ...(s.flag || {}) } }) : f; for (const k of ['allies', 'foes', 'dead', 'log', 'ends']) if (!Array.isArray(G.st[k])) G.st[k] = []; }

export const picked = (id, n) => n === undefined ? G.st.pick[id] : G.st.pick[id] === n;
export const flag = k => G.st.flag[k];
export const ally = n => G.st.allies.includes(n);

/* ---------- what a choice changes ---------- */
// hooks the game fills in: the heart meter lives in love.js, the small notes on screen in game.js
export const hooks = { bond: null, note: null, pal: () => 'Your partner', cash: null };
const word = (n, up, down, big) => (n > 0 ? up : down) + (Math.abs(n) >= big ? ' a lot' : '');
// fx: { bond, mae, soul, file, juan, cash, ally: 'Ilka', lose: 'Ilka', foe: 'Felix', dead: 'Crane', flag: { skim: 1 } }
export function applyFx(fx, why) {
  if (!fx) return []; const S = G.st, notes = [];
  if (fx.mae) { S.mae = clampN(S.mae + fx.mae, 0, 100); notes.push([fx.mae > 0 ? 'up' : 'dn', word(fx.mae, 'Mae trusts you more', 'Mae trusts you less', 99)]); }
  if (fx.bond && hooks.bond) { const b0 = G.love ? G.love.bond : 0; hooks.bond(fx.bond, why || 'Your choice'); if (G.mem && G.love) G.mem.bond += G.love.bond - b0; notes.push([fx.bond > 0 ? 'up' : 'dn', fx.bond > 0 ? `${hooks.pal()} liked that` : `${hooks.pal()} did not like that`]); }
  if (fx.soul) { S.soul = clampN(S.soul + fx.soul, -100, 100); notes.push([fx.soul > 0 ? 'up' : 'edge', fx.soul > 0 ? 'More Heart' : 'More Edge']); }
  if (fx.file) { const f0 = S.file; S.file = clampN(S.file + fx.file, 0, 10); if (S.file !== f0) notes.push([fx.file > 0 ? 'dn' : 'up', fx.file > 0 ? 'Brandt adds a page to your file' : 'A page of your file is gone']); }
  if (fx.juan) { S.juan = clampN(S.juan + fx.juan, -3, 3); notes.push([fx.juan > 0 ? 'up' : 'dn', fx.juan > 0 ? 'Juan will remember that' : 'Juan will remember that. Loudly']); }
  if (fx.cash) { const c0 = G.cash; G.cash = Math.max(0, G.cash + fx.cash); if (G.mem) G.mem.cash += G.cash - c0; notes.push([fx.cash > 0 ? 'up' : 'dn', `${fx.cash > 0 ? '+' : '-'}$${Math.abs(fx.cash).toLocaleString()}`]); }
  if (fx.ally && !S.allies.includes(fx.ally)) { S.allies.push(fx.ally); S.foes = S.foes.filter(n => n !== fx.ally); notes.push(['up', `${fx.ally} is on your side`]); }
  if (fx.lose) { S.allies = S.allies.filter(n => n !== fx.lose); notes.push(['dn', `${fx.lose} walks away`]); }
  if (fx.foe && !S.foes.includes(fx.foe)) { S.foes.push(fx.foe); S.allies = S.allies.filter(n => n !== fx.foe); notes.push(['dn', `${fx.foe} is your enemy now`]); }
  if (fx.dead && !S.dead.includes(fx.dead)) { S.dead.push(fx.dead); S.soul = clampN(S.soul - 20, -100, 100); notes.push(['edge', `${fx.dead} is dead`]); }
  if (fx.flag) Object.assign(S.flag, fx.flag);
  if (hooks.note) for (const n of notes) hooks.note(n[1], n[0]);
  return notes;
}
// a choice is made once: the answer is kept, so trying a mission again does not change it back and forth
export function choose(ch, i) {
  const o = ch.o[i]; if (!o || G.st.pick[ch.id] !== undefined) return false;
  G.st.pick[ch.id] = i; G.st.log.push([ch.id, ch.q, o.l]); applyFx(o.fx, o.why || ch.q); return true;
}
export const optOk = o => !o.need || !!o.need();

/* ---------- the five endings ---------- */
export const ENDINGS = {
  home: { n: 'Home', d: 'The club is saved, and it is yours too.' },
  headline: { n: 'Headline', d: 'Everything comes out. Everything.' },
  crown: { n: 'Crown', d: 'The waterfront belongs to you.' },
  train: { n: 'Last Train', d: 'One bag, one ticket, platform 7.' },
  fall: { n: 'The Fall', d: 'You take the blame, so they do not have to.' },
};
// decision 3 (end of chapter 5) puts you on one of three roads
export const road = S => S.pick.d3 === 0 ? 'mae' : S.pick.d3 === 1 ? 'own' : S.pick.d3 === 2 ? 'voss' : null;
// what you can choose at midnight on New Year's Eve. Every road has at least two ways out.
export function midnight(S, r = road(S)) {
  const has = n => S.allies.includes(n), vossDead = S.dead.includes('Voss'), out = [];
  if (r === 'mae') out.push({ l: 'Give the deed back to Mae', end: 'home' });
  if (r === 'own') out.push({ l: 'Bring the deed to Mae', end: 'home', ok: S.mae >= 50, why: 'Mae does not trust you enough' });
  if (r === 'mae' || r === 'own') out.push({ l: 'Put everything on the U Tower screen', end: 'headline', ok: has('Ilka') && !vossDead, why: vossDead ? 'Voss can not stand trial any more' : 'You need Ilka for that' });
  if (r === 'voss') { out.push({ l: 'Stay loyal to Voss', end: 'crown', v: 'right hand', ok: !vossDead, why: 'Voss is gone' }); out.push({ l: 'Turn on Voss and take it all', end: 'crown', v: 'on top' }); }
  if (r === 'own' || r === 'voss') out.push({ l: 'Take the money and run', end: 'train' });
  if (r) out.push({ l: 'Walk into the police station and take the blame', end: 'fall', ok: S.file >= 5, why: 'Brandt has too little on you for that' });
  return out.map(o => ({ ok: true, ...o }));
}
// how each ending turns out for the people around you
export function epilogue(end, S, bond) {
  const pal = { home: bond >= 0, headline: bond >= 30, crown: bond >= 60, train: bond >= 40, fall: bond >= 50 }[end];
  return { end, pal, juan: S.juan >= 2 ? 'friend' : S.juan <= -2 ? 'enemy' : 'joke', busted: S.file >= 10, mae: end === 'crown' ? 'gone' : 'stays' };
}
// the endings you could still reach from here, whatever you choose later (for the story page: how many are open)
export function openEndings(S) {
  const done = S.pick.d3 !== undefined, open = new Set();
  for (const r of done ? [road(S)] : ['mae', 'own', 'voss']) for (const o of midnight(done ? S : { ...S, mae: 100, file: 10, allies: S.flag.noIlka ? S.allies : [...S.allies, 'Ilka'] }, r)) if (o.ok) open.add(o.end);
  return [...open];
}

/* ---------- words for the story page ---------- */
export const maeWord = v => v < 25 ? 'She is counting the glasses after you leave' : v < 45 ? 'Careful' : v < 65 ? 'Good, so far' : v < 85 ? 'She trusts you' : 'Family';
export const soulWord = v => v <= -50 ? 'All Edge' : v <= -15 ? 'Mostly Edge' : v < 15 ? 'Somewhere in between' : v < 50 ? 'Mostly Heart' : 'All Heart';
export const fileWord = v => v === 0 ? 'Empty' : v < 4 ? 'Thin' : v < 7 ? 'Getting heavy' : v < 10 ? 'He sleeps with it under his pillow' : 'Full';
export const juanWord = v => v <= -2 ? 'Furious' : v < 0 ? 'Offended' : v === 0 ? 'Undecided' : v < 2 ? 'Warming up' : 'Family friend';
