// Online play for "Ne ljuti se – CSC kamp": sign-in by email + password (new players also give name + surname),
// rooms with friends (4-letter code / link), matchmaking with strangers, synced moves, points + leaderboard.
// Backend: Firebase Authentication + Realtime Database (organiser's Firebase project).
// Every phone runs the same game engine (index.html); rolls and piece choices travel as events,
// so all phones apply the same moves in the same order.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, connectAuthEmulator, onAuthStateChanged, signInAnonymously, isSignInWithEmailLink, signInWithEmailLink, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, connectDatabaseEmulator, ref, get, set, update, push, remove, onValue, onChildAdded, off, runTransaction, onDisconnect, serverTimestamp, query, orderByChild, startAt } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

// Filled in once the organiser's Firebase project exists (Project settings > Your apps > Web app config).
// (Web config is public by design; access is controlled by the database rules in backend/database.rules.json.)
const FB_CONFIG = {
  apiKey: 'AIzaSyCBTIKn-_zhFBTsXMZm0k3nfUwkC4ybwBE',
  authDomain: 'csc-igra.firebaseapp.com',
  databaseURL: 'https://csc-igra-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'csc-igra',
  appId: '1:479142054910:web:90d242aed36c7fd5b9ceaf'
};
// localhost uses the Firebase emulators, unless the page is opened with ?prod
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !new URLSearchParams(location.search).has('prod');
const cfg = LOCAL ? { apiKey: 'demo-key', authDomain: 'demo-csc-igra.firebaseapp.com', projectId: 'demo-csc-igra', databaseURL: 'http://127.0.0.1:9000?ns=demo-csc-igra-default-rtdb' } : FB_CONFIG;

const RANDOM_WAIT = 60000;   // matchmaking: start after 60 s with 2-3 players
const AWAY_AFTER = 90000;    // player disconnected this long on their turn -> computer plays for them (screen lock / other app)
const IDLE_AFTER = 75000;    // player online but not playing this long -> computer plays for them
const WARN_BEFORE = 20000;   // countdown shown this long before the computer takes over
const CAP = { f: 3, r: 6, c: 6 }; // scored games per day: same friends group / strangers / vs computer
const TZ = 'Europe/Sarajevo';
const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const $ = id => document.getElementById(id);

if (cfg) start();

