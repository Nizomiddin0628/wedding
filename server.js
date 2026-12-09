'use strict';

/**
 * Taklifnoma serveri: saytni ko‘rsatadi va mehmonlarning javoblari hamda tilaklarini saqlaydi.
 * Ma'lumotlar data/db.json faylida turadi (Docker'da alohida volume'da).
 */

const express = require('express');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const SITE_URL = (process.env.SITE_URL || '').replace(/\/+$/, '');

const LIMITS = { name: 60, text: 500, rsvp: 5000, wishes: 2000, viewers: 50000 };
const MUSIC_FILE = path.join(DATA_DIR, 'musiqa.mp3');
const MUSIC_MAX = 30 * 1024 * 1024; // 30 MB
const GUEST_RE = /^[A-Za-z0-9-]{8,64}$/;

// ---------- Saqlash ----------
let db = { rsvp: {}, tilaklar: [], viewers: {} };

function loadDb() {
  let raw;
  try {
    raw = fs.readFileSync(DB_FILE, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return; // hali fayl yo‘q — bo‘sh boshlaymiz
  }
  try {
    const d = JSON.parse(raw);
    db = {
      rsvp: d && typeof d.rsvp === 'object' && !Array.isArray(d.rsvp) ? d.rsvp : {},
      tilaklar: d && Array.isArray(d.tilaklar) ? d.tilaklar : [],
      viewers: d && typeof d.viewers === 'object' && !Array.isArray(d.viewers) ? d.viewers : {}
    };
  } catch (e) {
    // Buzilgan faylni ustidan yozib yubormaslik uchun nusxasini saqlab qo‘yamiz
    const bad = DB_FILE + '.buzilgan-' + Date.now();
    fs.renameSync(DB_FILE, bad);
    console.error('db.json o‘qilmadi, nusxasi saqlandi:', bad);
  }
}

let saving = Promise.resolve();
function saveDb() {
  const snapshot = JSON.stringify(db);
  saving = saving
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      const tmp = DB_FILE + '.tmp';
      await fsp.writeFile(tmp, snapshot);
      await fsp.rename(tmp, DB_FILE);
    })
    .catch(e => console.error('Saqlashda xato:', e.message));
  return saving;
}

// ---------- Yordamchilar ----------
const clean = (v, max) => (typeof v === 'string'
  ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max)
  : '');

function publicState(guest) {
  const tilaklar = db.tilaklar
    .slice()
    .sort((a, b) => b.at - a.at)
    .map(w => ({ id: w.id, name: w.name, text: w.text, at: w.at }));
  const mine = guest ? db.tilaklar.find(w => w.guest === guest) : null;
  return {
    rsvpCount: Object.keys(db.rsvp).length,
    views: Object.keys(db.viewers).length,
    going: Boolean(guest && db.rsvp[guest]),
    myWish: mine ? { name: mine.name, text: mine.text } : null,
    tilaklar
  };
}

function sameKey(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function requireAdmin(req, res, next) {
  if (!ADMIN_KEY) return res.status(404).json({ error: 'Topilmadi' });
  if (!sameKey(req.get('x-admin-key') || '', ADMIN_KEY)) return res.status(401).json({ error: 'Kalit noto‘g‘ri' });
  next();
}

// Oddiy cheklov: bitta IP'dan 10 daqiqada 30 tagacha yozish
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || 'nomalum';
  const h = hits.get(key);
  if (!h || now > h.reset) { hits.set(key, { n: 1, reset: now + 10 * 60 * 1000 }); return next(); }
  if (++h.n > 30) return res.status(429).json({ error: 'Juda ko‘p so‘rov, birozdan so‘ng urinib ko‘ring' });
  next();
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now > h.reset) hits.delete(k); }, 60 * 1000).unref();

// ---------- Ilova ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self'",
    "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

