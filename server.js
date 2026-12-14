'use strict';

/**
 * Taklifnoma serveri — ikki tomon: kuyov tomoni (/kuyov) va kelin tomoni (/kelin).
 * Har bir tomonning o‘z sozlamalari (to‘yxona, sana, vaqt…), rasmlari, musiqasi,
 * mehmonlari (“Albatta boraman”), tilaklari va ko‘rishlar soni bor.
 * Ma'lumotlar data/ papkasida (Docker'da alohida volume'da): db.json va media/<tomon>/.
 */

const express = require('express');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const PUBLIC_DIR = path.join(__dirname, 'public');
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const SITE_URL = (process.env.SITE_URL || '').replace(/\/+$/, '');

const SIDES = ['kuyov', 'kelin'];
const SIDE_NAME = { kuyov: 'Kuyov tomoni', kelin: 'Kelin tomoni' };
const LIMITS = { name: 60, text: 500, rsvp: 5000, wishes: 2000, viewers: 50000, album: 12 };
const IMG_MAX = 6 * 1024 * 1024;   // 6 MB
const MUSIC_MAX = 30 * 1024 * 1024; // 30 MB
const GUEST_RE = /^[A-Za-z0-9-]{8,64}$/;
const FILE_RE = /^[a-z0-9-]+\.(jpg|png|webp)$/;
const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

const DEFAULT_SETTINGS = {
  kuyov: 'Ulug‘bek',
  kelin: 'Zarnigor',
  tadbir: 'Nikoh to‘yi',
  sana: '2026-12-30',
  soat: '10:00',
  toyxona: 'Yakkasaroy to‘yxonasi',
  manzil: 'Andijon viloyati, Marhamat tumani',
  xarita: '',
  taklif: '',
  egalar: ''
};
const DEFAULT_MEDIA = {
  hero: '/images/juftlik.jpg',
  kuyov: '/images/kuyov.jpg',
  kelin: '/images/kelin.jpg',
  album: ['/images/album-1.jpg', '/images/album-2.jpg', '/images/album-3.jpg']
};

// ---------- Saqlash ----------
const emptySide = () => ({
  settings: { ...DEFAULT_SETTINGS },
  media: { hero: null, kuyov: null, kelin: null, album: [] },
  rsvp: {}, tilaklar: [], viewers: {}
});
let db = { sides: { kuyov: emptySide(), kelin: emptySide() }, keys: {}, done: [] };

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

function normalizeSide(s) {
  const out = emptySide();
  if (!isObj(s)) return out;
  if (isObj(s.settings)) for (const k of Object.keys(DEFAULT_SETTINGS)) if (typeof s.settings[k] === 'string') out.settings[k] = s.settings[k];
  if (isObj(s.media)) {
    for (const k of ['hero', 'kuyov', 'kelin']) if (typeof s.media[k] === 'string' && FILE_RE.test(s.media[k])) out.media[k] = s.media[k];
    if (Array.isArray(s.media.album)) out.media.album = s.media.album.filter(f => typeof f === 'string' && FILE_RE.test(f)).slice(0, LIMITS.album);
  }
  if (isObj(s.rsvp)) out.rsvp = s.rsvp;
  if (Array.isArray(s.tilaklar)) out.tilaklar = s.tilaklar;
  if (isObj(s.viewers)) out.viewers = s.viewers;
  return out;
}

