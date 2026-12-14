'use strict';

// Tezkor tekshiruv: serverni vaqtinchalik papka bilan ishga tushirib, ikkala tomonni sinaydi.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'taklifnoma-'));
const BASE = `http://127.0.0.1:${PORT}`;
const SUPER = 'test-kalit';

// Eski (bitta tomonli) ma'lumot: yangi versiya uni kuyov tomoniga ko‘chirishi kerak
fs.writeFileSync(path.join(DATA_DIR, 'db.json'), JSON.stringify({
  rsvp: { 'eski-mehmon-01': { at: 1 } },
  tilaklar: [{ id: 'w1', guest: 'eski-mehmon-02', name: 'Eski', text: 'Eski tilak', at: 2 }],
  viewers: { 'eski-mehmon-01': 1 }
}));
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(4096, 7)]);
fs.writeFileSync(path.join(DATA_DIR, 'musiqa.mp3'), MP3);

const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_KEY: SUPER },
  stdio: ['ignore', 'pipe', 'inherit']
});

const wait = ms => new Promise(r => setTimeout(r, ms));
const req = async (method, p, body, headers = {}) => {
  const isBuf = Buffer.isBuffer(body);
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? (isBuf ? body : JSON.stringify(body)) : undefined
  });
  const text = await res.text();
  let data = null; try { data = JSON.parse(text); } catch (e) {}
  return { status: res.status, data, text, headers: res.headers };
};
const admin = (key, method, p, body, extra) => req(method, '/api/admin' + p, body, { 'x-admin-key': key, ...(extra || {}) });

