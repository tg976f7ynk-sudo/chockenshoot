// Liefert das Spiel aus und führt die Rangliste (D1).
import html from './index.html';

// Höchste mögliche Punktzahl je Level: Vögel * 3 + Möwen * 5 + 90 Zugabe + 48 Silvester-Böllerhühner
// (12 Hühner aus dem Gras * 3, 8 Spatzen * 3, 3 Schriftbänder * 10). Neues Level im Spiel: hier ergänzen.
// Ab Level 9 dazu Schrotflinte: höchstens 2 Zusatzpunkte für jeden der 130 Vögel, die Punkte bringen.
// Level 10 dazu: König 50, Restzeit höchstens 58, ein Punkt je Ei.
const MAX = [193, 219, 248, 283, 324, 353, 382, 411, 700, 750];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

/* Zeitpunkt des letzten Spiels, ohne zu speichern, wer es war */
const LETZTES = 'SELECT MAX(z) AS z FROM (SELECT zeit AS z FROM letztes UNION ALL SELECT MAX(stand) FROM spieler)';
async function ranking(db, id) {
  const { results } = await db.prepare('SELECT id, name, level, punkte FROM spieler ORDER BY level DESC, punkte DESC, stand ASC LIMIT 20').all();
  const list = results.map(({ id: own, ...row }) => ({ ...row, ich: own === id }));
  let platz = null;
  if (id) {
    const me = await db.prepare('SELECT level, punkte, stand FROM spieler WHERE id = ?').bind(id).first();
    if (me) platz = 1 + (await db.prepare('SELECT COUNT(*) AS n FROM spieler WHERE (level, punkte, -stand) > (?, ?, ?)').bind(me.level, me.punkte, -me.stand).first()).n;
  }
  return { liste: list, platz, letztes: (await db.prepare(LETZTES).first()).z };
}

async function api(request, env) {
  if (request.method === 'GET') return json(await ranking(env.DB));
  if (request.method !== 'POST') return json({ fehler: 'Nicht erlaubt' }, 405);
  const { success } = await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'x' });
  if (!success) return json({ fehler: 'Zu viele Anfragen' }, 429);
  const text = await request.text();
  if (text.length > 1000) return json({ fehler: 'Zu groß' }, 413);
  let d; try { d = JSON.parse(text); } catch { return json({ fehler: 'Ungültig' }, 400); }
  if (typeof d?.id !== 'string' || !/^[0-9a-f-]{36}$/.test(d.id)) return json({ fehler: 'Ungültig' }, 400);
  if (d.name === undefined) return json(await ranking(env.DB, d.id));     // nur nachsehen
  const name = String(d.name).normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._!-]{0,15}$/u.test(name)) return json({ fehler: 'Bitte 1 bis 16 Buchstaben oder Zahlen.' }, 400);
  const best = Array.isArray(d.best) ? d.best.slice(0, MAX.length).map(n => n ?? 0) : [];
  if (!best.every((n, i) => Number.isInteger(n) && n >= 0 && n <= MAX[i])) return json({ fehler: 'Ungültig' }, 400);
  const punkte = best.reduce((a, b) => a + b, 0), level = best.findLastIndex(n => n > 0) + 1;
  if (punkte > 0) await env.DB.prepare(`INSERT INTO spieler (id, name, level, punkte, stand) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (id) DO UPDATE SET              -- der Name eines Eintrags bleibt für immer, wie er ist
      level = CASE WHEN (?3, ?4) > (level, punkte) THEN ?3 ELSE level END,
      punkte = CASE WHEN (?3, ?4) > (level, punkte) THEN ?4 ELSE punkte END,
      stand = CASE WHEN (?3, ?4) > (level, punkte) THEN ?5 ELSE stand END`).bind(d.id, name, level, punkte, Date.now()).run();
  await env.DB.prepare('INSERT INTO letztes (id, zeit) VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET zeit = ?1').bind(Date.now()).run();     // gemeldet wird am Ende jeder Runde
  return json(await ranking(env.DB, d.id));
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/chickenshoot/rangliste') {
      try { return await api(request, env); } catch (e) { console.error(e); return json({ fehler: 'Rangliste gerade nicht erreichbar' }, 500); }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    if (pathname !== '/' && pathname !== '/index.html') return new Response('Nicht gefunden', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    let zeit = ''; if (request.method === 'GET') try { zeit = Number((await env.DB.prepare(LETZTES).first()).z) || ''; } catch (e) { console.error(e); }      // Spiel läuft auch ohne Datenbank
    return new Response(request.method === 'HEAD' ? null : html.replace('data-zeit=""', `data-zeit="${zeit}"`), { headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' } });
  }
};