function loadDb() {
  let raw = null, changed = false;
  try { raw = fs.readFileSync(DB_FILE, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (raw) {
    try {
      const d = JSON.parse(raw);
      if (isObj(d.sides)) {
        db.sides = { kuyov: normalizeSide(d.sides.kuyov), kelin: normalizeSide(d.sides.kelin) };
        db.keys = isObj(d.keys) ? d.keys : {};
        db.done = Array.isArray(d.done) ? d.done.filter(x => typeof x === 'string') : [];
      } else {
        // Eski (bitta tomonli) ma'lumot — kuyov tomoniga ko‘chiramiz
        db.sides.kuyov = normalizeSide({ rsvp: d.rsvp, tilaklar: d.tilaklar, viewers: d.viewers });
        changed = true;
      }
    } catch (e) {
      const bad = DB_FILE + '.buzilgan-' + Date.now();
      fs.renameSync(DB_FILE, bad);
      console.error('db.json o‘qilmadi, nusxasi saqlandi:', bad);
    }
  }
  // Bir martalik o‘zgarish: kelin tomoni to‘yxonasi — Fayz to‘yxonasi
  // (faqat boshqaruvda hali o‘zgartirilmagan bo‘lsa)
  if (!db.done.includes('kelin-fayz')) {
    const k = db.sides.kelin.settings;
    if (k.toyxona === DEFAULT_SETTINGS.toyxona && !k.xarita) k.toyxona = 'Fayz to‘yxonasi';
    db.done.push('kelin-fayz'); changed = true;
  }
  for (const side of SIDES) {
    fs.mkdirSync(path.join(MEDIA_DIR, side), { recursive: true });
    if (typeof db.keys[side] !== 'string' || db.keys[side].length < 4) { db.keys[side] = newKey(); changed = true; }
  }
  // Eski musiqa fayli bo‘lsa — ikkala tomonga ham nusxa (keyin har biri o‘zinikini qo‘yadi)
  const oldMusic = path.join(DATA_DIR, 'musiqa.mp3');
  if (fs.existsSync(oldMusic)) {
    for (const side of SIDES) if (!musicInfo(side)) fs.copyFileSync(oldMusic, musicPath(side, 'mp3'));
    fs.rmSync(oldMusic, { force: true });
  }
  if (changed) saveDb();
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
const newKey = () => crypto.randomBytes(8).toString('hex');
const clean = (v, max) => (typeof v === 'string'
  ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max)
  : '');
// Musiqa: musiqa.<kengaytma> (mp3, m4a, aac, ogg, wav, webm, flac) — har tomonda bittadan
const AUDIO_TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm', flac: 'audio/flac' };
const musicPath = (side, ext = 'mp3') => path.join(MEDIA_DIR, side, 'musiqa.' + ext);
function musicInfo(side) {
  for (const ext of Object.keys(AUDIO_TYPES)) {
    try { const st = fs.statSync(musicPath(side, ext)); return { size: st.size, at: st.mtimeMs, ext, type: AUDIO_TYPES[ext] }; } catch (e) {}
  }
  return null;
}
const mediaUrl = (side, f) => `/media/${side}/${f}`;

function resolvedMedia(side) {
  const m = db.sides[side].media;
  return {
    hero: m.hero ? mediaUrl(side, m.hero) : DEFAULT_MEDIA.hero,
    kuyov: m.kuyov ? mediaUrl(side, m.kuyov) : DEFAULT_MEDIA.kuyov,
    kelin: m.kelin ? mediaUrl(side, m.kelin) : DEFAULT_MEDIA.kelin,
    album: m.album.length ? m.album.map(f => mediaUrl(side, f)) : DEFAULT_MEDIA.album.slice()
  };
}

function publicState(side, guest) {
  const s = db.sides[side];
  const tilaklar = s.tilaklar.slice().sort((a, b) => b.at - a.at)
    .map(w => ({ id: w.id, name: w.name, text: w.text, at: w.at }));
  const mine = guest ? s.tilaklar.find(w => w.guest === guest) : null;
  return {
    rsvpCount: Object.keys(s.rsvp).length,
    views: Object.keys(s.viewers).length,
    going: Boolean(guest && s.rsvp[guest]),
    myWish: mine ? { name: mine.name, text: mine.text } : null,
    tilaklar
  };
}

function validDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function cleanSettings(input) {
  const i = isObj(input) ? input : {};
  const out = {
    kuyov: clean(i.kuyov, 40), kelin: clean(i.kelin, 40), tadbir: clean(i.tadbir, 40),
    sana: clean(i.sana, 10), soat: clean(i.soat, 5),
    toyxona: clean(i.toyxona, 80), manzil: clean(i.manzil, 160),
    xarita: clean(i.xarita, 500), taklif: clean(i.taklif, 600), egalar: clean(i.egalar, 160)
  };
  const errors = [];
  if (!out.kuyov) errors.push('Kuyov ismini yozing');
  if (!out.kelin) errors.push('Kelin ismini yozing');
  if (!out.tadbir) out.tadbir = DEFAULT_SETTINGS.tadbir;
  if (out.sana && !validDate(out.sana)) errors.push('Sana noto‘g‘ri');
  if (out.soat && !/^([01]\d|2[0-3]):[0-5]\d$/.test(out.soat)) errors.push('Vaqt noto‘g‘ri');
  if (out.xarita && !/^https?:\/\/[^\s<>"']+$/i.test(out.xarita)) errors.push('Xarita havolasi https:// bilan boshlanishi kerak');
  return { out, errors };
}

function sameKey(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function roleOf(req) {
  const k = req.get('x-admin-key') || '';
  if (!k) return null;
  if (ADMIN_KEY && sameKey(k, ADMIN_KEY)) return 'super';
  // Tomon kalitlari katta-kichik harfga qaramaydi (telefon birinchi harfni katta qilib yuborsa ham ishlaydi)
  for (const side of SIDES) if (db.keys[side] && sameKey(k.trim().toLowerCase(), db.keys[side].toLowerCase())) return side;
  return null;
}
function requireSide(req, res, next) {
  const role = roleOf(req);
  if (!role) return res.status(401).json({ error: 'Kalit noto‘g‘ri' });
  if (role !== 'super' && role !== req.params.side) return res.status(403).json({ error: 'Bu kalit boshqa tomon uchun' });
  req.role = role;
  next();
}
function requireSuper(req, res, next) {
  if (roleOf(req) !== 'super') return res.status(403).json({ error: 'Faqat asosiy kalit bilan' });
  next();
}

function imageExt(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
// Faylning nomiga emas, ichidagi haqiqiy formatiga qaraymiz
// (YouTube'dan olingan ko‘p fayllar .mp3 deb nomlangan, lekin aslida M4A bo‘ladi)
function audioKind(buf) {
  if (!buf || buf.length < 12) return null;
  const a = (from, to) => buf.toString('ascii', from, to);
  if (a(0, 3) === 'ID3') return 'mp3';
  if (buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0) return 'aac';   // ADTS AAC
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'mp3';   // MPEG kadr
  if (a(4, 8) === 'ftyp') return 'm4a';                            // MP4 / M4A
  if (a(0, 4) === 'OggS') return 'ogg';
  if (a(0, 4) === 'RIFF' && a(8, 12) === 'WAVE') return 'wav';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  if (a(0, 4) === 'fLaC') return 'flac';
  return null;
}
async function writeAtomic(file, data) {
  const tmp = file + '.tmp';
  await fsp.writeFile(tmp, data);
  await fsp.rename(tmp, file);
}
const removeMedia = (side, f) => (f && FILE_RE.test(f) ? fsp.rm(path.join(MEDIA_DIR, side, f), { force: true }) : Promise.resolve());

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

// ---------- Sahifa shabloni ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initial = s => (Array.from(String(s).trim())[0] || '').toLocaleUpperCase('uz');
const TPL_INDEX = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
const TPL_CHOOSE = fs.readFileSync(path.join(PUBLIC_DIR, 'tanlash.html'), 'utf8');
const TPL_ADMIN = fs.readFileSync(path.join(PUBLIC_DIR, 'admin.html'), 'utf8');
function fill(tpl, vals) {
  return tpl.replace(/\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g, (m, raw, txt) => (raw ? String(vals[raw] ?? '') : esc(vals[txt])));
}
function origin(req) {
  // Domen orqali ochilgan bo‘lsa — o‘sha domen (Telegram ko‘rinishi ham shu manzilni ko‘rsatadi).
  // IP orqali ochilgan bo‘lsa — SITE_URL (domen ulangan bo‘lsa, o‘sha).
  const host = String(req.get('host') || '').toLowerCase();
  const valid = /^[a-z0-9.:-]+$/.test(host);
  const isIp = /^[\d.]+(:\d+)?$/.test(host) || host.startsWith('localhost');
  if (valid && !isIp) return `${req.protocol}://${host}`;
  if (SITE_URL) return SITE_URL;
  return valid ? `${req.protocol}://${host}` : '';
}
function dateText(sana) {
  if (!validDate(sana)) return '';
  const [, m, d] = sana.split('-').map(Number);
  return `${d}-${MON[m - 1]}`;
}

// ---------- Havolalar: domen.uz/kuyov, domen.uz/kelin (eski ism havolalari shu yerga yo‘naltiriladi) ----------
const RESERVED = new Set(['admin', 'api', 'media', 'musiqa', 'images', 'css', 'js', 'kuyov', 'kelin', 'index', 'tanlash', 'favicon']);
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' };
function slugify(name) {
  return String(name || '').toLocaleLowerCase('uz')
    .replace(/[а-яёўқғҳ]/g, c => CYR[c] ?? '')
    .replace(/[‘’'ʻʼ`]/g, '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
}
function slugs() {
  const out = {};
  const a = slugify(db.sides.kuyov.settings.kuyov);
  if (a && !RESERVED.has(a)) out.kuyov = a;
  let b = slugify(db.sides.kelin.settings.kelin);
  if (b && b === out.kuyov) b += '-kelin';
  if (b && !RESERVED.has(b)) out.kelin = b;
  return out;
}
const sideBySlug = x => { const s = slugs(); return SIDES.find(side => s[side] === x) || null; };
const guestPath = side => `/${side}`;

// Marhamat tumanidagi to‘yxonalar: nomi bo‘yicha qidirilsa Google boshqa shahardagi
// bir xil nomli joyni ochib yuboradi (masalan, Toshkentdagi "Yakka Saroy"), shuning uchun aniq joyini beramiz.
const MARHAMAT_VENUES = {
  yakkasaroy: { ll: '40.5033325,72.3420054', id: 'ChIJYfygZwBfvDgR6z9dvaUCbFI' },
  zomin: { ll: '40.5239401,72.3074326', id: 'ChIJrUFcGwBhvDgR_azOO349sEo' },
  navroz: { ll: '40.5274142,72.3447997', id: 'ChIJdRtHyc1fvDgRCSVQfcAJ-Uc' },
  arana: { ll: '40.5201347,72.340572', id: 'ChIJS75NqWxfvDgR4rPdRxFZfK4' },
  tantana: { ll: '40.513958,72.3364037', id: 'ChIJZ1zAPgBfvDgRvJwYFaArtcg' },
  // Fayz to‘yxonasi Google'da yo‘q: joyi egasi yuborgan xaritadan olindi
  // (Mustaqillik ko‘chasidagi UP Education Centre'dan shimoli-g‘arbda, yo‘lning narigi tomonida)
  fayz: { ll: '40.5007,72.3315' }
};
function mapUrl(st) {
  if (st.xarita) return st.xarita;
  const key = slugify(st.toyxona).replace(/-?(toyxonasi|toyxona|tuyxonasi|restorani?|banket.*)$/, '').replace(/-/g, '');
  const v = /marhamat|marxamat/i.test(st.manzil + ' ' + st.toyxona) ? MARHAMAT_VENUES[key] : null;
  if (v) return `https://www.google.com/maps/search/?api=1&query=${v.ll}` + (v.id ? `&query_place_id=${v.id}` : '');
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([st.toyxona, st.manzil, 'O‘zbekiston'].filter(Boolean).join(', '));
}

function sideInfo(side) {
  const st = db.sides[side].settings;
  const pair = side === 'kelin' ? [st.kelin, st.kuyov] : [st.kuyov, st.kelin];
  const tadbir = st.tadbir || DEFAULT_SETTINGS.tadbir;
  const tLow = tadbir.toLocaleLowerCase('uz');
  const dt = dateText(st.sana);
  const when = [dt, st.soat ? `soat ${st.soat}` : ''].filter(Boolean).join(', ');
  return { st, pair, tadbir, tLow, dt, when };
}

function renderSide(req, side) {
  const { st, pair, tadbir, tLow, when } = sideInfo(side);
  const media = resolvedMedia(side);
  const portraits = side === 'kelin' ? [media.kelin, media.kuyov] : [media.kuyov, media.kelin];
  const o = origin(req);
  const lead = st.taklif || `Sizni ${pair[0]} va ${pair[1]}ning ${tLow}ga faxriy mehmon sifatida taklif etamiz. Ushbu qutlug‘ kunda quvonchimizni siz bilan baham ko‘rishni istaymiz!`;
  const xarita = mapUrl(st);
  const music = Boolean(musicInfo(side));
  const cfg = {
    side, path: guestPath(side), sana: validDate(st.sana) ? st.sana : '', soat: st.soat, music,
    nomi: `${pair[0]} va ${pair[1]}ning ${tLow}`, joy: [st.toyxona, st.manzil].filter(Boolean).join(', '),
    title: `${pair[0]} & ${pair[1]} — ${tadbir}`
  };
  const album = media.album.map((u, i) => `<figure><img src="${esc(u)}" alt="Rasm ${i + 1}" loading="lazy"></figure>`).join('\n        ');
  return fill(TPL_INDEX, {
    TITLE: `${pair[0]} & ${pair[1]} — ${tadbir} taklifnomasi`,
    OG_TITLE: `${pair[0]} & ${pair[1]} — ${tadbir}`,
    DESC: `Hurmatli mehmon, sizni ${pair[0]} va ${pair[1]}ning ${tLow}ga taklif qilamiz. ${st.toyxona}${when ? ', ' + when : ''}.`,
    OG_IMAGE: o + media.hero, URL: o + guestPath(side),
    N1: pair[0], N2: pair[1], I1: initial(pair[0]), I2: initial(pair[1]),
    TADBIR: tadbir, HERO: media.hero, P1: portraits[0], P2: portraits[1],
    TOYXONA: st.toyxona, MANZIL: st.manzil, XARITA: xarita, LEAD: lead,
    VAQT: when ? when.charAt(0).toLocaleUpperCase('uz') + when.slice(1) : '',
    EGALAR: st.egalar ? `<p class="egalar">${esc(st.egalar)}</p>` : '',
    ALBUM: album,
    AUDIO: music ? `<audio id="audio" src="/musiqa/${side}?v=${Math.round(musicInfo(side).at)}" preload="auto" loop></audio>` : '<audio id="audio" preload="none"></audio>',
    CFG: JSON.stringify(cfg).replace(/</g, '\\u003c')
  });
}

function renderChooser(req) {
  const cards = SIDES.map(side => {
    const { st, pair, tadbir, when } = sideInfo(side);
    return `<a class="card" href="${esc(guestPath(side))}">
      <span class="who">${esc(SIDE_NAME[side])}</span>
      <span class="nm">${esc(pair[0])} &amp; ${esc(pair[1])}</span>
      <span class="ev">${esc(tadbir)}</span>
      <span class="pl">${esc(st.toyxona)}${when ? ' · ' + esc(when) : ''}</span>
      <span class="go">Taklifnomani ochish ›</span>
    </a>`;
  }).join('\n    ');
  const k = db.sides.kuyov.settings;
  return fill(TPL_CHOOSE, { CARDS: cards, I1: initial(k.kuyov), I2: initial(k.kelin), TITLE: `${k.kuyov} & ${k.kelin} — taklifnoma`, OG_IMAGE: origin(req) + resolvedMedia('kuyov').hero });
}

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
    "media-src 'self' blob:",
    "frame-src 'none'",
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

app.use(express.json({ limit: '16kb' }));
app.param('side', (req, res, next, side) => (SIDES.includes(side) ? next() : res.status(404).json({ error: 'Topilmadi' })));

app.get('/api/health', (req, res) => res.json({ ok: true }));

// ----- Mehmonlar uchun API (har bir tomon alohida) -----
app.get('/api/:side/state', (req, res) => {
  const guest = GUEST_RE.test(String(req.query.guest || '')) ? String(req.query.guest) : null;
  res.set('Cache-Control', 'no-store').json(publicState(req.params.side, guest));
});

app.post('/api/:side/view', async (req, res) => {
  const s = db.sides[req.params.side];
  const guest = String((req.body && req.body.guest) || '');
  if (!GUEST_RE.test(guest)) return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
  if (!s.viewers[guest] && Object.keys(s.viewers).length < LIMITS.viewers) { s.viewers[guest] = Date.now(); await saveDb(); }
  res.set('Cache-Control', 'no-store').json(publicState(req.params.side, guest));
});

app.post('/api/:side/rsvp', rateLimit, async (req, res) => {
  const s = db.sides[req.params.side];
  const guest = String((req.body && req.body.guest) || '');
  if (!GUEST_RE.test(guest)) return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
  if (!s.rsvp[guest]) {
    if (Object.keys(s.rsvp).length >= LIMITS.rsvp) return res.status(507).json({ error: 'Joy qolmadi' });
    s.rsvp[guest] = { at: Date.now() };
    await saveDb();
  }
  res.json(publicState(req.params.side, guest));
});

app.post('/api/:side/tilaklar', rateLimit, async (req, res) => {
  const s = db.sides[req.params.side];
  const body = req.body || {};
  const guest = String(body.guest || '');
  const name = clean(body.name, LIMITS.name);
  const text = clean(body.text, LIMITS.text);
  if (!GUEST_RE.test(guest)) return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
  if (!name || !text) return res.status(400).json({ error: 'Ism va tilakni yozing' });
  const existing = s.tilaklar.find(w => w.guest === guest);
  if (existing) { existing.name = name; existing.text = text; existing.at = Date.now(); }
  else {
    if (s.tilaklar.length >= LIMITS.wishes) return res.status(507).json({ error: 'Joy qolmadi' });
    s.tilaklar.push({ id: crypto.randomUUID(), guest, name, text, at: Date.now() });
  }
  await saveDb();
  res.json(publicState(req.params.side, guest));
});

// ----- Boshqaruv (admin) -----
app.get('/api/admin/whoami', (req, res) => {
  const role = roleOf(req);
  if (!role) return res.status(401).json({ error: 'Kalit noto‘g‘ri' });
  res.set('Cache-Control', 'no-store').json({ role, sides: role === 'super' ? SIDES : [role] });
});

app.get('/api/admin/kalitlar', requireSuper, (req, res) => {
  res.set('Cache-Control', 'no-store').json({ ...db.keys });
});
app.post('/api/admin/kalitlar/:side', requireSuper, async (req, res) => {
  const side = req.params.side;
  const wanted = req.body && typeof req.body.key === 'string' ? req.body.key.trim() : '';
  if (wanted) {
    if (!/^[\S]{4,64}$/.test(wanted)) return res.status(400).json({ error: 'Kalit 4–64 belgidan iborat, bo‘sh joysiz bo‘lsin' });
    const other = SIDES.find(s => s !== side);
    if (wanted.toLowerCase() === String(db.keys[other] || '').toLowerCase() || (ADMIN_KEY && wanted.toLowerCase() === ADMIN_KEY.toLowerCase())) return res.status(400).json({ error: 'Bu kalit band, boshqasini tanlang' });
    db.keys[side] = wanted;
  } else db.keys[side] = newKey();
  await saveDb();
  res.json({ ...db.keys });
});
app.get('/api/admin/havolalar', requireSuper, (req, res) => {
  res.json(Object.fromEntries(SIDES.map(side => [side, '/admin/' + side])));
});

function adminView(side) {
  const s = db.sides[side];
  const m = s.media;
  return {
    side, name: SIDE_NAME[side], link: guestPath(side),
    settings: { ...s.settings },
    media: resolvedMedia(side),
    custom: { hero: Boolean(m.hero), kuyov: Boolean(m.kuyov), kelin: Boolean(m.kelin), album: m.album.slice() },
    music: musicInfo(side),
    rsvpCount: Object.keys(s.rsvp).length,
    views: Object.keys(s.viewers).length,
    tilaklar: publicState(side, null).tilaklar
  };
}

app.get('/api/admin/:side', requireSide, (req, res) => {
  res.set('Cache-Control', 'no-store').json(adminView(req.params.side));
});

app.put('/api/admin/:side/settings', requireSide, async (req, res) => {
  const { out, errors } = cleanSettings(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join('. ') });
  db.sides[req.params.side].settings = out;
  await saveDb();
  res.json(adminView(req.params.side));
});

const rawBody = limit => express.raw({ type: () => true, limit });

app.put('/api/admin/:side/rasm/:slot', requireSide, rawBody(IMG_MAX), async (req, res) => {
  const { side, slot } = req.params;
  if (!['hero', 'kuyov', 'kelin', 'album'].includes(slot)) return res.status(404).json({ error: 'Topilmadi' });
  const ext = imageExt(req.body);
  if (!ext) return res.status(400).json({ error: 'Bu rasm emas (JPG, PNG yoki WebP bo‘lishi kerak)' });
  const m = db.sides[side].media;
  if (slot === 'album' && m.album.length >= LIMITS.album) return res.status(400).json({ error: `Albomda ${LIMITS.album} tagacha rasm bo‘ladi` });
  const name = `${slot}-${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}.${ext}`;
  await writeAtomic(path.join(MEDIA_DIR, side, name), req.body);
  if (slot === 'album') m.album.push(name);
  else { const old = m[slot]; m[slot] = name; await removeMedia(side, old); }
  await saveDb();
  res.json(adminView(side));
});

app.delete('/api/admin/:side/rasm/:slot', requireSide, async (req, res) => {
  const { side, slot } = req.params;
  if (!['hero', 'kuyov', 'kelin'].includes(slot)) return res.status(404).json({ error: 'Topilmadi' });
  const m = db.sides[side].media;
  const old = m[slot]; m[slot] = null;
  await removeMedia(side, old);
  await saveDb();
  res.json(adminView(side));
});

app.delete('/api/admin/:side/album/:file', requireSide, async (req, res) => {
  const { side, file } = req.params;
  const m = db.sides[side].media;
  if (!m.album.includes(file)) return res.status(404).json({ error: 'Rasm topilmadi' });
  m.album = m.album.filter(f => f !== file);
  await removeMedia(side, file);
  await saveDb();
  res.json(adminView(side));
});

app.put('/api/admin/:side/musiqa', requireSide, rawBody(MUSIC_MAX), async (req, res) => {
  const ext = audioKind(req.body);
  if (!ext) return res.status(400).json({ error: 'Bu audio fayl emas (MP3, M4A, AAC, OGG, WAV yoki FLAC bo‘lishi kerak)' });
  const side = req.params.side;
  await writeAtomic(musicPath(side, ext), req.body);
  for (const other of Object.keys(AUDIO_TYPES)) if (other !== ext) await fsp.rm(musicPath(side, other), { force: true });
  res.json(adminView(req.params.side));
});
app.delete('/api/admin/:side/musiqa', requireSide, async (req, res) => {
  for (const ext of Object.keys(AUDIO_TYPES)) await fsp.rm(musicPath(req.params.side, ext), { force: true });
  res.json(adminView(req.params.side));
});

app.delete('/api/admin/:side/tilaklar/:id', requireSide, async (req, res) => {
  const s = db.sides[req.params.side];
  const before = s.tilaklar.length;
  s.tilaklar = s.tilaklar.filter(w => w.id !== req.params.id);
  if (s.tilaklar.length === before) return res.status(404).json({ error: 'Tilak topilmadi' });
  await saveDb();
  res.json(adminView(req.params.side));
});

// ----- Fayllar -----
app.get('/media/:side/:file', (req, res) => {
  const { side, file } = req.params;
  if (!FILE_RE.test(file)) return res.status(404).end();
  res.sendFile(path.join(MEDIA_DIR, side, file), { maxAge: '30d', immutable: true }, err => { if (err && !res.headersSent) res.status(404).end(); });
});
app.get('/musiqa/:file', (req, res) => {
  const m = /^(kuyov|kelin)(\.mp3)?$/.exec(req.params.file);
  const info = m && musicInfo(m[1]);
  if (!info) return res.status(404).type('text').send('Musiqa yuklanmagan');
  res.set('Cache-Control', 'no-cache');
  res.sendFile(musicPath(m[1], info.ext), { headers: { 'Content-Type': info.type } });
});

// ----- Sahifalar -----
const html = res => res.set('Cache-Control', 'no-cache').type('html');
app.get('/robots.txt', (req, res) => res.type('text').send('User-agent: *\nDisallow: /admin\nDisallow: /api\n'));
// Bitta asosiy manzil: www.domen.uz, ulugbek.domen.uz, zarnigor.domen.uz → domen.uz/...
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const host = String(req.hostname || '').toLowerCase();
  const labels = host.split('.');
  if (labels.length < 3 || /^[\d.]+$/.test(host)) return next();
  const sub = labels[0];
  const side = SIDES.includes(sub) ? sub : sideBySlug(sub);
  if (sub !== 'www' && !side) return next();
  const port = (String(req.get('host') || '').match(/:\d+$/) || [''])[0];
  const to = req.path === '/' && side ? '/' + side : req.originalUrl;
  res.redirect(301, `${req.protocol}://${labels.slice(1).join('.')}${port}${to}`);
});
app.get('/', (req, res) => html(res).send(renderChooser(req)));
app.get('/:side(kuyov|kelin)', (req, res) => html(res).send(renderSide(req, req.params.side)));
// Eski havolalar: /taklifnoma.ulugbek, /ulugbek → /kuyov
app.get('/:slug', (req, res, next) => {
  const m = /^(?:taklifnoma[.-])?([a-z0-9-]+)$/.exec(String(req.params.slug).toLowerCase());
  const side = m && sideBySlug(m[1]);
  if (!side) return next();
  res.redirect(301, '/' + side);
});
app.get(['/index.html', '/tanlash.html'], (req, res) => res.redirect(301, '/'));
// Boshqaruv: /admin (asosiy), /admin/kuyov, /admin/kelin (eski /admin/ulugbek ham ishlaydi)
const sendAdmin = (res, side) => html(res).set('X-Robots-Tag', 'noindex').send(fill(TPL_ADMIN, { SIDE: side || '' }));
app.get(['/admin', '/admin/'], (req, res) => sendAdmin(res, ''));
app.get('/admin/:slug', (req, res, next) => {
  const x = String(req.params.slug).toLowerCase();
  const side = SIDES.includes(x) ? x : sideBySlug(x);
  if (!side) return next();
  sendAdmin(res, side);
});
app.get('/admin.html', (req, res) => res.redirect(301, '/admin'));

app.use(express.static(PUBLIC_DIR, { index: false, maxAge: '1h' }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Topilmadi' }));
app.use((req, res) => res.status(404).type('text').send('Sahifa topilmadi'));

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Fayl juda katta' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Noto‘g‘ri so‘rov' });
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