app.use(express.json({ limit: '4kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/state', (req, res) => {
  const guest = GUEST_RE.test(String(req.query.guest || '')) ? String(req.query.guest) : null;
  res.set('Cache-Control', 'no-store').json(publicState(guest));
});

app.post('/api/view', async (req, res) => {
  const guest = String((req.body && req.body.guest) || '');
  if (!GUEST_RE.test(guest)) return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
  if (!db.viewers[guest] && Object.keys(db.viewers).length < LIMITS.viewers) {
    db.viewers[guest] = Date.now();
    await saveDb();
  }
  res.set('Cache-Control', 'no-store').json(publicState(guest));
});

app.post('/api/rsvp', rateLimit, async (req, res) => {
  const guest = String((req.body && req.body.guest) || '');
  if (!GUEST_RE.test(guest)) return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
  if (!db.rsvp[guest]) {
    if (Object.keys(db.rsvp).length >= LIMITS.rsvp) return res.status(507).json({ error: 'Joy qolmadi' });
    db.rsvp[guest] = { at: Date.now() };
    await saveDb();
  }
  res.json(publicState(guest));
});

app.post('/api/tilaklar', rateLimit, async (req, res) => {
  const body = req.body || {};
  const guest = String(body.guest || '');
  const name = clean(body.name, LIMITS.name);
  const text = clean(body.text, LIMITS.text);
  if (!GUEST_RE.test(guest)) return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
  if (!name || !text) return res.status(400).json({ error: 'Ism va tilakni yozing' });

  const existing = db.tilaklar.find(w => w.guest === guest);
  if (existing) {
    existing.name = name; existing.text = text; existing.at = Date.now();
  } else {
    if (db.tilaklar.length >= LIMITS.wishes) return res.status(507).json({ error: 'Joy qolmadi' });
    db.tilaklar.push({ id: crypto.randomUUID(), guest, name, text, at: Date.now() });
  }
  await saveDb();
  res.json(publicState(guest));
});

// ---------- Admin (ADMIN_KEY o‘rnatilgan bo‘lsa) ----------
app.get('/api/admin', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store').json({
    rsvpCount: Object.keys(db.rsvp).length,
    views: Object.keys(db.viewers).length,
    music: musicInfo(),
    tilaklar: publicState(null).tilaklar
  });
});

// Musiqa (MP3) — faqat serverda saqlanadi, GitHub'ga chiqmaydi
function musicInfo() {
  try { const st = fs.statSync(MUSIC_FILE); return { size: st.size, at: st.mtimeMs }; } catch (e) { return null; }
}
function looksLikeMp3(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true; // ID3
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0; // MPEG kadr
}
app.put('/api/admin/musiqa', requireAdmin,
  express.raw({ type: () => true, limit: MUSIC_MAX }),
  async (req, res) => {
    if (!looksLikeMp3(req.body)) return res.status(400).json({ error: 'Bu MP3 fayl emas' });
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = MUSIC_FILE + '.tmp';
    await fsp.writeFile(tmp, req.body);
    await fsp.rename(tmp, MUSIC_FILE);
    res.json({ ok: true, music: musicInfo() });
  });
app.delete('/api/admin/musiqa', requireAdmin, async (req, res) => {
  await fsp.rm(MUSIC_FILE, { force: true });
  res.json({ ok: true, music: null });
});
app.get('/musiqa.mp3', (req, res) => {
  if (!musicInfo()) return res.status(404).type('text').send('Musiqa yuklanmagan');
  res.set('Cache-Control', 'no-cache');
  res.sendFile(MUSIC_FILE, { headers: { 'Content-Type': 'audio/mpeg' } });
});

app.delete('/api/tilaklar/:id', requireAdmin, async (req, res) => {
  const before = db.tilaklar.length;
  db.tilaklar = db.tilaklar.filter(w => w.id !== req.params.id);
  if (db.tilaklar.length === before) return res.status(404).json({ error: 'Tilak topilmadi' });
  await saveDb();
  res.json({ ok: true });
});

// ---------- Sahifa ----------
const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
function origin(req) {
  if (SITE_URL) return SITE_URL;
  const host = String(req.get('host') || '');
  return /^[a-z0-9.:-]+$/i.test(host) ? `${req.protocol}://${host}` : '';
}
function sendIndex(req, res) {
  res.set('Cache-Control', 'no-cache').type('html').send(indexHtml.split('{{ORIGIN}}').join(origin(req)));
}
app.get(['/', '/index.html'], sendIndex);
app.get(['/admin', '/admin/'], (req, res) => {
  res.set('Cache-Control', 'no-cache').set('X-Robots-Tag', 'noindex').sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.use(express.static(PUBLIC_DIR, { index: false, maxAge: '1h' }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Topilmadi' }));
app.use((req, res) => res.status(404).type('text').send('Sahifa topilmadi'));

// Noto‘g‘ri JSON va boshqa xatolar
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Fayl juda katta (30 MB gacha)' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
  }
  console.error(err);
  res.status(500).json({ error: 'Server xatosi' });
});

// ---------- Ishga tushirish ----------
loadDb();
const server = app.listen(PORT, () => console.log(`Taklifnoma ishga tushdi: http://localhost:${PORT}`));

function shutdown() {
  server.close(() => saving.finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
