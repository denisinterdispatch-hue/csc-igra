// Daily reminder: stores this phone's push subscription in Firebase (push/<uid>).
// The GitHub Actions job (tools/send-push.mjs) sends one reminder a day to phones that have not finished both words.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, ref, set, update, remove } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const VAPID = 'BKPUL380wGC9301kao7laP2KRj8UViRmVnXShIJ70wAekTGWmDJENooQLTbOqmKalSnG0t-Z4lSdZZObV0dmVOg';
const app = initializeApp({
  apiKey: 'AIzaSyCBTIKn-_zhFBTsXMZm0k3nfUwkC4ybwBE',
  authDomain: 'csc-igra.firebaseapp.com',
  databaseURL: 'https://csc-igra-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'csc-igra'
}, 'push');
const auth = getAuth(app), db = getDatabase(app);
const ready = new Promise(res => { const off = onAuthStateChanged(auth, u => { if (u) { off(); res(u); } }); });
async function user() { if (!auth.currentUser) await signInAnonymously(auth); return ready; }

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let reg = null;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => { reg = r; }).catch(() => {});

function b64(s) { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); }

async function status() {
  if (isIOS && !standalone) return 'ios-install';
  if (!supported) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const r = reg || await navigator.serviceWorker.ready;
  const s = await r.pushManager.getSubscription();
  return s && localStorage.getItem('cscPushOn') === '1' ? 'on' : 'off';
}

async function enable(today) {
  const p = await Notification.requestPermission();
  if (p !== 'granted') return p === 'denied' ? 'denied' : 'off';
  const r = reg || await navigator.serviceWorker.ready;
  let s = await r.pushManager.getSubscription();
  if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) });
  const u = await user();
  const j = s.toJSON();
  await set(ref(db, 'push/' + u.uid), { s: { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } }, d: today || '', ts: Date.now() });
  localStorage.setItem('cscPushOn', '1');
  return 'on';
}

async function disable() {
  try { const r = reg || await navigator.serviceWorker.ready; const s = await r.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch (_) {}
  try { const u = await user(); await remove(ref(db, 'push/' + u.uid)); } catch (_) {}
  localStorage.removeItem('cscPushOn');
  return 'off';
}

// called when both words of the day are finished, so tonight's reminder is skipped
async function played(today) {
  if (localStorage.getItem('cscPushOn') !== '1') return;
  try { const u = await user(); await update(ref(db, 'push/' + u.uid), { d: today }); } catch (_) {}
}

window.PUSH = { status, enable, disable, played, isIOS, standalone };
window.dispatchEvent(new Event('push-ready'));