(async () => {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) break; } catch (e) {}
    await wait(100);
  }

  // ----- Sahifalar -----
  let r = await req('GET', '/');
  assert.strictEqual(r.status, 200);
  assert.ok(r.text.includes('href="/kuyov"') && r.text.includes('href="/kelin"'), 'tanlash sahifasida ikkala tomon bor');

  r = await req('GET', '/kuyov');
  assert.strictEqual(r.status, 200);
  assert.ok(!r.text.includes('{{'), 'shablon to‘liq to‘ldirilgan');
  assert.ok(r.text.includes('Ulug‘bek <i>&amp;</i><br>Zarnigor'), 'kuyov tomonida kuyov birinchi');
  assert.ok(r.text.includes('"music":true'), 'eski musiqa kuyov tomoniga ko‘chdi');
  assert.ok(r.headers.get('content-security-policy').includes("frame-src 'none'"));

  assert.ok(r.text.includes('query_place_id=ChIJYfygZwBfvDgR6z9dvaUCbFI'), 'xarita Marhamatdagi Yakkasaroy to‘yxonasini ochadi');
  assert.ok(r.text.includes('بَارَكَ اللهُ لَكَ') && r.text.includes('Termiziy 1091'), 'duo bor');

  r = await req('GET', '/kelin');
  assert.ok(r.text.includes('Zarnigor <i>&amp;</i><br>Ulug‘bek'), 'kelin tomonida kelin birinchi');
  assert.ok(r.text.includes('Fayz to‘yxonasi'), 'kelin tomoni to‘yxonasi — Fayz');
  assert.ok(r.text.includes('href="https://www.google.com/maps/search/?api=1&amp;query=40.5007,72.3315"'), 'Fayz to‘yxonasi xaritasi');
  assert.ok(r.text.includes('"side":"kelin"'));

  // Havolalar: /kuyov, /kelin; eski havolalar shu yerga yo‘naltiriladi
  assert.ok((await req('GET', '/kuyov')).text.includes('"path":"/kuyov"'));
  const get = (p, host) => new Promise((resolve, reject) => {
    require('http').get({ host: '127.0.0.1', port: PORT, path: p, headers: host ? { Host: host } : {} }, res => {
      let b = ''; res.on('data', c => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, loc: res.headers.location, text: b }));
    }).on('error', reject);
  });
  for (const [p, to] of [['/taklifnoma.ulugbek', '/kuyov'], ['/taklifnoma.zarnigor', '/kelin'], ['/ulugbek', '/kuyov'], ['/zarnigor', '/kelin']]) {
    const x = await get(p); assert.strictEqual(x.status, 301, p); assert.strictEqual(x.loc, to, p);
  }
  assert.strictEqual((await req('GET', '/taklifnoma.boshqa')).status, 404);
  for (const [host, p, to] of [
    ['zarnigor.misol.uz', '/', 'http://misol.uz/kelin'], ['ulugbek.misol.uz', '/', 'http://misol.uz/kuyov'],
    ['www.misol.uz', '/', 'http://misol.uz/'], ['ulugbek.misol.uz', '/admin', 'http://misol.uz/admin']]) {
    const x = await get(p, host); assert.strictEqual(x.status, 301, host + p); assert.strictEqual(x.loc, to, host + p);
  }
  assert.strictEqual((await get('/robots.txt', 'ulugbek.misol.uz')).status, 200, 'robots.txt har bir manzilda');
  const viaHost = await get('/kelin', 'misol.uz');
  assert.ok(viaHost.text.includes('"side":"kelin"'));
  assert.ok(viaHost.text.includes('content="http://misol.uz/kelin"'), 'Telegram ko‘rinishi domen manzilini ishlatadi');
  assert.ok((await get('/', 'misol.uz')).text.includes('href="/kelin"'), 'asosiy domenda tanlash sahifasi');

  for (const f of ['/css/style.css', '/js/app.js', '/js/admin.js', '/images/juftlik.jpg', '/images/kapalak.svg', '/favicon.svg', '/admin']) {
    assert.strictEqual((await fetch(BASE + f)).status, 200, f);
  }
  assert.strictEqual((await req('GET', '/boshqa')).status, 404);

  // ----- Eski ma'lumot kuyov tomoniga ko‘chgan -----
  r = await req('GET', '/api/kuyov/state');
  assert.deepStrictEqual([r.data.rsvpCount, r.data.views, r.data.tilaklar.length], [1, 1, 1]);
  r = await req('GET', '/api/kelin/state');
  assert.deepStrictEqual([r.data.rsvpCount, r.data.views, r.data.tilaklar.length], [0, 0, 0], 'kelin tomoni bo‘sh boshlanadi');

  // ----- Mehmonlar, tilaklar, ko‘rishlar tomonlarga alohida -----
  const g = 'mehmon-0001-test';
  r = await req('POST', '/api/kelin/rsvp', { guest: g });
  assert.strictEqual(r.data.rsvpCount, 1); assert.strictEqual(r.data.going, true);
  r = await req('GET', `/api/kuyov/state?guest=${g}`);
  assert.strictEqual(r.data.going, false, 'kelin tomonidagi javob kuyov tomoniga o‘tmaydi');
  r = await req('POST', '/api/kelin/tilaklar', { guest: g, name: 'Aziz', text: 'Baxtli bo‘linglar! <b>' });
  assert.strictEqual(r.data.tilaklar.length, 1);
  r = await req('POST', '/api/kelin/tilaklar', { guest: g, name: 'Aziz', text: 'Yangilangan' });
  assert.strictEqual(r.data.tilaklar.length, 1, 'bitta mehmon — bitta tilak');
  assert.ok(!('guest' in r.data.tilaklar[0]), 'mehmon identifikatori oshkor qilinmaydi');
  assert.strictEqual((await req('GET', '/api/kuyov/state')).data.tilaklar.length, 1, 'kuyov tilaklari o‘zgarmadi');
  r = await req('POST', '/api/kelin/view', { guest: g }); assert.strictEqual(r.data.views, 1);
  r = await req('POST', '/api/kelin/view', { guest: g }); assert.strictEqual(r.data.views, 1);
  assert.strictEqual((await req('POST', '/api/kelin/rsvp', { guest: 'x' })).status, 400);
  assert.strictEqual((await req('GET', '/api/boshqa/state')).status, 404);

  // ----- Kalitlar va huquqlar -----
  assert.strictEqual((await admin('xato', 'GET', '/whoami')).status, 401);
  r = await admin(SUPER, 'GET', '/whoami');
  assert.deepStrictEqual(r.data, { role: 'super', sides: ['kuyov', 'kelin'] });
  const keys = (await admin(SUPER, 'GET', '/kalitlar')).data;
  assert.ok(keys.kuyov && keys.kelin && keys.kuyov !== keys.kelin);
  assert.ok(keys.kuyov.length >= 12 && keys.kelin.length >= 12, 'tomon kalitlari tasodifiy yaratiladi');
  r = await admin(SUPER, 'POST', '/kalitlar/kuyov', { key: 'test-kuyov-1' });
  assert.strictEqual(r.data.kuyov, 'test-kuyov-1');
  keys.kuyov = 'test-kuyov-1';
  assert.deepStrictEqual((await admin('test-kuyov-1', 'GET', '/whoami')).data, { role: 'kuyov', sides: ['kuyov'] });
  assert.deepStrictEqual((await admin('Test-Kuyov-1', 'GET', '/whoami')).data, { role: 'kuyov', sides: ['kuyov'] }, 'katta harf bilan ham ishlaydi');
  assert.strictEqual((await admin(SUPER, 'POST', '/kalitlar/kelin', { key: 'TEST-KUYOV-1' })).status, 400, 'katta-kichik harf farq qilmasa ham band');
  assert.deepStrictEqual((await admin(SUPER, 'GET', '/havolalar')).data, { kuyov: '/admin/kuyov', kelin: '/admin/kelin' });
  r = await req('GET', '/admin/kuyov'); assert.strictEqual(r.status, 200); assert.ok(r.text.includes('data-side="kuyov"'));
  r = await req('GET', '/admin/kelin'); assert.ok(r.text.includes('data-side="kelin"'));
  r = await req('GET', '/admin/ulugbek'); assert.strictEqual(r.status, 200); assert.ok(r.text.includes('data-side="kuyov"'));
  r = await req('GET', '/admin/zarnigor'); assert.ok(r.text.includes('data-side="kelin"'));
  assert.ok((await req('GET', '/admin')).text.includes('data-side=""'));
  assert.strictEqual((await req('GET', '/admin/boshqa')).status, 404);
  assert.strictEqual((await admin(SUPER, 'POST', '/kalitlar/kelin', { key: 'ab' })).status, 400, 'juda qisqa kalit');
  assert.strictEqual((await admin(SUPER, 'POST', '/kalitlar/kelin', { key: 'test-kuyov-1' })).status, 400, 'boshqa tomon kaliti band');
  assert.strictEqual((await admin('test-kuyov-1', 'POST', '/kalitlar/kuyov', { key: 'yangi-kalit' })).status, 403, 'tomon kaliti kalitlarni o‘zgartira olmaydi');
  r = await admin(SUPER, 'POST', '/kalitlar/kelin', { key: 'test-kelin-1' });
  assert.strictEqual(r.data.kelin, 'test-kelin-1');
  keys.kelin = r.data.kelin;
  r = await admin(keys.kelin, 'GET', '/whoami');
  assert.deepStrictEqual(r.data, { role: 'kelin', sides: ['kelin'] });
  assert.strictEqual((await admin(keys.kelin, 'GET', '/kuyov')).status, 403, 'kelin kaliti kuyov tomoniga kira olmaydi');
  assert.strictEqual((await admin(keys.kelin, 'GET', '/kalitlar')).status, 403);
  assert.strictEqual((await admin(keys.kelin, 'GET', '/kelin')).status, 200);
  assert.strictEqual((await admin(keys.kelin, 'GET', '/kelin')).data.link, '/kelin');

  // ----- Sozlamalar -----
  const base = (await admin(keys.kelin, 'GET', '/kelin')).data.settings;
  r = await admin(keys.kelin, 'PUT', '/kelin/settings', { ...base, sana: '2026-02-30' });
  assert.strictEqual(r.status, 400, 'noto‘g‘ri sana rad etiladi');
  r = await admin(keys.kelin, 'PUT', '/kelin/settings', { ...base, xarita: 'javascript:alert(1)' });
  assert.strictEqual(r.status, 400, 'xavfli havola rad etiladi');
  r = await admin(keys.kelin, 'PUT', '/kelin/settings', { ...base, toyxona: 'Guliston <to‘yxonasi>', tadbir: 'Kelin to‘yi', soat: '18:00', egalar: 'Karimovlar oilasi' });
  assert.strictEqual(r.status, 200);
  r = await req('GET', '/kelin');
  assert.ok(r.text.includes('Guliston &lt;to‘yxonasi&gt;'), 'matn xavfsiz chiqariladi');
  assert.ok(r.text.includes('Kelin to‘yi taklifnomasi') && r.text.includes('soat 18:00') && r.text.includes('Karimovlar oilasi'));
  assert.ok((await req('GET', '/kuyov')).text.includes('Yakkasaroy to‘yxonasi'), 'kuyov tomoni o‘zgarmadi');

  // ----- Rasmlar -----
  const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 1)]);
  assert.strictEqual((await admin(keys.kelin, 'PUT', '/kelin/rasm/hero', Buffer.from('<html>salom</html>'), { 'Content-Type': 'image/jpeg' })).status, 400);
  r = await admin(keys.kelin, 'PUT', '/kelin/rasm/hero', JPG, { 'Content-Type': 'image/jpeg' });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.data.custom.hero, true);
  const heroUrl = r.data.media.hero;
  assert.ok(heroUrl.startsWith('/media/kelin/hero-'));
  assert.strictEqual((await fetch(BASE + heroUrl)).status, 200);
  assert.ok((await req('GET', '/kelin')).text.includes(heroUrl), 'kelin sahifasi yangi rasmni ishlatadi');
  assert.ok((await req('GET', '/kuyov')).text.includes('/images/juftlik.jpg'), 'kuyov sahifasida standart rasm');
  r = await admin(keys.kelin, 'PUT', '/kelin/rasm/album', JPG, { 'Content-Type': 'image/jpeg' });
  assert.strictEqual(r.data.custom.album.length, 1); assert.strictEqual(r.data.media.album.length, 1);
  r = await admin(keys.kelin, 'DELETE', '/kelin/album/' + r.data.custom.album[0]);
  assert.strictEqual(r.data.custom.album.length, 0); assert.strictEqual(r.data.media.album.length, 3, 'standart albom qaytdi');
  r = await admin(keys.kelin, 'DELETE', '/kelin/rasm/hero');
  assert.strictEqual(r.data.custom.hero, false);
  assert.strictEqual((await fetch(BASE + heroUrl)).status, 404, 'eski fayl o‘chirildi');
  assert.strictEqual((await fetch(BASE + '/media/kelin/..%2Fdb.json')).status, 404);

  // ----- Musiqa (har tomonda alohida) -----
  r = await admin(keys.kelin, 'DELETE', '/kelin/musiqa');
  assert.strictEqual(r.data.music, null);
  assert.strictEqual((await fetch(BASE + '/musiqa/kelin.mp3')).status, 404);
  assert.strictEqual((await fetch(BASE + '/musiqa/kuyov.mp3')).status, 200, 'kuyov musiqasi joyida');
  assert.ok((await req('GET', '/kelin')).text.includes('"music":false'));
  assert.strictEqual((await admin(keys.kelin, 'PUT', '/kelin/musiqa', Buffer.from('<html>'), { 'Content-Type': 'audio/mpeg' })).status, 400);
  r = await admin(keys.kelin, 'PUT', '/kelin/musiqa', MP3, { 'Content-Type': 'audio/mpeg' });
  assert.strictEqual(r.data.music.size, MP3.length);
  const m = await fetch(BASE + '/musiqa/kelin.mp3', { headers: { Range: 'bytes=0-9' } });
  assert.strictEqual(m.status, 206, 'qisman yuklash ishlaydi (iPhone uchun)');

  // .mp3 deb nomlangan, lekin aslida M4A bo‘lgan fayl ham qabul qilinadi
  const M4A = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4A '), Buffer.alloc(4096, 3)]);
  r = await admin(keys.kelin, 'PUT', '/kelin/musiqa', M4A, { 'Content-Type': 'audio/mpeg' });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.data.music.ext, 'm4a');
  const m2 = await fetch(BASE + '/musiqa/kelin', { headers: { Range: 'bytes=0-9' } });
  assert.strictEqual(m2.status, 206); assert.strictEqual(m2.headers.get('content-type'), 'audio/mp4');
  assert.strictEqual((await fetch(BASE + '/musiqa/kelin.mp3')).headers.get('content-type'), 'audio/mp4', 'eski havola ham ishlaydi');
  assert.ok((await req('GET', '/kelin')).text.includes('src="/musiqa/kelin?v='), 'sahifa yangi musiqani ishlatadi');
  const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(4096, 2)]);
  r = await admin(keys.kelin, 'PUT', '/kelin/musiqa', OGG, { 'Content-Type': 'audio/ogg' });
  assert.strictEqual(r.data.music.ext, 'ogg');
  assert.strictEqual((await fetch(BASE + '/musiqa/kelin')).headers.get('content-type'), 'audio/ogg', 'eski M4A o‘rniga OGG');

  // ----- Tilakni o‘chirish -----
  const wid = (await admin(keys.kelin, 'GET', '/kelin')).data.tilaklar[0].id;
  assert.strictEqual((await admin(keys.kuyov, 'DELETE', `/kelin/tilaklar/${wid}`)).status, 403);
  r = await admin(keys.kelin, 'DELETE', `/kelin/tilaklar/${wid}`);
  assert.strictEqual(r.data.tilaklar.length, 0);

  // ----- Yangi kalit -----
  const fresh = (await admin(SUPER, 'POST', '/kalitlar/kelin')).data;
  assert.notStrictEqual(fresh.kelin, keys.kelin);
  assert.strictEqual((await admin(keys.kelin, 'GET', '/kelin')).status, 401, 'eski kalit endi ishlamaydi');

  await wait(200);
  const saved = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'db.json'), 'utf8'));
  assert.strictEqual(Object.keys(saved.sides.kelin.rsvp).length, 1);
  assert.strictEqual(saved.sides.kelin.settings.tadbir, 'Kelin to‘yi');
  assert.ok(!fs.existsSync(path.join(DATA_DIR, 'musiqa.mp3')), 'eski musiqa fayli ko‘chirildi');

  console.log('✓ Barcha tekshiruvlar o‘tdi');
})()
  .catch(e => { console.error('✗ Xato:', e.message); process.exitCode = 1; })
  .finally(() => { srv.kill('SIGTERM'); fs.rmSync(DATA_DIR, { recursive: true, force: true }); });
