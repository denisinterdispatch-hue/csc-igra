// Duel – prijava, rejting (Elo) i online dvoboji na dva uređaja.
// Isti Firebase projekat i isti računi (users/{uid}) kao ostale igre na denisinterdispatch-hue.github.io.
// duel/r/{uid} = { n, r, g, w, d, l, ts } – javna rang lista
// duel/g/{id}  = { cr, a, b, an, bn, ar, br, st (0 čeka, 1 igra), seed, start, ts, r/{i}/{a|b} = {c,t}, f/{a|b} }
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, ref, get, set, update, remove, push, onValue, off, query, orderByChild, equalTo, serverTimestamp, increment } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const app = initializeApp({
  apiKey: 'AIzaSyCBTIKn-_zhFBTsXMZm0k3nfUwkC4ybwBE',
  authDomain: 'csc-igra.firebaseapp.com',
  databaseURL: 'https://csc-igra-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'csc-igra',
  appId: '1:479142054910:web:90d242aed36c7fd5b9ceaf'
});
const auth = getAuth(app); auth.languageCode = 'hr';
const db = getDatabase(app);
const $ = id => document.getElementById(id);
const START = 800, K = 32;
let user = null, profile = null, offset = 0, known = false;
onValue(ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
const pubName = p => p.f + ' ' + p.l.charAt(0).toUpperCase() + '.';
const ready = () => !!(user && user.email && profile);
const msg = (t, ok) => { const e = $('lgMsg'); e.textContent = t || ''; e.className = 'formMsg ' + (ok ? 'ok' : 'err'); };

function renderAuth() {
  const el = $('authLine');
  if (ready()) {
    el.innerHTML = '<span class="who">✅ <b></b></span><button type="button" class="link" id="logoutBtn">Odjava</button>';
    el.querySelector('b').textContent = pubName(profile);
    $('logoutBtn').onclick = async () => { await signOut(auth); profile = null; renderAuth(); };
  } else {
    el.innerHTML = '<button type="button" class="loginBtn" id="loginBtn">Prijavi se</button>';
    $('loginBtn').onclick = () => openLogin();
  }
  document.dispatchEvent(new CustomEvent('duel-auth'));
}
let mode = 'new';
function setMode(m) {
  mode = m;
  $('lgNewTab').classList.toggle('on', m === 'new'); $('lgOldTab').classList.toggle('on', m === 'old');
  document.querySelectorAll('.lgNewOnly').forEach(e => e.hidden = m !== 'new');
  $('lgForgot').hidden = m !== 'old';
  $('lgPass').autocomplete = m === 'new' ? 'new-password' : 'current-password';
  $('lgSend').textContent = m === 'new' ? 'Registruj se' : 'Prijavi se';
  $('lgSend').disabled = false; msg('');
}
function openLogin(m) {
  const p = JSON.parse(localStorage.getItem('cscLogin') || '{}');
  $('lgFirst').value = p.f || ''; $('lgLast').value = p.l || ''; $('lgEmail').value = p.e || ''; $('lgPass').value = ''; $('lgOk').checked = false;
  setMode(m || (p.done ? 'old' : 'new'));
  $('loginModal').hidden = false;
}
$('lgNewTab').onclick = () => setMode('new');
$('lgOldTab').onclick = () => setMode('old');
$('lgClose').onclick = () => { $('loginModal').hidden = true; };
const authErr = c => ({
  'auth/email-already-in-use': 'Ovaj email već ima račun – izaberi „Već imam račun“.',
  'auth/invalid-credential': 'Pogrešan email ili lozinka.', 'auth/wrong-password': 'Pogrešan email ili lozinka.', 'auth/user-not-found': 'Pogrešan email ili lozinka.',
  'auth/invalid-email': 'Upiši ispravan email.', 'auth/weak-password': 'Lozinka treba imati bar 6 znakova.',
  'auth/too-many-requests': 'Previše pokušaja – pričekaj malo pa probaj ponovo.', 'auth/network-request-failed': 'Nema interneta – provjeri vezu.'
})[c] || 'Nije uspjelo – pokušaj ponovo.';
async function loadProfile(u) { const pr = await get(ref(db, 'users/' + u.uid)); if (user && user.uid === u.uid) profile = pr.val(); }
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const cl = v => v.trim().replace(/\s+/g, ' ');
  const f = cl($('lgFirst').value), l = cl($('lgLast').value), em = $('lgEmail').value.trim(), pw = $('lgPass').value;
  if (mode === 'new') { if (f.length < 2) return msg('Upiši ime.'); if (l.length < 2) return msg('Upiši prezime.'); }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return msg('Upiši ispravan email.');
  if (pw.length < 6) return msg('Lozinka treba imati bar 6 znakova.');
  if (mode === 'new' && !$('lgOk').checked) return msg('Označi pristanak.');
  $('lgSend').disabled = true; msg(mode === 'new' ? 'Pravim račun…' : 'Prijavljujem…', true);
  try {
    if (mode === 'new') {
      let u;
      try { u = (await createUserWithEmailAndPassword(auth, em, pw)).user; }
      catch (err) { if (err.code !== 'auth/email-already-in-use') throw err; u = (await signInWithEmailAndPassword(auth, em, pw)).user; }
      user = u;
      if (!(await get(ref(db, 'users/' + u.uid))).exists()) await set(ref(db, 'users/' + u.uid), { f, l, e: u.email, ok: true, ts: serverTimestamp() });
    } else user = (await signInWithEmailAndPassword(auth, em, pw)).user;
    await loadProfile(user);
    if (!profile) { setMode('new'); $('lgEmail').value = em; msg('Prijavljen/a si, ali fali ime i prezime – upiši ih, istu lozinku i označi pristanak.'); return; }
    localStorage.setItem('cscLogin', JSON.stringify({ f: profile.f, l: profile.l, e: user.email, done: true }));
    renderAuth(); $('loginModal').hidden = true;
    window.toast && window.toast('Prijava uspjela! ⚡');
  } catch (err) { console.warn(err); $('lgSend').disabled = false; msg(authErr(err.code)); }
});
$('lgForgot').onclick = async () => {
  const em = $('lgEmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return msg('Upiši svoj email pa klikni „Zaboravio/la sam lozinku“.');
  try { await sendPasswordResetEmail(auth, em); msg('Ako taj email ima račun, stiže mu link za novu lozinku.', true); }
  catch (err) { console.warn(err); msg(authErr(err.code)); }
};
onAuthStateChanged(auth, async u => {
  if (!u || !user || u.uid !== user.uid) profile = null;
  user = u;
  if (u && u.email && !profile) { try { await loadProfile(u); } catch (e) { console.warn(e); } }
  known = true; renderAuth();
});

// ---------- rejting ----------
const P = 'duel/';
async function me() { if (!ready()) return null; const v = (await get(ref(db, P + 'r/' + user.uid))).val() || {}; return { n: pubName(profile), r: v.r || START, g: v.g || 0, w: v.w || 0, d: v.d || 0, l: v.l || 0 }; }
async function rate(opp, score) {
  if (!ready()) return { ok: false };
  try {
    const m = await me();
    const exp = 1 / (1 + Math.pow(10, (opp - m.r) / 400));
    const nr = Math.max(100, Math.round(m.r + K * (score - exp)));
    await update(ref(db, P + 'r/' + user.uid), { n: m.n, r: nr, g: increment(1), [score === 1 ? 'w' : score === 0 ? 'l' : 'd']: increment(1), ts: serverTimestamp() });
    return { ok: true, old: m.r, r: nr };
  } catch (e) { console.warn('rejting nije spremljen', e); return { ok: false }; }
}
async function board() {
  const v = (await get(ref(db, P + 'r'))).val() || {};
  return Object.entries(v).map(([u, x]) => ({ me: !!(user && u === user.uid), n: x.n, r: x.r || START, g: x.g || 0, w: x.w || 0, d: x.d || 0, l: x.l || 0 }));
}
// ---------- dvoboji ----------
const now = () => Date.now() + offset;
async function createGame() {
  const m = await me();
  const r = push(ref(db, P + 'g'));
  await set(r, { cr: user.uid, a: user.uid, an: m.n, ar: m.r, st: 0, seed: Math.floor(Math.random() * 2e9), ts: serverTimestamp() });
  return r.key;
}
async function cancelGame(id) { try { await remove(ref(db, P + 'g/' + id)); } catch (e) { console.warn(e); } }
async function joinGame(id) {
  const g = (await get(ref(db, P + 'g/' + id))).val();
  if (!g) return { ok: false, why: 'Ta igra više ne postoji.' };
  if (g.a === user.uid || g.b === user.uid) return { ok: true };
  if (g.st !== 0 || g.b) return { ok: false, why: 'Neko je već ušao u tu igru.' };
  const m = await me();
  try { await update(ref(db, P + 'g/' + id), { b: user.uid, bn: m.n, br: m.r, st: 1, start: serverTimestamp() }); return { ok: true }; }
  catch (e) { return { ok: false, why: 'Neko je već ušao u tu igru.' }; }
}
async function quick() { // nađi otvorenu igru ili napravi novu
  const s = (await get(query(ref(db, P + 'g'), orderByChild('st'), equalTo(0)))).val() || {};
  const open = Object.entries(s).filter(([id, g]) => g.a !== user.uid && g.ts && now() - g.ts < 5 * 60000).sort((x, y) => x[1].ts - y[1].ts);
  for (const [id] of open) { const r = await joinGame(id); if (r.ok) return { id, joined: true }; }
  return { id: await createGame(), joined: false };
}
let watched = null;
function watchGame(id, cb) { unwatch(); watched = ref(db, P + 'g/' + id); onValue(watched, s => cb(s.val())); }
function unwatch() { if (watched) { off(watched); watched = null; } }
let lobbyRef = null;
function watchLobby(cb) {
  if (lobbyRef) off(lobbyRef);
  lobbyRef = query(ref(db, P + 'g'), orderByChild('st'), equalTo(0));
  onValue(lobbyRef, s => { const v = s.val() || {}; cb(Object.entries(v).map(([id, g]) => ({ id, ...g })).filter(g => g.ts && now() - g.ts < 10 * 60000)); });
}
const answer = (id, i, side, c) => set(ref(db, P + 'g/' + id + '/r/' + i + '/' + side), { c, t: serverTimestamp() });
const flag = (id, side) => set(ref(db, P + 'g/' + id + '/f/' + side), true);
window.DUEL = { known: () => known, ready, login: () => openLogin(), uid: () => user && user.uid, me, rate, board, now, createGame, cancelGame, joinGame, quick, watchGame, unwatch, watchLobby, answer, flag };
document.dispatchEvent(new CustomEvent('duel-auth'));
