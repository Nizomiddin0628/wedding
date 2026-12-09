(() => {
  'use strict';
  document.documentElement.classList.add('js');

  const C = window.TAKLIF || {};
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

  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  // ---------------- Musiqa ----------------
  const audio = $('audio'), mb = $('mb'), player = $('player'), pv = $('pv');
  let useMp3 = true, wantMusic = false;
  const setPlaying = on => mb.setAttribute('aria-pressed', String(on));
  audio.addEventListener('play', () => setPlaying(true));
  audio.addEventListener('pause', () => setPlaying(false));
  audio.addEventListener('error', () => { useMp3 = false; setPlaying(false); });

  function ytOpen() {
    if (!C.youtube || (!player.hidden && pv.firstChild)) return;
    const f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(C.youtube) + '?autoplay=1&rel=0&playsinline=1&loop=1&playlist=' + encodeURIComponent(C.youtube);
    f.title = 'Musiqa';
    f.allow = 'autoplay; encrypted-media; picture-in-picture';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    pv.replaceChildren(f);
    player.hidden = false;
    setPlaying(true);
  }
  function ytClose() { pv.replaceChildren(); player.hidden = true; setPlaying(false); }

  // Taklifnoma ochilganda MP3 o‘zi chalinadi. MP3 yuklanmagan bo‘lsa,
  // musiqa tugmasi bosilganda YouTube pleyeri ochiladi.
  function playMusic() {
    if (!useMp3 || audio.error) { useMp3 = false; return; }
    wantMusic = true;
    const p = audio.play();
    if (p && p.catch) p.catch(err => {
      if (audio.error || (err && err.name === 'NotSupportedError')) { useMp3 = false; wantMusic = false; }
    });
  }

  mb.addEventListener('click', () => {
    if (useMp3 && !audio.error) {
      if (audio.paused) { wantMusic = true; audio.play().catch(() => {}); }
      else { wantMusic = false; audio.pause(); }
    } else if (player.hidden) { wantMusic = true; ytOpen(); }
    else { wantMusic = false; ytClose(); }
  });
  $('pclose').addEventListener('click', () => { wantMusic = false; ytClose(); });

  // iPhone: musiqa birinchi urinishda boshlanmasa, keyingi teginishda boshlanadi
  document.addEventListener('touchend', () => {
    if (wantMusic && useMp3 && audio.paused && !audio.error) audio.play().catch(() => {});
  }, { passive: true });

  // Boshqa ilovaga o‘tilganda to‘xtaydi, qaytganda davom etadi
  document.addEventListener('visibilitychange', () => {
    if (!useMp3) return;
    if (document.hidden) { if (!audio.paused) { audio.pause(); wantMusic = true; } }
    else if (wantMusic && opened) audio.play().catch(() => {});
  });

  // ---------------- Ochilish ekrani ----------------
  const gate = $('gate'), swipe = $('swipe'), knob = $('knob');
  let opened = false;

  function openGate() {
    if (opened) return;
    opened = true;
    swipe.classList.add('done');
    playMusic();
    gate.classList.add('open');
    document.body.classList.remove('locked');
    setTimeout(() => { gate.hidden = true; startAutoScroll(); }, reduce ? 0 : 900);
  }

  let startX = 0, x = 0, max = 0, dragging = false, moved = false;
  knob.addEventListener('pointerdown', e => {
    dragging = true; moved = false;
    max = swipe.clientWidth - knob.offsetWidth - 10;
    startX = e.clientX - x;
    knob.setPointerCapture(e.pointerId);
    knob.style.transition = 'none';
  });
  knob.addEventListener('pointermove', e => {
    if (!dragging) return;
    x = Math.max(0, Math.min(max, e.clientX - startX));
    if (x > 6) moved = true;
    knob.style.transform = `translateX(${x}px)`;
  });
  knob.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    knob.style.transition = 'transform .3s ease';
    if (!moved || x > max * 0.55) { knob.style.transform = `translateX(${max}px)`; openGate(); }
    else { x = 0; knob.style.transform = ''; }
  });
  knob.addEventListener('pointercancel', () => { dragging = false; x = 0; knob.style.transform = ''; });
  knob.addEventListener('click', e => { if (e.detail === 0) openGate(); }); // klaviatura
  swipe.addEventListener('click', e => { if (!e.target.closest('.knob')) openGate(); });

  // ---------------- Avtomatik aylantirish ----------------
  function startAutoScroll() {
    if (reduce) return;
    const evs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    let raf = 0, stopped = false, pos = window.scrollY, last = 0;
    const stop = () => { stopped = true; cancelAnimationFrame(raf); evs.forEach(ev => removeEventListener(ev, stop)); };
    const step = t => {
      if (stopped) return;
      const dt = last ? Math.min(64, t - last) : 16;
      last = t;
      pos += dt * 0.045;
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      if (pos >= maxY) { window.scrollTo({ top: maxY, behavior: 'instant' }); return stop(); }
      window.scrollTo({ top: pos, behavior: 'instant' });
      raf = requestAnimationFrame(step);
    };
    evs.forEach(ev => addEventListener(ev, stop, { passive: true }));
    setTimeout(() => { if (!stopped) { pos = window.scrollY; raf = requestAnimationFrame(step); } }, 1400);
  }

  // ---------------- Paydo bo‘lish animatsiyasi ----------------
  const rv = document.querySelectorAll('.rv');
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    rv.forEach(el => io.observe(el));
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

    // Kalendar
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

    // Orqaga sanoq
    const els = ['cdd', 'cdh', 'cdm', 'cds'].map($);
    const tick = () => {
      let s = Math.max(0, Math.floor((target - Date.now()) / 1000));
      if (s === 0) { $('cd').hidden = true; $('cddone').hidden = false; return false; }
      const v = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
      els.forEach((el, i) => { el.textContent = pad(v[i]); });
      return true;
    };
    if (tick()) { const iv = setInterval(() => { if (!tick()) clearInterval(iv); }, 1000); }

    // Kalendarga qo‘shish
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
    const r = galt.getBoundingClientRect(), c = r.left + r.width / 2;
    figs.forEach(f => {
      const w = f.offsetWidth || 1;
      const center = f.offsetLeft - galt.scrollLeft + r.left + w / 2;
      const d = Math.min(1, Math.abs(center - c) / w);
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
  requestAnimationFrame(() => { galGo(0); galFx(); });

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
    wall.firstChild.textContent = open ? 'Tilaklarni yopish ' : 'Barcha tilaklarni o‘qish ';
  });

  // Tilak yozish oynasi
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
    const url = location.origin + '/';
    const text = 'Ulug‘bek va Zarnigorning nikoh to‘yiga taklifnoma';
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
    const changed = list.length !== wishes.length || (list[0] && wishes[0] && list[0].id !== wishes[0].id) || (list[0] && list[0].at !== (wishes[0] || {}).at);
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
