// Prijava + rang lista + 3 igre dnevno za "Brzinac".
// Isti Firebase projekat i isti računi (users/{uid}: f, l, e, ok) kao "Ne ljuti se" i "Demokratija".
// Podaci: brz/day/{uid}/{datum} = broj odigranih igara tog dana (najviše 3),
//         brz/best/{uid} = najbolji rezultat ikad, brz/today/{datum}/{uid} = najbolji rezultat tog dana.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, ref, get, set, update, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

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
const PER_DAY = 3, MAX_SCORE = 60000;
let user = null, profile = null;
const pubName = p => p.f + ' ' + p.l.charAt(0).toUpperCase() + '.';
const ready = () => !!(user && user.email && profile);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sarajevo' }).format(new Date());
const msg = (t, ok) => { const e = $('lgMsg'); e.textContent = t || ''; e.className = 'formMsg ' + (ok ? 'ok' : 'err'); };

function renderAuth() {
  const el = $('authLine');
  if (ready()) {
    el.innerHTML = '<span>✅ <b></b></span><button type="button" class="link" id="logoutBtn">Odjava</button>';
    el.querySelector('b').textContent = pubName(profile);
    $('logoutBtn').onclick = async () => { await signOut(auth); profile = null; renderAuth(); };
  } else {
    el.innerHTML = '<button type="button" class="loginBtn" id="loginBtn">Prijavi se</button>';
    $('loginBtn').onclick = () => openLogin();
  }
  document.dispatchEvent(new CustomEvent('brz-auth'));
}

// ---------- prijava (isti računi kao ostale igre) ----------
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
    } else {
      user = (await signInWithEmailAndPassword(auth, em, pw)).user;
    }
    profile = (await get(ref(db, 'users/' + user.uid))).val();
    if (!profile) { setMode('new'); $('lgEmail').value = em; msg('Prijavljen/a si, ali fali ime i prezime – upiši ih, istu lozinku i označi pristanak.'); return; }
    localStorage.setItem('cscLogin', JSON.stringify({ f: profile.f, l: profile.l, e: user.email, done: true }));
    renderAuth(); $('loginModal').hidden = true;
    window.toast && window.toast('Prijava uspjela – tvoji rezultati ulaze u rang listu! 🏆');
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
  if (u && u.email && !profile) { try { profile = (await get(ref(db, 'users/' + u.uid))).val(); } catch (e) { console.warn(e); } }
  renderAuth();
});

// ---------- 3 igre dnevno ----------
function guestUsed() { const g = JSON.parse(localStorage.getItem('brzGuest') || '{}'); return g.d === today() ? g.n : 0; }
async function playsLeft() {
  if (!ready()) return PER_DAY - guestUsed();
  try { const v = (await get(ref(db, 'brz/day/' + user.uid + '/' + today()))).val() || 0; return Math.max(0, PER_DAY - v); }
  catch (e) { console.warn(e); return PER_DAY - guestUsed(); }
}
// troši jednu od 3 igre; vraća false ako su danas potrošene
async function usePlay() {
  if (!ready()) {
    const n = guestUsed(); if (n >= PER_DAY) return false;
    localStorage.setItem('brzGuest', JSON.stringify({ d: today(), n: n + 1 })); return true;
  }
  try {
    const r = await runTransaction(ref(db, 'brz/day/' + user.uid + '/' + today()), c => ((c || 0) >= PER_DAY ? undefined : (c || 0) + 1));
    return r.committed;
  } catch (e) {
    // baza nije dostupna (internet ili pravila): broji na ovom uređaju da igra ipak radi
    console.warn('brojač igara', e);
    const n = guestUsed(); if (n >= PER_DAY) return false;
    localStorage.setItem('brzGuest', JSON.stringify({ d: today(), n: n + 1 })); return true;
  }
}

// ---------- rezultati ----------
async function submit(score) {
  if (!ready()) return { ok: false, why: 'guest' };
  score = Math.max(0, Math.min(MAX_SCORE, Math.round(score)));
  const d = today(), n = pubName(profile);
  try {
    const bRef = ref(db, 'brz/best/' + user.uid), tRef = ref(db, 'brz/today/' + d + '/' + user.uid);
    const [b, t] = await Promise.all([get(bRef), get(tRef)]);
    const best = (b.val() || {}).s || 0, tbest = (t.val() || {}).s || 0;
    const jobs = [];
    if (score > best) jobs.push(set(bRef, { n, s: score, ts: serverTimestamp() }));
    if (score > tbest) jobs.push(set(tRef, { n, s: score }));
    await Promise.all(jobs);
    return { ok: true, record: score > best, best: Math.max(best, score) };
  } catch (e) { console.warn('rezultat nije spremljen', e); return { ok: false, why: 'net' }; }
}
async function board(kind) {
  const path = kind === 'today' ? 'brz/today/' + today() : 'brz/best';
  const v = (await get(ref(db, path))).val() || {};
  return Object.entries(v).map(([u, x]) => ({ me: !!(user && u === user.uid), n: x.n, s: x.s || 0 })).sort((a, b) => b.s - a.s);
}

window.BRZ = { ready, playsLeft, usePlay, submit, board, login: () => openLogin(), PER_DAY };
document.dispatchEvent(new CustomEvent('brz-auth'));
