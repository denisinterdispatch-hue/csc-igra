// Šah – prijava, rejting (Elo) i online partije na dva uređaja.
// Isti Firebase projekat i isti računi (users/{uid}) kao ostale igre na denisinterdispatch-hue.github.io.
// sah/r/{uid} = { n, r (rejting), g, w, d, l, bb (najjači pobijeđeni bot), ts }  – javna rang lista
// sah/g/{id}  = online partija { cr, w, b, wn, bn, wr, br, st (0 čeka, 1 igra, 2 kraj), mv, c, tu, tc, wt, bt, lm, dr, res, why, rw, rb, ts }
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
  document.dispatchEvent(new CustomEvent('sah-auth'));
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
    window.toast && window.toast('Prijava uspjela! ♟️');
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
async function me() { if (!ready()) return null; const v = (await get(ref(db, 'sah/r/' + user.uid))).val() || {}; return { n: pubName(profile), r: v.r || START, g: v.g || 0, w: v.w || 0, d: v.d || 0, l: v.l || 0, bb: v.bb || 0 }; }
// score: 1 pobjeda, 0.5 remi, 0 poraz; opp = rejting protivnika; bot = redni broj bota (1–8) ako je pobijeđen
async function rate(opp, score, bot) {
  if (!ready()) return { ok: false };
  try {
    const m = await me();
    const exp = 1 / (1 + Math.pow(10, (opp - m.r) / 400));
    const nr = Math.max(100, Math.round(m.r + K * (score - exp)));
    const upd = { n: m.n, r: nr, g: increment(1), [score === 1 ? 'w' : score === 0 ? 'l' : 'd']: increment(1), ts: serverTimestamp() };
    if (bot && score === 1 && bot > m.bb) upd.bb = bot;
    await update(ref(db, 'sah/r/' + user.uid), upd);
    return { ok: true, old: m.r, r: nr };
  } catch (e) { console.warn('rejting nije spremljen', e); return { ok: false }; }
}
async function board() {
  const v = (await get(ref(db, 'sah/r'))).val() || {};
  return Object.entries(v).map(([u, x]) => ({ me: !!(user && u === user.uid), n: x.n, r: x.r || START, g: x.g || 0, w: x.w || 0, d: x.d || 0, l: x.l || 0 }));
}

// ---------- online partije ----------
const now = () => Date.now() + offset;
async function createGame(tcMin, color) {
  const m = await me();
  const col = color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : color;
  const g = { cr: user.uid, st: 0, c: 0, tc: tcMin * 60000, wt: tcMin * 60000, bt: tcMin * 60000, ts: serverTimestamp() };
  g[col] = user.uid; g[col + 'n'] = m.n; g[col + 'r'] = m.r;
  const r = push(ref(db, 'sah/g'));
  await set(r, g);
  return r.key;
}
async function cancelGame(id) { try { await remove(ref(db, 'sah/g/' + id)); } catch (e) { console.warn(e); } }
async function joinGame(id) {
  const g = (await get(ref(db, 'sah/g/' + id))).val();
  if (!g) return { ok: false, why: 'Ta igra više ne postoji.' };
  if (g.w === user.uid || g.b === user.uid) return { ok: true, g };
  if (g.st !== 0) return { ok: false, why: 'Neko je već ušao u tu igru.' };
  const m = await me(); const col = g.w ? 'b' : 'w';
  try {
    await update(ref(db, 'sah/g/' + id), { [col]: user.uid, [col + 'n']: m.n, [col + 'r']: m.r, st: 1, tu: col === 'w' ? user.uid : g.w, lm: serverTimestamp() });
    return { ok: true };
  } catch (e) { return { ok: false, why: 'Neko je već ušao u tu igru.' }; }
}
let watched = null;
function watchGame(id, cb) { unwatch(); watched = ref(db, 'sah/g/' + id); onValue(watched, s => cb(s.val())); }
function unwatch() { if (watched) { off(watched); watched = null; } }
let lobbyRef = null;
function watchLobby(cb) {
  if (lobbyRef) off(lobbyRef);
  lobbyRef = query(ref(db, 'sah/g'), orderByChild('st'), equalTo(0));
  onValue(lobbyRef, s => { const v = s.val() || {}; cb(Object.entries(v).map(([id, g]) => ({ id, ...g })).filter(g => g.ts && now() - g.ts < 30 * 60000)); });
}
async function myActive() { // nedovršena partija u kojoj sam ja (npr. nakon osvježavanja stranice)
  for (const c of ['w', 'b']) {
    const s = (await get(query(ref(db, 'sah/g'), orderByChild(c), equalTo(user.uid)))).val() || {};
    for (const [id, g] of Object.entries(s)) if (g.st === 1 && now() - (g.lm || 0) < g.tc * 2 + 600000) return id;
  }
  return null;
}
const send = (id, data) => update(ref(db, 'sah/g/' + id), { ...data, ...(data.lm ? { lm: serverTimestamp() } : {}) });

window.SAH = { known: () => known, ready, login: () => openLogin(), uid: () => user && user.uid, me, rate, board, now, createGame, cancelGame, joinGame, watchGame, unwatch, watchLobby, myActive, send };
document.dispatchEvent(new CustomEvent('sah-auth'));