function start() {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  auth.languageCode = 'hr'; // sign-in email in Croatian (closest available to Bosnian)
  const db = getDatabase(app);
  if (LOCAL) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectDatabaseEmulator(db, '127.0.0.1', 9000); }

  let user = null, profile = null, offset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  const now = () => Date.now() + offset;
  const pubName = (f, l) => f + ' ' + l.charAt(0).toUpperCase() + '.';
  const registered = () => !!(user && !user.isAnonymous && user.email && profile);
  const myName = () => registered() ? pubName(profile.f, profile.l) : (($('onNick').value || '').trim() || 'Gost');
  const dayOf = ms => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ms));
  const msg = (id, t, ok) => { const e = $(id); e.textContent = t || ''; e.className = 'formMsg ' + (ok ? 'ok' : 'err'); };

  // ---------------- sign-in ----------------
  function renderAuth() {
    const el = $('authLine');
    if (registered()) {
      el.innerHTML = '✅ Prijavljen: <b></b> – bodovi se računaju · <button type="button" id="logoutBtn">Odjava</button>';
      el.querySelector('b').textContent = pubName(profile.f, profile.l);
      $('logoutBtn').onclick = async () => { await signOut(auth); profile = null; renderAuth(); };
    } else {
      el.innerHTML = 'Igrati mogu svi. Bodove dobijaju prijavljeni: <button type="button" id="loginBtn">Prijavi se</button>';
      $('loginBtn').onclick = openLogin;
    }
  }
  // two modes: 'new' (name, surname, email, password, consent) and 'old' (email, password)
  let lgMode = 'new';
  function setLgMode(m) {
    lgMode = m;
    $('lgNewTab').className = m === 'new' ? 'btn' : 'ghost'; $('lgOldTab').className = m === 'old' ? 'btn' : 'ghost';
    $('lgNewTab').setAttribute('aria-pressed', m === 'new'); $('lgOldTab').setAttribute('aria-pressed', m === 'old');
    document.querySelectorAll('#loginForm .lgNewOnly').forEach(el => el.hidden = m !== 'new');
    $('lgForgot').hidden = m !== 'old';
    $('lgPass').autocomplete = m === 'new' ? 'new-password' : 'current-password';
    $('lgSend').textContent = m === 'new' ? 'Registruj se' : 'Prijavi se';
    $('lgSend').disabled = false; msg('lgMsg', '');
  }
  function openLogin() {
    const p = JSON.parse(localStorage.getItem('cscLogin') || '{}');
    $('lgFirst').value = p.f || ''; $('lgLast').value = p.l || ''; $('lgEmail').value = p.e || ''; $('lgPass').value = ''; $('lgOk').checked = false;
    setLgMode(p.done ? 'old' : 'new'); $('loginModal').hidden = false;
  }
  $('lgNewTab').onclick = () => setLgMode('new');
  $('lgOldTab').onclick = () => setLgMode('old');
  $('lgClose').onclick = () => { $('loginModal').hidden = true; };
  const authErr = c => ({
    'auth/email-already-in-use': 'Ovaj email već ima račun – izaberi „Već imam račun“.',
    'auth/invalid-credential': 'Pogrešan email ili lozinka.', 'auth/wrong-password': 'Pogrešan email ili lozinka.', 'auth/user-not-found': 'Pogrešan email ili lozinka.',
    'auth/invalid-email': 'Upiši ispravan email.', 'auth/weak-password': 'Lozinka treba imati bar 6 znakova.',
    'auth/too-many-requests': 'Previše pokušaja – pričekaj malo pa probaj ponovo.', 'auth/network-request-failed': 'Nema interneta – provjeri vezu.'
  })[c] || 'Nije uspjelo – pokušaj ponovo.';
  async function loadProfile(u) { const pr = (await get(ref(db, 'users/' + u.uid))).val(); if (user && user.uid === u.uid) profile = pr; return pr; }
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const cl = v => v.trim().replace(/\s+/g, ' ');
    const f = cl($('lgFirst').value), l = cl($('lgLast').value), em = $('lgEmail').value.trim(), pw = $('lgPass').value;
    if (lgMode === 'new') {
      if (f.length < 2) return msg('lgMsg', 'Upiši ime.');
      if (l.length < 2) return msg('lgMsg', 'Upiši prezime.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return msg('lgMsg', 'Upiši ispravan email.');
    if (pw.length < 6) return msg('lgMsg', 'Lozinka treba imati bar 6 znakova.');
    if (lgMode === 'new' && !$('lgOk').checked) return msg('lgMsg', 'Označi pristanak (za djecu – roditelj).');
    $('lgSend').disabled = true; msg('lgMsg', lgMode === 'new' ? 'Pravim račun…' : 'Prijavljujem…', true);
    try {
      let u;
      if (lgMode === 'new') {
        u = (await createUserWithEmailAndPassword(auth, em, pw)).user; user = u;
        await set(ref(db, 'users/' + u.uid), { f, l, e: u.email, ok: true, ts: serverTimestamp() });
      } else {
        u = (await signInWithEmailAndPassword(auth, em, pw)).user; user = u;
      }
      const pr = await loadProfile(u);
      localStorage.setItem('cscLogin', JSON.stringify({ f: pr ? pr.f : f, l: pr ? pr.l : l, e: em, done: true }));
      if (!pr) { setLgMode('new'); $('lgEmail').value = em; msg('lgMsg', 'Prijavljen si, ali fali ime i prezime – upiši ih, istu lozinku i označi pristanak.'); return; }
      renderAuth(); $('loginModal').hidden = true;
      toast(lgMode === 'new' ? 'Račun napravljen – bodovi se računaju! 🏆' : 'Prijava uspjela – bodovi se računaju! 🏆');
    } catch (err) {
      // account exists but has no profile yet (e.g. created before): sign in and save the profile
      if (err.code === 'auth/email-already-in-use' && lgMode === 'new') {
        try {
          const u = (await signInWithEmailAndPassword(auth, em, pw)).user; user = u;
          if (!(await loadProfile(u))) { await set(ref(db, 'users/' + u.uid), { f, l, e: u.email, ok: true, ts: serverTimestamp() }); await loadProfile(u); }
          localStorage.setItem('cscLogin', JSON.stringify({ f: profile.f, l: profile.l, e: em, done: true }));
          renderAuth(); $('loginModal').hidden = true; toast('Prijava uspjela – bodovi se računaju! 🏆'); return;
        } catch (e2) { /* wrong password -> show the normal message */ }
      }
      console.warn(err); $('lgSend').disabled = false; msg('lgMsg', authErr(err.code));
    }
  });
  $('lgForgot').onclick = async () => {
    const em = $('lgEmail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return msg('lgMsg', 'Upiši svoj email pa klikni „Zaboravio/la sam lozinku“.');
    try { await sendPasswordResetEmail(auth, em); msg('lgMsg', 'Ako taj email ima račun, stiže mu link za novu lozinku.', true); }
    catch (err) { console.warn(err); msg('lgMsg', authErr(err.code)); }
  };
  async function finishEmailLink() {
    if (!isSignInWithEmailLink(auth, location.href)) return;
    const p = JSON.parse(localStorage.getItem('cscLogin') || '{}');
    let em = p.e;
    if (!em) em = window.prompt('Upiši email na koji je stigao link za prijavu:') || '';
    try {
      const cred = await signInWithEmailLink(auth, em, location.href);
      if (p.f && p.l) { await set(ref(db, 'users/' + cred.user.uid), { f: p.f, l: p.l, e: em, ok: true, ts: serverTimestamp() }); }
      user = cred.user; profile = (await get(ref(db, 'users/' + cred.user.uid))).val(); renderAuth();
      history.replaceState(null, '', location.pathname);
      toast('Prijava uspjela – bodovi se računaju! 🏆');
    } catch (err) { console.warn(err); toast('Link za prijavu ne važi više – pošalji novi.'); history.replaceState(null, '', location.pathname); }
  }
  onAuthStateChanged(auth, async u => {
    if (!u || !user || u.uid !== user.uid) profile = null;
    user = u;
    if (u && !u.isAnonymous && !profile) { try { await loadProfile(u); } catch (e) { } }
    renderAuth();
  });
  async function ensureUser() { if (!auth.currentUser) await signInAnonymously(auth); user = auth.currentUser; return user; }

  // ---------------- rooms ----------------
  let room = null; // {code, type, slot, ref, unsub[]}
  const seatKeys = ['s0', 's1', 's2', 's3'];
  function newCode() { let c = ''; for (let i = 0; i < 4; i++) c += CODE_CH[Math.floor(Math.random() * CODE_CH.length)]; return c; }

  function openOnline(type, code) {
    $('onModal').hidden = false; $('onLobby').hidden = true; $('onCodeBox').hidden = true;
    ['onStart', 'onCpu', 'onWait'].forEach(id => $(id).hidden = true);
    $('onNickWrap').hidden = registered(); $('onNick').value = localStorage.getItem('cscNick') || '';
    msg('onMsg', '');
    if (type === 'f') {
      $('onTitle').textContent = '👫 Igra s prijateljima';
      $('onText').textContent = 'Napravi sobu i pošalji kod prijateljima, ili upiši kod koji si dobio. Igra od 2 do 4 igrača, svako sa svog mobitela.';
      $('onJoin').hidden = false; $('onSearch').hidden = true; $('onCode').value = code || '';
      if (code) join(code, 'f');
    } else {
      $('onTitle').textContent = '🎲 Igra s nepoznatim';
      $('onText').textContent = 'Tražimo igrače. Partija kreće kad se skupe 4, ili nakon 60 sekundi sa 2–3 igrača.';
      $('onJoin').hidden = true; $('onSearch').hidden = false;
    }
    if (!registered()) $('onText').textContent += ' Igraš kao gost – bodove dobijaju samo prijavljeni.';
  }
  const nickOk = () => {
    if (registered()) return true;
    const n = $('onNick').value.trim();
    if (n.length < 2) { msg('onMsg', 'Upiši svoje ime u igri.'); $('onNick').focus(); return false; }
    localStorage.setItem('cscNick', n); return true;
  };
  $('randBtn').onclick = () => openOnline('r');
  $('friendsBtn').onclick = () => openOnline('f');
  $('onCreate').onclick = async () => {
    if (!nickOk()) return; await ensureUser();
    let code = newCode();
    for (let k = 0; k < 5 && (await get(ref(db, 'rooms/' + code + '/st'))).exists(); k++) code = newCode();
    await set(ref(db, 'rooms/' + code), { t: 'f', host: user.uid, ts: serverTimestamp(), st: 'lobby' });
    join(code, 'f');
  };
  $('onEnter').onclick = () => { if (!nickOk()) return; join($('onCode').value.trim().toUpperCase(), 'f'); };
  $('onSearch').onclick = async () => {
    if (!nickOk()) return; await ensureUser();
    $('onSearch').hidden = true; msg('onMsg', 'Tražim igrače…', true);
    const mine = newCode();
    await set(ref(db, 'rooms/' + mine), { t: 'r', host: user.uid, ts: serverTimestamp(), st: 'lobby' });
    const res = await runTransaction(ref(db, 'mm/open'), o => {
      if (o && o.c && now() - o.ts < RANDOM_WAIT - 5000) return o;
      return { c: mine, ts: now() };
    });
    const code = res.snapshot.val().c;
    if (code !== mine) await remove(ref(db, 'rooms/' + mine));
    join(code, 'r');
  };
  $('onLeave').onclick = () => leave();
  $('onShareRoom').onclick = () => {
    const url = GAME_URL + '?soba=' + room.code, text = 'Igrajmo „Ne ljuti se – CSC kamp“! Uđi u moju sobu: ' + url;
    if (navigator.share) navigator.share({ text }).catch(() => { }); else navigator.clipboard.writeText(text).then(() => toast('Link kopiran ✓'));
  };

  async function join(code, type) {
    if (!/^[A-Z2-9]{4}$/.test(code)) return msg('onMsg', 'Kod ima 4 znaka.');
    await ensureUser();
    const rRef = ref(db, 'rooms/' + code);
    const r0 = (await get(rRef)).val();
    if (!r0) return msg('onMsg', 'Soba ' + code + ' ne postoji.');
    if (r0.st !== 'lobby') return msg('onMsg', 'Partija u sobi ' + code + ' je već počela.');
    let slot = -1;
    const tx = await runTransaction(ref(db, 'rooms/' + code + '/seats'), seats => {
      seats = seats || {};
      for (const k of seatKeys) if (seats[k] && seats[k].u === user.uid) { slot = +k[1]; return seats; }
      const free = seatKeys.find(k => !seats[k]);
      if (!free) return; // full -> abort
      slot = +free[1]; seats[free] = { u: user.uid, n: myName(), r: registered() };
      return seats;
    });
    if (!tx.committed || slot < 0) return msg('onMsg', 'Soba je puna.');
    room = { code, type: r0.t || type, slot, ref: rRef, unsub: [], started: false, t0: r0.ts || now() };
    onDisconnect(ref(db, 'rooms/' + code + '/seats/s' + slot)).remove();
    set(ref(db, 'rooms/' + code + '/on/s' + slot), true); onDisconnect(ref(db, 'rooms/' + code + '/on/s' + slot)).remove();
    $('onJoin').hidden = true; $('onSearch').hidden = true; $('onNickWrap').hidden = true; $('onLobby').hidden = false;
    if (room.type === 'f') { $('onCodeBox').hidden = false; $('onCodeShow').textContent = code; }
    msg('onMsg', '');
    const h = onValue(rRef, s => lobbyUpdate(s.val()));
    room.unsub.push(() => off(rRef, 'value', h));
    room.timer = setInterval(() => lobbyTick(), 1000);
  }

  let lastRoom = null;
  function lobbyUpdate(r) {
    if (!room) return;
    lastRoom = r;
    if (!r) { leave('Soba je zatvorena.'); return; }
    if (r.st === 'play' && !room.started) { startOnline(r); return; }
    if (room.started) { NET && NET.onRoom(r); return; }
    const seats = r.seats || {};
    $('onSeats').innerHTML = '';
    seatKeys.forEach((k, t) => {
      const d = document.createElement('div'); d.className = 'seat' + (seats[k] ? '' : ' empty');
      d.innerHTML = '<span class="emb" style="border-color:' + TEAMS[t].hex + '">' + embSvg(t, TEAMS[t].hex) + '</span><span></span><small></small>';
      d.children[1].textContent = seats[k] ? seats[k].n + (t === room.slot ? ' (ti)' : '') : 'čeka se igrač…';
      d.children[2].textContent = seats[k] ? (seats[k].r ? '🏆' : 'gost') : TEAMS[t].name;
      $('onSeats').appendChild(d);
    });
    const n = Object.keys(seats).length, first = seatKeys.findIndex(k => seats[k]) === room.slot;
    $('onStart').hidden = !(room.type === 'f' && first && n >= 2);
    if (room.type === 'f') $('onText').textContent = n < 2 ? 'Čekamo prijatelje… Pošalji im kod ili link.' : n + ' igrača u sobi. ' + (first ? 'Klikni „Kreni!“ kad ste svi tu.' : 'Čekamo da prvi igrač pokrene partiju.');
    if (room.type === 'r' && n >= 4 && first) begin();
  }
  function lobbyTick() {
    if (!room || room.started || room.type !== 'r' || !lastRoom) return;
    const seats = lastRoom.seats || {}, n = Object.keys(seats).length;
    const left = Math.max(0, Math.ceil((RANDOM_WAIT - (now() - (lastRoom.ts || now()))) / 1000));
    const first = seatKeys.findIndex(k => seats[k]) === room.slot;
    if (left > 0) { $('onText').textContent = n + ' od 4 igrača · kreće za ' + left + ' s'; return; }
    if (n >= 2) { if (first) begin(); return; }
    $('onText').textContent = 'Trenutno niko drugi ne traži igru.';
    $('onCpu').hidden = false; $('onWait').hidden = false;
  }
  $('onWait').onclick = async () => {
    $('onCpu').hidden = true; $('onWait').hidden = true;
    await update(room.ref, { ts: serverTimestamp() });
    await runTransaction(ref(db, 'mm/open'), () => ({ c: room.code, ts: now() }));
  };
  $('onCpu').onclick = () => { leave(); $('playBtn').click(); };
  $('onStart').onclick = () => begin();

  async function begin() {
    if (!room || room.beginning) return; room.beginning = true;
    await runTransaction(room.ref, r => {
      if (!r || r.st !== 'lobby') return r;
      const seats = r.seats || {}; const n = Object.keys(seats).length;
      if (n < 2) return r;
      r.st = 'play'; r.np = n; r.pl = seats; r.g = Object.values(seats).map(x => x.u).sort().join(','); return r;
    });
    if (room.type === 'r') runTransaction(ref(db, 'mm/open'), o => (o && o.c === room.code) ? null : o);
    room.beginning = false;
  }

  // ---------------- the online game ----------------
  function startOnline(r) {
    room.started = true; clearInterval(room.timer);
    onDisconnect(ref(db, 'rooms/' + room.code + '/seats/s' + room.slot)).cancel();
    $('onModal').hidden = true;
    const pl = r.pl || {}, names = [], players = [];
    seatKeys.forEach((k, t) => { names[t] = pl[k] ? pl[k].n : null; players[t] = !pl[k] ? 'off' : t === room.slot ? 'human' : 'remote'; });
    const evRef = ref(db, 'rooms/' + room.code + '/ev');
    let queue = [], count = 0, sentKey = '', lastEv = Date.now(), on = r.on || {};
    const isDriver = () => { const live = seatKeys.map((k, t) => on[k] && S.players[t] !== 'off' ? t : -1).filter(t => t >= 0); return live.length ? live[0] === room.slot : true; };
    const send = (key, e) => { if (sentKey === key) return; sentKey = key; push(evRef, { ...e, ts: serverTimestamp() }); };
    NET = {
      code: room.code, type: room.type, mySlot: room.slot, np: r.np, g: r.g, names,
      wantRoll() { const t = S.turn; if (S.players[t] === 'human' || (S.players[t] === 'cpu' && isDriver())) send('r' + count, { k: 'r', s: t, d: 1 + Math.floor(Math.random() * 6) }); },
      wantMove(t, i) { send('m' + count, { k: 'm', s: t, i }); },
      onPlace(t, place) { if (t === room.slot && S.players[t] === 'human') saveResult(room.type, NET.np, place, room.code, 's' + t, NET.g); },
      onRoom(rr) { on = (rr && rr.on) || {}; }
    };
    window.startGame(players);
    say('Online partija! ' + (S.players[S.turn] === 'human' ? 'Ti počinješ – baci kocku.' : 'Počinje ' + who(S.turn) + '.'));
    const h = onChildAdded(evRef, s => { queue.push(s.val()); pump(); });
    room.unsub.push(() => off(evRef, 'child_added', h));
    function pump() {
      while (queue.length) {
        const e = queue[0];
        if (busy || PEND > 0) { setTimeout(pump, 80); return; }
        if (S.winner !== null) { queue = []; return; }
        if (e.k === 'a') { queue.shift(); count++; lastEv = Date.now(); applyAway(e.s); continue; }
        if (e.k === 'b') { queue.shift(); count++; lastEv = Date.now(); applyBack(e.s); continue; }
        if (e.s !== S.turn) { queue.shift(); count++; continue; } // stale / out of turn
        if (e.k === 'r') { if (S.rolled) { queue.shift(); count++; continue; } queue.shift(); count++; lastEv = Date.now(); roll(e.d); continue; }
        if (e.k === 'm') {
          queue.shift(); count++;
          if (!S.rolled) continue;
          const m = moves(S.turn, S.dice).find(x => x.i === e.i);
          if (m) { lastEv = Date.now(); doMove(S.turn, e.i, m.to); }
          continue;
        }
        queue.shift(); count++;
      }
    }
    function applyAway(t) {
      if (S.players[t] === 'off' || S.players[t] === 'cpu') return;
      if (t === room.slot) toast('Predugo nisi igrao – računar igra umjesto tebe.'); else toast(who(t) + ' je izašao – računar igra umjesto njega.');
      S.players[t] = 'cpu'; renderPanel(); backBtn();
      if (S.turn === t) { if (!S.rolled) later(roll, 500); else { const m = moves(t, S.dice); if (m.length) later(() => cpuMove(m), 500); } }
    }
    function applyBack(t) {
      if (S.players[t] !== 'cpu' || !names[t]) return;
      S.players[t] = t === room.slot ? 'human' : 'remote'; renderPanel(); backBtn();
      if (t === room.slot) toast('Opet igraš ti! 🎲'); else toast(who(t) + ' se vratio u igru.');
      if (S.turn === t && !S.rolled) say(t === room.slot ? 'Na redu: ti – baci kocku!' : 'Na redu: ' + who(t) + '…');
    }
    // big "back to the game" button for a player the computer is playing for
    function backBtn() {
      let b = document.getElementById('backBtn');
      const show = NET && S.players[room.slot] === 'cpu' && S.winner === null;
      if (!b) {
        b = document.createElement('button'); b.id = 'backBtn'; b.className = 'btn'; b.type = 'button';
        b.textContent = '🙋 Vrati se u igru';
        b.style.cssText = 'position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:60;font-size:18px;padding:16px 26px;box-shadow:0 10px 30px rgba(0,0,0,.6)';
        b.onclick = () => { send('b' + count + room.slot, { k: 'b', s: room.slot }); b.disabled = true; setTimeout(() => { b.disabled = false; }, 2500); };
        document.body.appendChild(b);
      }
      b.hidden = !show;
    }
    room.unsub.push(() => { const b = document.getElementById('backBtn'); if (b) b.remove(); });
    let warned = -1;
    room.watch = setInterval(() => {
      if (!NET || S.winner !== null || busy || PEND > 0 || queue.length) return;
      const t = S.turn, idle = Date.now() - lastEv;
      // countdown before the computer takes over (shown on every phone)
      if (S.players[t] === 'human' || S.players[t] === 'remote') {
        const limit = (S.players[t] === 'remote' && !on['s' + t]) ? AWAY_AFTER : IDLE_AFTER;
        const left = Math.ceil((limit - idle) / 1000);
        if (idle > limit - WARN_BEFORE && left > 0) {
          if (S.players[t] === 'human') { say('⏰ Tvoj red! Igraj – još ' + left + ' s, pa računar igra umjesto tebe.'); if (warned !== count) { warned = count; try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { } } }
          else say('Čekamo ' + who(t) + '… još ' + left + ' s');
        }
      }
      if (!isDriver()) return;
      if (S.players[t] === 'remote' && ((!on['s' + t] && idle > AWAY_AFTER) || idle > IDLE_AFTER)) send('a' + count + t, { k: 'a', s: t });
      else if (S.players[t] === 'cpu' && !S.rolled && idle > 2500) NET.wantRoll();
      else if (S.players[t] === 'human' && idle > IDLE_AFTER) send('a' + count + t, { k: 'a', s: t });
    }, 1000);
  }

  function leave(why) {
    if (room) {
      room.unsub.forEach(f => f()); clearInterval(room.timer); clearInterval(room.watch);
      const base = 'rooms/' + room.code;
      onDisconnect(ref(db, base + '/on/s' + room.slot)).cancel(); remove(ref(db, base + '/on/s' + room.slot));
      if (!room.started) { onDisconnect(ref(db, base + '/seats/s' + room.slot)).cancel(); remove(ref(db, base + '/seats/s' + room.slot)); }
      room = null;
    }
    const wasOnline = !!NET; NET = null;
    $('onModal').hidden = true;
    if (wasOnline) { $('winModal').hidden = true; $('game').hidden = true; $('intro').hidden = false; fire(false); scrollTo(0, 0); }
    if (why) toast(why);
  }

  // ---------------- points + leaderboard ----------------
  async function saveResult(t, np, pl, roomCode, s, g) {
    if (!registered()) return;
    try {
      await push(ref(db, 'results'), { u: user.uid, n: pubName(profile.f, profile.l), t, np, pl, room: roomCode, s, g: g || '', ts: serverTimestamp() });
    } catch (e) { console.warn('result not saved', e); toast('Bodovi nisu spremljeni – provjeri internet.'); }
  }
  function points(r) { return r.t === 'c' ? (r.pl === 1 ? 1 : 0) : ptsFor(r.np, r.pl); }
  async function top() {
    const from = CONTEST.start ? new Date(CONTEST.start + 'T00:00:00').getTime() : 0;
    const to = CONTEST.end ? new Date(CONTEST.end + 'T23:59:59').getTime() : Infinity;
    const snap = await get(query(ref(db, 'results'), orderByChild('ts'), startAt(from)));
    const rows = []; snap.forEach(c => { rows.push(c.val()); });
    rows.sort((a, b) => a.ts - b.ts);
    const games = {}, seen = new Set(), tot = {};
    for (const r of rows) {
      if (!r || r.ts > to) continue;
      const once = r.u + '|' + r.room + '|' + r.pl + (r.t === 'c' ? '|' + r.ts : ''); if (seen.has(once)) continue; seen.add(once);
      const day = dayOf(r.ts);
      const key = r.t === 'f' ? 'f|' + r.g + '|' + day : r.t + '|' + r.u + '|' + day;
      const set_ = games[key] || (games[key] = new Set());
      if (!set_.has(r.room) && set_.size >= (CAP[r.t] || 0)) continue; // daily cap reached
      if (r.t !== 'c') set_.add(r.room); else set_.add(r.room + set_.size);
      const p = points(r); if (p <= 0) continue;
      const x = tot[r.u] || (tot[r.u] = { n: r.n, w: 0 }); x.w += p; x.n = r.n;
    }
    return Object.values(tot).sort((a, b) => b.w - a.w).slice(0, 10);
  }

  // bug reports: write-only for players, organiser reads them in the Firebase console (Realtime Database > reports)
  async function report(m, em, ctx) {
    await ensureUser();
    const c = ctx || {};
    const cut = (v, n) => String(v || '').slice(0, n);
    await push(ref(db, 'reports'), { m: cut(m, 1500), e: cut(em, 80), u: user.uid, n: registered() ? pubName(profile.f, profile.l) : cut(($('onNick').value || '').trim(), 16),
      scr: cut(c.scr, 20), ua: cut(c.ua, 300), mode: cut(c.mode, 20), room: cut(c.room, 4), turn: cut(c.turn, 2), pl: cut(c.pl, 40), v: '2026-11-28', ts: serverTimestamp() });
  }
  window.ONLINE = {
    registered, top, leave, report,
    localWin() { if (registered()) saveResult('c', 1, 1, 'local', '', ''); }
  };
  $('onlineBox').hidden = false;
  finishEmailLink();
  const sp = new URLSearchParams(location.search).get('soba');
  if (sp) { history.replaceState(null, '', location.pathname); setTimeout(() => openOnline('f', sp.toUpperCase()), 600); }
}
