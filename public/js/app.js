(() => {
  'use strict';

  const VIDEO_ID = 'PHbZ9SXHJwA'; // Maher Zain — For the Rest of My Life (rasmiy video)
  const $ = id => document.getElementById(id);
  const opt = $('opt'), send = $('send'), rst = $('rst'), cnt = $('cnt');
  const wf = $('wf'), wn = $('wn'), wt = $('wt'), wsend = $('wsend'), wst = $('wst'), wl = $('wl');

  // Har bir qurilma uchun mehmon identifikatori (bitta javob, bitta tilak)
  const guest = (() => {
    const make = () => (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
    try {
      let g = localStorage.getItem('tk_guest');
      if (!g || !/^[A-Za-z0-9-]{8,64}$/.test(g)) { g = make(); localStorage.setItem('tk_guest', g); }
      return g;
    } catch (e) { return make(); }
  })();

  async function api(method, path, body) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch('/api' + path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
        cache: 'no-store'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Server xatosi');
      return data;
    } finally { clearTimeout(timer); }
  }

  // ---- Holatni chizish ----
  const li = (cls, txt) => { const el = document.createElement('li'); if (cls) el.className = cls; if (txt) el.textContent = txt; return el; };
  let prefilled = false;

  function render(state) {
    cnt.textContent = String(state.rsvpCount || 0);
    cnt.hidden = false;
    if (state.going) {
      opt.setAttribute('aria-pressed', 'true');
      if (!rst.textContent) rst.textContent = 'Siz “Albatta boraman” deb javob bergansiz. Rahmat!';
    }
    if (state.myWish && !prefilled) {
      prefilled = true;
      if (!wn.value) wn.value = state.myWish.name || '';
      if (!wt.value) wt.value = state.myWish.text || '';
    }
    const items = Array.isArray(state.tilaklar) ? state.tilaklar : [];
    if (!items.length) { wl.replaceChildren(li('empty', 'Hali tilaklar yo‘q. Birinchi bo‘lib siz yozing!')); return; }
    wl.replaceChildren(...items.map(w => {
      const el = li();
      const t = document.createElement('p'); t.className = 't'; t.textContent = '“' + String(w.text || '') + '”';
      const n = document.createElement('p'); n.className = 'n'; n.textContent = '— ' + (String(w.name || '').trim() || 'Mehmon');
      el.append(t, n);
      return el;
    }));
  }

  async function load() {
    try {
      render(await api('GET', '/state?guest=' + encodeURIComponent(guest)));
    } catch (e) {
      if (wl.querySelector('.empty')) wl.replaceChildren(li('empty', 'Tilaklarni hozircha yuklab bo‘lmadi.'));
    }
  }
  load();
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);

  // ---- "Albatta boraman!" ----
  const pressed = () => opt.getAttribute('aria-pressed') === 'true';
  opt.addEventListener('click', () => { opt.setAttribute('aria-pressed', String(!pressed())); rst.textContent = ''; });

  send.addEventListener('click', async () => {
    if (!pressed()) { rst.textContent = 'Avval “Albatta boraman!” ni belgilang.'; return; }
    send.disabled = true; rst.textContent = 'Yuborilmoqda…';
    try {
      const s = await api('POST', '/rsvp', { guest });
      render(s);
      rst.textContent = 'Rahmat! Javobingiz qabul qilindi. Sizni kutamiz.';
    } catch (e) {
      rst.textContent = 'Javob yuborilmadi: ' + e.message + '. Birozdan so‘ng qayta urinib ko‘ring.';
    }
    send.disabled = false;
  });

  // ---- Tilaklar ----
  wf.addEventListener('submit', async e => {
    e.preventDefault();
    const name = wn.value.trim(), text = wt.value.trim();
    if (!name || !text) { wst.textContent = 'Ismingiz va tilagingizni yozing.'; return; }
    wsend.disabled = true; wst.textContent = 'Yuborilmoqda…';
    try {
      const s = await api('POST', '/tilaklar', { guest, name, text });
      render(s);
      wst.textContent = 'Rahmat! Tilagingiz qo‘shildi.';
    } catch (err) {
      wst.textContent = 'Tilak yuborilmadi: ' + err.message + '.';
    }
    wsend.disabled = false;
  });

  $('tb').addEventListener('click', () => {
    $('tilak').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => wn.focus({ preventScroll: true }), 600);
  });

  // ---- Musiqa (YouTube pleyeri) ----
  const mb = $('mb'), mbl = $('mbl'), player = $('player'), pv = $('pv');
  function openMusic() {
    const f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + VIDEO_ID + '?autoplay=1&rel=0&playsinline=1';
    f.title = 'Maher Zain — For the Rest of My Life';
    f.allow = 'autoplay; encrypted-media; picture-in-picture';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.allowFullscreen = true;
    pv.replaceChildren(f);
    player.hidden = false;
    mb.classList.add('on'); mb.setAttribute('aria-expanded', 'true'); mbl.textContent = 'Yopish';
  }
  function closeMusic() {
    pv.replaceChildren(); // pleyerni olib tashlash musiqani to‘xtatadi
    player.hidden = true;
    mb.classList.remove('on'); mb.setAttribute('aria-expanded', 'false'); mbl.textContent = 'Musiqa';
  }
  mb.addEventListener('click', () => (player.hidden ? openMusic() : closeMusic()));
  $('pclose').addEventListener('click', closeMusic);
})();
