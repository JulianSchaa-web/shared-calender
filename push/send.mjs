// Läuft per GitHub Actions alle paar Minuten: sucht neu eingetragene Termine
// im Verlauf (Firestore "log") und schickt eine Push-Nachricht an alle Handys
// außer an die Person, die den Termin eingetragen hat.
import * as webpush from 'web-push';

const PROJECT = 'shared-calender-e0807';
const API_KEY = 'AIzaSyDKJ_kKpQvQVBhQ5_wpIjgdFP2EmqY6LE4';
const VAPID_PUBLIC = 'BHiFST5K_oO-esY6wHHbxLB4dr5dxHV17P2C6rBeWU3L3dRIlIumDpvnm9ZmQ1saEhtlFwkAAkYU-56SJIAUoAE';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY;
if (!VAPID_PRIVATE) { console.error('Secret VAPID_PRIVATE_KEY fehlt.'); process.exit(1); }
webpush.setVapidDetails('https://julianschaa-web.github.io/shared-calender/', VAPID_PUBLIC, VAPID_PRIVATE);

const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const api = async (path, opts = {}) => {
  const sep = path.includes('?') ? '&' : '?';
  const r = await fetch(BASE + path + sep + 'key=' + API_KEY, { ...opts, headers: { 'Content-Type': 'application/json' } });
  if (!r.ok && r.status !== 404) throw new Error(`${opts.method || 'GET'} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 404 ? null : r.json();
};
const val = f => f == null ? undefined : f.stringValue ?? f.booleanValue ?? f.timestampValue ?? f.integerValue;
const idOf = name => name.split('/').pop();

const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function when(date, time) {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(y, m - 1, d) - today) / 864e5);
  const day = diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : `${WD[new Date(y, m - 1, d).getDay()]}, ${d}. ${MON[m - 1]}`;
  return day + (time ? `, ${time} Uhr` : '');
}

// Nur Einträge der letzten 6 Stunden ansehen (alte nie nachträglich verschicken)
const since = new Date(Date.now() - 6 * 3600e3).toISOString();
const rows = await api(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery: {
  from: [{ collectionId: 'log' }],
  where: { fieldFilter: { field: { fieldPath: 'ts' }, op: 'GREATER_THAN', value: { timestampValue: since } } },
  orderBy: [{ field: { fieldPath: 'ts' }, direction: 'ASCENDING' }], limit: 200,
} }) });
const todo = (rows || []).filter(r => r.document).map(r => ({ id: idOf(r.document.name), f: r.document.fields }))
  .filter(x => val(x.f.action) === 'create' && val(x.f.pushed) !== true);
console.log(`${todo.length} neue Termine zu melden`);
if (!todo.length) process.exit(0);

const subsRes = await api('/subs?pageSize=300');
const subs = (subsRes?.documents || []).map(d => ({ id: idOf(d.name), who: val(d.fields.who), sub: JSON.parse(val(d.fields.sub)) }));
console.log(`${subs.length} angemeldete Geräte`);

for (const x of todo) {
  const who = val(x.f.who), eventId = val(x.f.eventId);
  const ev = eventId ? await api('/events/' + encodeURIComponent(eventId)) : null;
  if (ev) {   // Termin existiert noch (nicht direkt wieder gelöscht)
    const title = val(ev.fields.title) || val(x.f.title);
    const payload = JSON.stringify({ title: `Neuer Termin von ${who}`, body: `${title}\n${when(val(ev.fields.date), val(ev.fields.time))}`, id: eventId });
    for (const s of subs.filter(s => s.who !== who)) {
      try { await webpush.sendNotification(s.sub, payload, { TTL: 86400, urgency: 'normal' }); console.log(`  → ${s.who}`); }
      catch (e) {
        console.warn(`  ✗ ${s.who}: ${e.statusCode || e.message}`);
        if (e.statusCode === 404 || e.statusCode === 410) await api('/subs/' + s.id, { method: 'DELETE' });
      }
    }
  }
  await api(`/log/${x.id}?updateMask.fieldPaths=pushed`, { method: 'PATCH', body: JSON.stringify({ fields: { pushed: { booleanValue: true } } }) });
}
