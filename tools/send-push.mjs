// Sends the daily "riječi dana" reminder to phones that turned it on and have not finished today's words.
// Runs in GitHub Actions (.github/workflows/podsjetnik.yml). Secrets: VAPID_PUBLIC, VAPID_PRIVATE, BOT_REFRESH.
// Logs only counts, never endpoints or user ids (the repo is public).
import webpush from 'web-push';
const API = 'AIzaSyCBTIKn-_zhFBTsXMZm0k3nfUwkC4ybwBE';
const DB = 'https://csc-igra-default-rtdb.europe-west1.firebasedatabase.app';
const DRY = process.env.DRY_RUN === 'true';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sarajevo' }).format(new Date());

const tok = await fetch('https://securetoken.googleapis.com/v1/token?key=' + API, {
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: process.env.BOT_REFRESH })
}).then(r => r.json());
if (!tok.id_token) { console.error('bot sign-in failed'); process.exit(1); }
const auth = '?auth=' + tok.id_token;

const all = await fetch(DB + '/push.json' + auth).then(r => r.json()) || {};
if (all.error) { console.error('read failed'); process.exit(1); }
webpush.setVapidDetails('https://denisinterdispatch-hue.github.io/csc-igra/rijeci/', process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);

const payload = JSON.stringify({
  title: '🔔 Riječi dana te čekaju!',
  body: 'Pogodi rijeku i planinu dana i popni se korak bliže vrhu ⛰️',
  url: './?src=push'
});
let sent = 0, skipped = 0, removed = 0, failed = 0;
for (const [uid, v] of Object.entries(all)) {
  if (!v || !v.s) continue;
  if (v.d === today) { skipped++; continue; }
  if (DRY) { sent++; continue; }
  try { await webpush.sendNotification(v.s, payload, { TTL: 6 * 3600, urgency: 'normal' }); sent++; }
  catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) { await fetch(`${DB}/push/${uid}.json${auth}`, { method: 'DELETE' }); removed++; }
    else failed++;
  }
}
console.log(`${today}${DRY ? ' (dry run)' : ''}: subscribed ${Object.keys(all).length}, sent ${sent}, already played ${skipped}, expired removed ${removed}, failed ${failed}`);
