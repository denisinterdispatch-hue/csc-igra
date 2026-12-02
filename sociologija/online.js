// Prijava + rang lista za igru "Sociologija – igra za modul".
// Isti Firebase projekat i isti računi (users/{uid}: f, l, e, ok) kao igra "Ne ljuti se – CSC kamp".
// Na istoj adresi (denisinterdispatch-hue.github.io) prijava u jednoj igri važi i u drugoj.
// Podaci ove igre: soc/p/{uid} = odjeljenje, soc/best/{uid} = najbolji rezultati i vrijeme učenja (javna rang lista).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, connectAuthEmulator, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, connectDatabaseEmulator, ref, get, set, update, serverTimestamp, increment } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const FB_CONFIG = {
  apiKey: 'AIzaSyCBTIKn-_zhFBTsXMZm0k3nfUwkC4ybwBE',
  authDomain: 'csc-igra.firebaseapp.com',
  databaseURL: 'https://csc-igra-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'csc-igra',
  appId: '1:479142054910:web:90d242aed36c7fd5b9ceaf'
};
// localhost koristi Firebase emulatore (kao CSC igra), osim ako se otvori s ?prod
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !new URLSearchParams(location.search).has('prod');
const cfg = LOCAL ? { apiKey: 'demo-key', authDomain: 'demo-csc-igra.firebaseapp.com', projectId: 'demo-csc-igra', databaseURL: 'http://127.0.0.1:9000?ns=demo-csc-igra-default-rtdb' } : FB_CONFIG;

const app = initializeApp(cfg);
const auth = getAuth(app);
auth.languageCode = 'hr';
const db = getDatabase(app);
if (LOCAL) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectDatabaseEmulator(db, '127.0.0.1', 9000); }

const $ = id => document.getElementById(id);
const END = 4102444800000; // bodovanje traje do 13. 12. 2026. u 23:59 (isto ograničenje je i u pravilima baze)
const MAX = { k: 3750, s: 1200, t: 2250, m: 100 }; // najveći mogući rezultat po igri (kviz, spoji, tačno/netačno)
let user = null, profile = null, odj = null;
const pubName = p => p.f + ' ' + p.l.charAt(0).toUpperCase() + '.';
const ready = () => !!(user && user.email && profile && odj);
const msg = (t, ok) => { const e = $('lgMsg'); e.textContent = t || ''; e.className = 'formMsg ' + (ok ? 'ok' : 'err'); };
const OK_ODJ = /^(I|II|III|IV)-[1-9]$/;

// ---------------- prikaz u zaglavlju ----------------
function renderAuth() {
  const el = $('authLine');
  if (ready()) {
    el.innerHTML = '<span class="who">✅ <b></b> · <i></i></span><button type="button" class="link" id="logoutBtn">Odjava</button>';
    el.querySelector('b').textContent = pubName(profile);
    el.querySelector('i').textContent = odj;
    $('logoutBtn').onclick = async () => { await signOut(auth); profile = null; odj = null; renderAuth(); };
  } else if (user && user.email && profile && !odj) {
    el.innerHTML = '<button type="button" class="loginBtn" id="loginBtn">Izaberi odjeljenje</button>';
    $('loginBtn').onclick = () => openLogin('odj');
  } else {
    el.innerHTML = '<button type="button" class="loginBtn" id="loginBtn">Prijavi se</button>';
    $('loginBtn').onclick = () => openLogin();
  }
  document.dispatchEvent(new CustomEvent('dlp-auth'));
}

