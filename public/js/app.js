(() => {
  'use strict';
  document.documentElement.classList.add('js');

  let C = {};
  try { C = JSON.parse(document.getElementById('cfg').textContent) || {}; } catch (e) {}
  const SIDE = C.side === 'kelin' ? 'kelin' : 'kuyov';
  const $ = id => document.getElementById(id);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = n => String(n).padStart(2, '0');
  const MON = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
  const WD = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

  // ---------------- Mehmon identifikatori va API ----------------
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
      const res = await fetch('/api/' + SIDE + path, {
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

  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  // ---------------- Musiqa (faqat saytdagi MP3) ----------------
  // Brauzerlar ovozni mehmon ekranga tegmaguncha yoqishga ruxsat bermaydi.
  // Shuning uchun: sahifa ochilishi bilan urinib ko‘ramiz, bo‘lmasa birinchi teginishda boshlaymiz.
  const audio = $('audio'), mb = $('mb'), bar = $('bar');
  let hasMusic = null, userPaused = false;
  const setPlaying = on => mb.setAttribute('aria-pressed', String(on));
  const showMusicBtn = () => { if (hasMusic === false) return; hasMusic = true; mb.hidden = false; bar.classList.remove('solo'); };
  const noMusic = () => { hasMusic = false; mb.hidden = true; bar.classList.add('solo'); setPlaying(false); };

  audio.addEventListener('play', () => { setPlaying(true); showMusicBtn(); });
  audio.addEventListener('pause', () => setPlaying(false));
  audio.addEventListener('loadedmetadata', showMusicBtn);
  audio.addEventListener('error', noMusic);
  if (C.music) showMusicBtn(); else noMusic();

  function startMusic() {
    if (hasMusic === false || userPaused || !audio.paused) return;
    const p = audio.play();
    if (p && p.catch) p.catch(err => { if (err && err.name === 'NotSupportedError') noMusic(); });
  }
  startMusic(); // ba'zi telefonlarda darhol chalinadi

  // Birinchi teginishdayoq (muhrni surish tugashini kutmasdan)
  const unlock = () => { startMusic(); };
  ['pointerup', 'touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, unlock, { passive: true }));

  mb.addEventListener('click', e => {
    e.stopPropagation();
    if (audio.paused) { userPaused = false; audio.play().catch(() => {}); }
    else { userPaused = true; audio.pause(); }
  });

  // Boshqa ilovaga o‘tilganda to‘xtaydi, qaytganda davom etadi
  let pausedByHide = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (!audio.paused) { pausedByHide = true; audio.pause(); } }
    else if (pausedByHide) { pausedByHide = false; audio.play().catch(() => {}); }
  });

  // ---------------- Kapalaklar: ekrandan tashqarida to‘xtab turadi ----------------
  const flies = document.querySelectorAll('.bfly');
  if ('IntersectionObserver' in window) {
    const fio = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('off', !e.isIntersecting)));
    flies.forEach(f => { f.classList.add('off'); fio.observe(f); });
  }

  // ---------------- Oltin zarralar ----------------
  if (!reduce) {
    const dust = $('dust');
    for (let i = 0; i < 14; i++) {
      const p = document.createElement('i');
      const r = (a, b) => (a + Math.random() * (b - a));
      p.style.setProperty('--x', r(0, 100).toFixed(1) + '%');
      p.style.setProperty('--sz', r(2, 4.5).toFixed(1) + 'px');
      p.style.setProperty('--dur', r(14, 26).toFixed(1) + 's');
      p.style.setProperty('--dl', (-r(0, 26)).toFixed(1) + 's');
      p.style.setProperty('--dx', r(-40, 40).toFixed(0) + 'px');
      dust.append(p);
    }
  }

  // ---------------- Ochilish ekrani ----------------
  const gate = $('gate'), swipe = $('swipe'), knob = $('knob'), fill = $('fill'), swipet = $('swipet');
  let opened = false, x = 0, max = 0, dragging = false, moved = false, startX = 0;
  const measure = () => { max = Math.max(1, swipe.clientWidth - knob.offsetWidth - 10); };

  function setX(v) {
    x = Math.max(0, Math.min(max, v));
    const p = x / max;
    knob.style.transform = `translateX(${x}px)`;
    fill.style.transform = `translateX(calc(-100% + 68px + ${x}px))`;
    swipet.style.opacity = String(Math.max(0, 1 - p * 1.6));
    knob.classList.toggle('unlocked', p > 0.78);
  }

  function burst(cx, cy) {
    if (reduce) return;
    const n = 18;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      s.className = 'spk';
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const d = 70 + Math.random() * 120;
      s.style.left = cx + 'px'; s.style.top = cy + 'px';
      s.style.setProperty('--dx', (Math.cos(a) * d).toFixed(0) + 'px');
      s.style.setProperty('--dy', (Math.sin(a) * d - 30).toFixed(0) + 'px');
      s.style.setProperty('--t', (0.8 + Math.random() * 0.6).toFixed(2) + 's');
      document.body.append(s);
      setTimeout(() => s.remove(), 1600);
    }
  }

  function openGate() {
    if (opened) return;
    opened = true;
    startMusic();
    if (navigator.vibrate) { try { navigator.vibrate([18, 40, 26]); } catch (e) {} }

    // Muhr ikkiga bo‘linadi
    const r = knob.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const seal = $('seal');
    ['a', 'b'].forEach(k => { const h = document.createElement('span'); h.className = 'half ' + k; h.append(seal.querySelector('svg').cloneNode(true)); knob.append(h); });
    seal.style.visibility = 'hidden';
    gate.style.setProperty('--fx', cx + 'px'); gate.style.setProperty('--fy', cy + 'px');
    requestAnimationFrame(() => { knob.classList.add('broken'); gate.classList.add('breaking'); });
    burst(cx, cy);

    const t = reduce ? 0 : 1;
    setTimeout(() => {
      gate.classList.add('opening');            // eshiklar ochiladi
      document.body.classList.remove('locked'); // sahifa yaqinlashib keladi
    }, 450 * t);
    setTimeout(() => document.body.classList.add('show'), 750 * t); // bosh qism ketma-ket chiqadi
    setTimeout(() => { gate.hidden = true; startAutoScroll(); }, 2200 * t);
  }

  function autoSlide() {
    // Muhrga shunchaki bosilsa, o‘zi oxirigacha suriladi
    measure();
    const from = x, t0 = performance.now(), dur = 520;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      setX(from + (max - from) * e);
      if (k < 1) requestAnimationFrame(step); else openGate();
    };
    requestAnimationFrame(step);
  }

  knob.addEventListener('pointerdown', e => {
    if (opened) return;
    dragging = true; moved = false;
    knob.classList.add('touched');
    measure();
    startX = e.clientX - x;
    try { knob.setPointerCapture(e.pointerId); } catch (err) {}
    knob.style.transition = fill.style.transition = 'none';
  });
  knob.addEventListener('pointermove', e => {
    if (!dragging) return;
    const v = e.clientX - startX;
    if (Math.abs(v - x) > 3) moved = true;
    setX(v);
  });
  knob.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    startMusic();
    if (!moved) { autoSlide(); return; }
    if (x > max * 0.6) { autoSlide(); return; }
    knob.style.transition = 'transform .35s cubic-bezier(.3,1.4,.5,1)';
    fill.style.transition = 'transform .35s ease';
    setX(0);
  });
  knob.addEventListener('pointercancel', () => { dragging = false; setX(0); });
  knob.addEventListener('click', e => { if (e.detail === 0 && !opened) autoSlide(); }); // klaviatura
  swipe.addEventListener('click', e => { if (!e.target.closest('.knob') && !opened) autoSlide(); });
  addEventListener('resize', () => { if (!opened) { measure(); setX(x); } });

  // ---------------- Avtomatik aylantirish ----------------
  function startAutoScroll() {
    if (reduce) return;
    const evs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    let raf = 0, stopped = false, pos = 0, last = 0;
    const stop = () => { stopped = true; cancelAnimationFrame(raf); evs.forEach(ev => removeEventListener(ev, stop)); };
    const step = t => {
      if (stopped) return;
      const dt = last ? Math.min(50, t - last) : 16.7;
      last = t;
      pos += dt * 0.06; // ~60px/soniya: har kadrda 1px — silliq
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      if (pos >= maxY) { window.scrollTo({ top: maxY, behavior: 'instant' }); return stop(); }
      window.scrollTo({ top: pos, behavior: 'instant' });
      raf = requestAnimationFrame(step);
    };
    evs.forEach(ev => addEventListener(ev, stop, { passive: true }));
    setTimeout(() => { if (!stopped) { pos = window.scrollY; raf = requestAnimationFrame(step); } }, 2600);
  }

  // ---------------- Paydo bo‘lish animatsiyasi ----------------
  document.querySelectorAll('.sec, .foot').forEach(sec => {
    sec.querySelectorAll('.rv').forEach((el, i) => el.style.setProperty('--t', Math.min(i * 0.09, 0.6).toFixed(2) + 's'));
  });
  const rv = document.querySelectorAll('.rv');
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting && document.body.classList.contains('show')) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -10% 0px' });
    rv.forEach(el => io.observe(el));
    // Eshik ochilgach, ko‘rinib turganlarini ham ochamiz
    const recheck = () => rv.forEach(el => { if (!el.classList.contains('in')) { io.unobserve(el); io.observe(el); } });
    new MutationObserver(() => { if (document.body.classList.contains('show')) recheck(); })
      .observe(document.body, { attributes: true, attributeFilter: ['class'] });
  } else rv.forEach(el => el.classList.add('in'));

  // ---------------- Sana, sanoq, kalendar ----------------
  const soat = /^\d{1,2}:\d{2}$/.test(C.soat || '') ? C.soat : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(C.sana || '')) {
    const [Y, M, D] = C.sana.split('-').map(Number);
    const [hh, mm] = (soat || '00:00').split(':').map(Number);
    const target = Date.UTC(Y, M - 1, D, hh - 5, mm); // Toshkent vaqti (UTC+5)
    const wd = new Date(Date.UTC(Y, M - 1, D)).getUTCDay();

    const g = $('gdate'); g.textContent = `${pad(D)} · ${pad(M)} · ${Y}`; g.hidden = false;
    $('dmon').textContent = MON[M - 1];
    $('dwd').textContent = WD[wd];
    $('dday').textContent = String(D);
    $('dtime').textContent = soat ? soat + ' da' : '';
    $('dyear').textContent = String(Y);
    $('vaqt').textContent = `${D}-${MON[M - 1].toLowerCase()}${soat ? ', soat ' + soat : ''}`;

    $('calh').textContent = `${MON[M - 1]} ${Y}`;
    const cg = $('calg');
    ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'].forEach(d => { const s = document.createElement('span'); s.className = 'cw'; s.textContent = d; cg.append(s); });
    const first = (new Date(Date.UTC(Y, M - 1, 1)).getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(Y, M, 0)).getUTCDate();
    for (let i = 0; i < first; i++) cg.append(document.createElement('span'));
    for (let d = 1; d <= days; d++) {
      const s = document.createElement('span');
      s.textContent = String(d);
      if (d === D) {
        s.className = 'on';
        s.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true"><use href="#heart"/></svg>');
        s.setAttribute('aria-label', `${d}-${MON[M - 1].toLowerCase()}, to‘y kuni`);
      }
      cg.append(s);
    }

    const els = ['cdd', 'cdh', 'cdm', 'cds'].map($);
    const tick = () => {
      const s = Math.max(0, Math.floor((target - Date.now()) / 1000));
      if (s === 0) { $('cd').hidden = true; $('cddone').hidden = false; return false; }
      const v = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
      els.forEach((el, i) => {
        const nv = pad(v[i]);
        if (el.textContent !== nv) {
          el.textContent = nv;
          if (!reduce && opened) { el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
        }
      });
      return true;
    };
    if (tick()) { const iv = setInterval(() => { if (!tick()) clearInterval(iv); }, 1000); }

    $('ics').addEventListener('click', () => {
      const f = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const end = target + 4 * 3600 * 1000;
      if (/Android/i.test(navigator.userAgent)) {
        const u = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
          + '&text=' + encodeURIComponent(C.nomi || 'Nikoh to‘yi')
          + '&dates=' + f(target) + '/' + f(end)
          + '&location=' + encodeURIComponent(C.joy || '');
        window.open(u, '_blank', 'noopener');
        return;
      }
      const esc = s => String(s || '').replace(/([,;\\])/g, '\\$1');
      const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Taklifnoma//UZ', 'BEGIN:VEVENT',
        `UID:${target}@taklifnoma`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(target)}`, `DTEND:${f(end)}`,
        `SUMMARY:${esc(C.nomi)}`, `LOCATION:${esc(C.joy)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
      a.download = 'nikoh-toyi.ics';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });

    $('datesec').hidden = false;
  } else if (soat) {
    $('vaqt').textContent = 'Soat ' + soat;
  }

  // ---------------- Fotoalbom ----------------
  const galt = $('galt'), figs = Array.from(galt.children);
  const galFx = () => {
    const c = galt.scrollLeft + galt.clientWidth / 2;
    figs.forEach(f => {
      const w = f.offsetWidth || 1;
      const d = Math.min(1, Math.abs(f.offsetLeft + w / 2 - c) / w);
      f.style.setProperty('--s', (1 - 0.18 * d).toFixed(3));
      f.style.setProperty('--o', (1 - 0.45 * d).toFixed(3));
    });
  };
  let galRaf = 0;
  galt.addEventListener('scroll', () => { cancelAnimationFrame(galRaf); galRaf = requestAnimationFrame(galFx); }, { passive: true });
  addEventListener('resize', galFx);
  const galIdx = () => {
    const c = galt.scrollLeft + galt.clientWidth / 2;
    let best = 0, bd = Infinity;
    figs.forEach((f, i) => { const d = Math.abs(f.offsetLeft + f.offsetWidth / 2 - c); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const galGo = i => {
    const f = figs[(i + figs.length) % figs.length];
    galt.scrollTo({ left: f.offsetLeft - (galt.clientWidth - f.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
  };
  let galHold = 0;
  const holdGal = () => { galHold = Date.now() + 10000; };
  $('gprev').addEventListener('click', () => { holdGal(); galGo(galIdx() - 1); });
  $('gnext').addEventListener('click', () => { holdGal(); galGo(galIdx() + 1); });
  galt.addEventListener('pointerdown', holdGal, { passive: true });
  galt.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { holdGal(); galGo(galIdx() - 1); }
    if (e.key === 'ArrowRight') { holdGal(); galGo(galIdx() + 1); }
  });
  let galVisible = false;
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { galVisible = es[0].isIntersecting; }).observe(galt);
  if (!reduce) setInterval(() => { if (galVisible && opened && Date.now() > galHold && !document.hidden) galGo(galIdx() + 1); }, 4500);
  requestAnimationFrame(() => { galt.scrollLeft = 0; galFx(); });

  // ---------------- Tashrifni tasdiqlash ----------------
  const opt = $('opt'), send = $('send'), rst = $('rst'), cnt = $('cnt');
  const pressed = () => opt.getAttribute('aria-pressed') === 'true';
  opt.addEventListener('click', () => { opt.setAttribute('aria-pressed', String(!pressed())); rst.textContent = ''; });
  send.addEventListener('click', async () => {
    if (!pressed()) { rst.textContent = 'Avval “Albatta boraman!” ni belgilang.'; return; }
    send.disabled = true; rst.textContent = 'Yuborilmoqda…';
    try {
      render(await api('POST', '/rsvp', { guest }));
      rst.textContent = 'Rahmat! Javobingiz qabul qilindi. Sizni kutamiz.';
    } catch (e) {
      rst.textContent = 'Javob yuborilmadi: ' + e.message + '. Birozdan so‘ng qayta urinib ko‘ring.';
    }
    send.disabled = false;
  });

  // ---------------- Tilaklar ----------------
  let wishes = [], wi = 0, wishHold = 0, prefilled = false, wishesShown = false;
  const wdots = $('wdots'), wl = $('wl');
  const fmtDate = t => { const d = new Date(t); return isNaN(d) ? '' : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  function wishCard(w) {
    const name = String(w.name || '').trim() || 'Mehmon';
    return [el('p', 'wn', name + ' tilagi:'), el('p', 'wt', String(w.text || '')), el('p', 'wd', fmtDate(w.at))];
  }
  function showWish() {
    const n = wishes.length;
    $('wprev').disabled = n < 2; $('wnext').disabled = n < 2;
    const box = el('div', 'wc');
    box.id = 'wc';
    if (!n) box.append(el('p', 'wt', 'Hali tilaklar yo‘q. Birinchi bo‘lib siz tilak qoldiring!'));
    else box.append(...wishCard(wishes[wi]));
    $('wc').replaceWith(box);
    wdots.replaceChildren(...(n > 1 && n <= 10 ? wishes.map((_, i) => el('i', i === wi ? 'on' : '')) : []));
  }
  function renderWishList() {
    wl.replaceChildren(...wishes.map(w => { const li = el('li'); li.append(...wishCard(w)); return li; }));
  }
  const stepWish = d => { if (wishes.length < 2) return; wi = (wi + d + wishes.length) % wishes.length; showWish(); };
  $('wprev').addEventListener('click', () => { wishHold = Date.now() + 12000; stepWish(-1); });
  $('wnext').addEventListener('click', () => { wishHold = Date.now() + 12000; stepWish(1); });
  if (!reduce) setInterval(() => { if (Date.now() > wishHold && !document.hidden) stepWish(1); }, 5000);

  const wall = $('wall');
  wall.addEventListener('click', () => {
    const open = wl.hidden;
    wl.hidden = !open;
    wall.setAttribute('aria-expanded', String(open));
    $('wallt').textContent = open ? 'Yopish' : 'Barcha tilaklar';
  });

  const sheet = $('sheet'), wf = $('wf'), wn = $('wn'), wt = $('wt'), wsend = $('wsend'), wst = $('wst');
  const openSheet = () => {
    wst.textContent = '';
    if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', '');
    setTimeout(() => (wn.value ? wt : wn).focus(), 50);
  };
  const closeSheet = () => { if (typeof sheet.close === 'function') sheet.close(); else sheet.removeAttribute('open'); };
  $('tb').addEventListener('click', openSheet);
  $('wwrite').addEventListener('click', openSheet);
  $('sheetx').addEventListener('click', closeSheet);
  sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
  wf.addEventListener('submit', async e => {
    e.preventDefault();
    const name = wn.value.trim(), text = wt.value.trim();
    if (!name || !text) { wst.textContent = 'Ismingiz va tilagingizni yozing.'; return; }
    wsend.disabled = true; wst.textContent = 'Yuborilmoqda…';
    try {
      render(await api('POST', '/tilaklar', { guest, name, text }));
      wi = 0; showWish();
      closeSheet();
      toast('Rahmat! Tilagingiz qo‘shildi.');
      $('tilak').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    } catch (err) {
      wst.textContent = 'Tilak yuborilmadi: ' + err.message + '.';
    }
    wsend.disabled = false;
  });

  // ---------------- Ulashish ----------------
  $('share').addEventListener('click', async () => {
    const url = location.origin + (C.path || '/' + SIDE);
    const text = (C.nomi || 'To‘y') + 'ga taklifnoma';
    if (navigator.share) { try { await navigator.share({ title: document.title, text, url }); } catch (e) {} return; }
    let copied = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); copied = true; } } catch (e) {}
    if (!copied) {
      const ta = el('textarea'); ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { copied = document.execCommand('copy'); } catch (e) {}
      ta.remove();
    }
    if (copied) toast('Havola nusxalandi. Uni Telegram yoki boshqa ilovaga yuboring.');
    else window.open('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text), '_blank', 'noopener');
  });

  // ---------------- Holatni olish ----------------
  function render(s) {
    if (!s) return;
    cnt.textContent = String(s.rsvpCount || 0);
    cnt.hidden = false;
    if (s.going) {
      opt.setAttribute('aria-pressed', 'true');
      if (!rst.textContent) rst.textContent = 'Siz “Albatta boraman” deb javob bergansiz. Rahmat!';
    }
    if (s.myWish && !prefilled) { prefilled = true; wn.value = s.myWish.name || ''; wt.value = s.myWish.text || ''; }
    if (typeof s.views === 'number') { $('vn').textContent = String(s.views); $('views').hidden = false; }
    const list = Array.isArray(s.tilaklar) ? s.tilaklar : [];
    const changed = list.length !== wishes.length || (list[0] && (!wishes[0] || list[0].id !== wishes[0].id || list[0].at !== wishes[0].at));
    wishes = list;
    if (wi >= wishes.length) wi = 0;
    if (changed || !wishesShown) { wishesShown = true; showWish(); renderWishList(); }
  }

  async function load() {
    try { render(await api('GET', '/state?guest=' + encodeURIComponent(guest))); }
    catch (e) {
      if (!wishes.length) { const box = el('div', 'wc'); box.id = 'wc'; box.append(el('p', 'wt', 'Tilaklarni hozircha yuklab bo‘lmadi.')); $('wc').replaceWith(box); }
    }
  }
  api('POST', '/view', { guest }).then(render).catch(load);
  setInterval(() => { if (!document.hidden) load(); }, 60000);
})();
