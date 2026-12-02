// Prijava + rang lista za Šah.
// Isti Firebase projekat i isti računi (users/{uid}: f, l, e, ok) kao ostale igre na denisinterdispatch-hue.github.io.
// Podaci: sah/best/{uid} = { n, w (pobjede), d (remi), l (porazi), g (odigrano), pts (bodovi), ts } – javna rang lista.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, ref, get, set, update, serverTimestamp, increment } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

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
let user = null, profile = null;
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
    } else {
      user = (await signInWithEmailAndPassword(auth, em, pw)).user;
    }
    await loadProfile(user);
    if (!profile) { setMode('new'); $('lgEmail').value = em; msg('Prijavljen/a si, ali fali ime i prezime – upiši ih, istu lozinku i označi pristanak.'); return; }
    localStorage.setItem('cscLogin', JSON.stringify({ f: profile.f, l: profile.l, e: user.email, done: true }));
    renderAuth(); $('loginModal').hidden = true;
    window.toast && window.toast('Prijava uspjela – tvoje pobjede ulaze u rang listu! 🏆');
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
  renderAuth();
});

// res: 'w' pobjeda, 'd' remi, 'l' poraz; pts: bodovi za tu partiju (0–50)
async function submit(res, pts) {
  if (!ready()) return { ok: false, why: 'guest' };
  pts = Math.max(0, Math.min(50, Math.round(pts)));
  try {
    const upd = { n: pubName(profile), g: increment(1), [res]: increment(1), ts: serverTimestamp() };
    if (pts) upd.pts = increment(pts);
    await update(ref(db, 'sah/best/' + user.uid), upd);
    const me = (await get(ref(db, 'sah/best/' + user.uid))).val() || {};
    return { ok: true, me };
  } catch (e) { console.warn('rezultat nije spremljen', e); return { ok: false, why: 'net' }; }
}
async function board() {
  const v = (await get(ref(db, 'sah/best'))).val() || {};
  return Object.entries(v).map(([u, x]) => ({ me: !!(user && u === user.uid), n: x.n, w: x.w || 0, d: x.d || 0, l: x.l || 0, g: x.g || 0, pts: x.pts || 0 }));
}
async function mine() { if (!ready()) return null; return (await get(ref(db, 'sah/best/' + user.uid))).val() || {}; }
window.SAH = { submit, board, mine, ready, login: () => openLogin() };
document.dispatchEvent(new CustomEvent('sah-auth'));
