'use strict';

// Tezkor tekshiruv: serverni vaqtinchalik papka bilan ishga tushirib, asosiy API'larni sinaydi.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'taklifnoma-'));
const BASE = `http://127.0.0.1:${PORT}`;

const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_KEY: 'test-kalit' },
  stdio: ['ignore', 'pipe', 'inherit']
});

const wait = ms => new Promise(r => setTimeout(r, ms));
const json = async (method, p, body, headers = {}) => {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};

(async () => {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) break; } catch (e) {}
    await wait(100);
  }

  const page = await fetch(BASE + '/');
  const html = await page.text();
  assert.strictEqual(page.status, 200);
  assert.ok(html.includes('Ulug‘bek'), 'sahifada ism bor');
  assert.ok(!html.includes('{{ORIGIN}}'), 'ORIGIN almashtirildi');
  assert.ok(page.headers.get('content-security-policy'), 'CSP bor');

  for (const f of ['/css/style.css', '/js/app.js', '/js/config.js', '/js/admin.js', '/images/juftlik.jpg', '/images/album-1.jpg', '/favicon.svg', '/admin']) {
    assert.strictEqual((await fetch(BASE + f)).status, 200, f);
  }

  const g1 = 'mehmon-0001-test', g2 = 'mehmon-0002-test';
  let r = await json('GET', `/api/state?guest=${g1}`);
  assert.deepStrictEqual([r.data.rsvpCount, r.data.going, r.data.tilaklar.length], [0, false, 0]);

  r = await json('POST', '/api/rsvp', { guest: g1 });
  assert.strictEqual(r.data.rsvpCount, 1); assert.strictEqual(r.data.going, true);
  r = await json('POST', '/api/rsvp', { guest: g1 });
  assert.strictEqual(r.data.rsvpCount, 1, 'takroriy javob sanalmaydi');
  r = await json('POST', '/api/rsvp', { guest: 'x' });
  assert.strictEqual(r.status, 400);

  r = await json('POST', '/api/tilaklar', { guest: g2, name: 'Aziz', text: 'Baxtli bo‘linglar! <b>' });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.data.tilaklar.length, 1);
  r = await json('POST', '/api/tilaklar', { guest: g2, name: 'Aziz', text: 'Yangilangan tilak' });
  assert.strictEqual(r.data.tilaklar.length, 1, 'bitta mehmon — bitta tilak');
  assert.strictEqual(r.data.myWish.text, 'Yangilangan tilak');
  assert.ok(!('guest' in r.data.tilaklar[0]), 'mehmon identifikatori oshkor qilinmaydi');
  r = await json('POST', '/api/tilaklar', { guest: g2, name: '', text: 'x' });
  assert.strictEqual(r.status, 400);

  r = await json('GET', '/api/admin');
  assert.strictEqual(r.status, 401);
  r = await json('GET', '/api/admin', null, { 'x-admin-key': 'test-kalit' });
  assert.strictEqual(r.status, 200);
  const id = r.data.tilaklar[0].id;
  r = await json('DELETE', `/api/tilaklar/${id}`, null, { 'x-admin-key': 'test-kalit' });
  assert.strictEqual(r.status, 200);

  // Ko‘rishlar soni
  r = await json('POST', '/api/view', { guest: g1 });
  assert.strictEqual(r.data.views, 1);
  r = await json('POST', '/api/view', { guest: g1 });
  assert.strictEqual(r.data.views, 1, 'bitta mehmon bir marta sanaladi');

  // Musiqa
  assert.strictEqual((await fetch(BASE + '/musiqa.mp3')).status, 404, 'musiqa hali yo‘q');
  const up = (body, key) => fetch(BASE + '/api/admin/musiqa', { method: 'PUT', headers: { 'x-admin-key': key, 'Content-Type': 'audio/mpeg' }, body });
  assert.strictEqual((await up(Buffer.from('ID3 test'), 'xato')).status, 401);
  assert.strictEqual((await up(Buffer.from('<html>'), 'test-kalit')).status, 400, 'MP3 bo‘lmagan fayl rad etiladi');
  const fake = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2048, 7)]);
  assert.strictEqual((await up(fake, 'test-kalit')).status, 200);
  const m = await fetch(BASE + '/musiqa.mp3', { headers: { Range: 'bytes=0-9' } });
  assert.strictEqual(m.status, 206, 'qisman yuklash ishlaydi (iPhone uchun)');
  assert.strictEqual(m.headers.get('content-type'), 'audio/mpeg');
  r = await json('GET', '/api/admin', null, { 'x-admin-key': 'test-kalit' });
  assert.strictEqual(r.data.music.size, fake.length); assert.strictEqual(r.data.views, 1);
  r = await json('DELETE', '/api/admin/musiqa', null, { 'x-admin-key': 'test-kalit' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await fetch(BASE + '/musiqa.mp3')).status, 404);

  await wait(150);
  const saved = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'db.json'), 'utf8'));
  assert.strictEqual(Object.keys(saved.rsvp).length, 1); assert.strictEqual(saved.tilaklar.length, 0);

  console.log('✓ Barcha tekshiruvlar o‘tdi');
})()
  .catch(e => { console.error('✗ Xato:', e.message); process.exitCode = 1; })
  .finally(() => { srv.kill('SIGTERM'); fs.rmSync(DATA_DIR, { recursive: true, force: true }); });