// ---------------- prijava (isti računi kao CSC igra) ----------------
let mode = 'new';
function setMode(m) {
  mode = m;
  $('lgNewTab').classList.toggle('on', m === 'new'); $('lgOldTab').classList.toggle('on', m === 'old');
  $('lgTabs').hidden = m === 'odj';
  document.querySelectorAll('.lgNewOnly').forEach(e => e.hidden = m !== 'new');
  document.querySelectorAll('.lgAcc').forEach(e => e.hidden = m === 'odj');
  $('lgForgot').hidden = m !== 'old';
  $('lgPass').autocomplete = m === 'new' ? 'new-password' : 'current-password';
  $('lgSend').textContent = m === 'new' ? 'Registruj se' : m === 'old' ? 'Prijavi se' : 'Spremi odjeljenje';
  $('lgSend').disabled = false; msg('');
}
function openLogin(m) {
  const p = JSON.parse(localStorage.getItem('cscLogin') || '{}'); // ista memorija kao CSC igra
  $('lgFirst').value = p.f || ''; $('lgLast').value = p.l || ''; $('lgEmail').value = p.e || ''; $('lgPass').value = ''; $('lgOk').checked = false;
  const o = (odj || localStorage.getItem('socOdj') || '').split('-');
  $('lgRaz').value = o[0] || 'IV'; $('lgOdj').value = o[1] || '';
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

async function loadAll(u) {
  const [pr, po] = await Promise.all([get(ref(db, 'users/' + u.uid)), get(ref(db, 'soc/p/' + u.uid))]);
  if (user && user.uid === u.uid) { profile = pr.val(); odj = po.val() && po.val().o || null; }
}
async function saveOdj(o) {
  await set(ref(db, 'soc/p/' + user.uid), { o, ts: serverTimestamp() });
  // ako učenik već ima rezultate, ažuriraj i odjeljenje na rang listi
  if ((await get(ref(db, 'soc/best/' + user.uid + '/n'))).exists()) await update(ref(db, 'soc/best/' + user.uid), { o, n: pubName(profile), ts: serverTimestamp() });
  odj = o; localStorage.setItem('socOdj', o);
}

$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const cl = v => v.trim().replace(/\s+/g, ' ');
  const f = cl($('lgFirst').value), l = cl($('lgLast').value), em = $('lgEmail').value.trim(), pw = $('lgPass').value;
  const o = $('lgRaz').value + '-' + $('lgOdj').value;
  if (mode === 'new') {
    if (f.length < 2) return msg('Upiši ime.');
    if (l.length < 2) return msg('Upiši prezime.');
  }
  if (mode !== 'odj') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return msg('Upiši ispravan email.');
    if (pw.length < 6) return msg('Lozinka treba imati bar 6 znakova.');
  }
  if (!OK_ODJ.test(o)) return msg('Izaberi razred i odjeljenje.');
  if (mode === 'new' && !$('lgOk').checked) return msg('Označi pristanak.');
  $('lgSend').disabled = true; msg(mode === 'new' ? 'Pravim račun…' : 'Spremam…', true);
  try {
    if (mode === 'new') {
      let u;
      try { u = (await createUserWithEmailAndPassword(auth, em, pw)).user; }
      catch (err) {
        if (err.code !== 'auth/email-already-in-use') throw err;
        u = (await signInWithEmailAndPassword(auth, em, pw)).user; // račun već postoji (npr. iz CSC igre) i lozinka je dobra
      }
      user = u;
      if (!(await get(ref(db, 'users/' + u.uid))).exists()) await set(ref(db, 'users/' + u.uid), { f, l, e: u.email, ok: true, ts: serverTimestamp() });
    } else if (mode === 'old') {
      user = (await signInWithEmailAndPassword(auth, em, pw)).user;
    }
    await loadAll(user);
    if (!profile) { setMode('new'); $('lgEmail').value = em; msg('Prijavljen/a si, ali fali ime i prezime – upiši ih, istu lozinku i označi pristanak.'); return; }
    if (o !== odj) await saveOdj(o); else localStorage.setItem('socOdj', o);
    localStorage.setItem('cscLogin', JSON.stringify({ f: profile.f, l: profile.l, e: user.email, done: true }));
    renderAuth(); $('loginModal').hidden = true;
    window.toast && window.toast('Prijava uspjela – rezultati ulaze u rang listu! 🏆');
  } catch (err) {
    console.warn(err); $('lgSend').disabled = false; msg(authErr(err.code));
  }
});
$('lgForgot').onclick = async () => {
  const em = $('lgEmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return msg('Upiši svoj email pa klikni „Zaboravio/la sam lozinku“.');
  try { await sendPasswordResetEmail(auth, em); msg('Ako taj email ima račun, stiže mu link za novu lozinku.', true); }
  catch (err) { console.warn(err); msg(authErr(err.code)); }
};

onAuthStateChanged(auth, async u => {
  if (!u || !user || u.uid !== user.uid) { profile = null; odj = null; }
  user = u;
  if (u && u.email && !profile) { try { await loadAll(u); } catch (e) { console.warn(e); } }
  renderAuth();
});

// ---------------- rezultati + rang lista ----------------
// mode: 'k' kviz, 's' spoji parove, 't' tačno/netačno. Računa se najbolji rezultat u svakoj igri; ukupno = zbir.
async function submit(m, score) {
  if (Date.now() > END) return { ok: false, why: 'end' };
  if (!ready()) return { ok: false, why: 'guest' };
  score = Math.max(0, Math.min(MAX[m], Math.round(score)));
  try {
    const r = ref(db, 'soc/best/' + user.uid);
    const cur = (await get(r)).val() || {};
    const upd = { n: pubName(profile), o: odj, c: increment(1), ts: serverTimestamp() };
    const better = !(cur[m] >= score);
    if (better) upd[m] = score;
    await update(r, upd);
    const val = x => ((x === m && better ? score : cur[x]) || 0);
    const tot = val('k') + val('s') + val('t') + val('m') * 20;
    return { ok: true, better, total: tot };
  } catch (e) { console.warn('rezultat nije spremljen', e); return { ok: false, why: 'net' }; }
}
async function board() {
  const v = (await get(ref(db, 'soc/best'))).val() || {};
  return Object.entries(v).map(([u, x]) => ({ me: !!(user && u === user.uid), n: x.n, o: x.o, k: x.k || 0, s: x.s || 0, t: x.t || 0, m: x.m || 0, tm: x.tm || 0, c: x.c || 0, tot: (x.k || 0) + (x.s || 0) + (x.t || 0) + (x.m || 0) * 20 }))
    .sort((a, b) => b.tot - a.tot);
}

// ---------------- vrijeme učenja ----------------
// Dok je igra otvorena i vidljiva, a učenik nešto radi, svakih 30 sekundi dodaje 30 s u soc/best/{uid}/tm.
let lastAct = Date.now();
['click', 'keydown', 'touchstart', 'scroll'].forEach(ev => addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true }));
setInterval(async () => {
  if (!ready() || document.visibilityState !== 'visible' || Date.now() - lastAct > 120000) return;
  try { await update(ref(db, 'soc/best/' + user.uid), { n: pubName(profile), o: odj, tm: increment(30), ts: serverTimestamp() }); }
  catch (e) { console.warn('vrijeme nije spremljeno', e); }
}, 30000);

window.DLP = { submit, board, ready, login: () => openLogin(ready() ? undefined : (user && profile && !odj ? 'odj' : undefined)), odj: () => odj };
document.dispatchEvent(new CustomEvent('dlp-auth'));
