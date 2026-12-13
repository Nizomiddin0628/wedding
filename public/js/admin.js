(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const NAMES = { kuyov: 'Kuyov tomoni', kelin: 'Kelin tomoni' };
  const FIELDS = ['kuyov', 'kelin', 'tadbir', 'sana', 'soat', 'toyxona', 'manzil', 'xarita', 'taklif', 'egalar'];
  const TARGET = document.body.dataset.side || '';
  let key = '', role = null, sides = [], side = TARGET || 'kuyov';
  const STORE = 'tk_admin' + (TARGET ? '_' + TARGET : '');
  try { key = sessionStorage.getItem(STORE) || ''; } catch (e) {}
  if (TARGET) {
    document.querySelector('h1').textContent = NAMES[TARGET] + ' boshqaruvi';
    document.title = NAMES[TARGET] + ' — boshqaruv';
    document.querySelector('label[for=key]').textContent = NAMES[TARGET] + ' kaliti';
  }

  // ---------- So‘rovlar ----------
  async function call(method, path, body, type) {
    const res = await fetch('/api/admin' + path, {
      method,
      headers: Object.assign({ 'x-admin-key': key }, type ? { 'Content-Type': type } : {}),
      body, cache: 'no-store'
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'Xato'); e.status = res.status; throw e; }
    return data;
  }
  const json = (method, path, obj) => call(method, path, JSON.stringify(obj), 'application/json');
  function upload(path, blob, type, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', '/api/admin' + path);
      xhr.setRequestHeader('x-admin-key', key);
      xhr.setRequestHeader('Content-Type', type);
      if (onProgress) xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        let d = {}; try { d = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status === 200) resolve(d); else reject(new Error(d.error || ('Xato ' + xhr.status)));
      };
      xhr.onerror = () => reject(new Error('Tarmoq xatosi'));
      xhr.send(blob);
    });
  }

  // Telefondagi katta rasmni yuklashdan oldin kichraytiramiz
  async function shrink(file, max) {
    if (!/^image\//.test(file.type)) throw new Error('Rasm fayl tanlang');
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      src = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i); i.onerror = () => rej(new Error('Rasmni o‘qib bo‘lmadi'));
        i.src = URL.createObjectURL(file);
      });
    }
    const w = src.width, h = src.height, k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Rasmni tayyorlab bo‘lmadi'))), 'image/jpeg', 0.86));
  }

  const msg = (id, text, bad) => { const e = $(id); e.textContent = text || ''; e.classList.toggle('bad', Boolean(bad)); };
  const fmtSize = b => (b / 1024 / 1024).toFixed(1) + ' MB';
  const fmtDate = t => new Date(t).toLocaleString('uz-UZ');
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  function confirmBtn(btn, label, action) {
    btn.addEventListener('click', async () => {
      if (btn.dataset.sure !== '1') {
        btn.dataset.sure = '1'; btn.textContent = 'Rostdanmi?';
        setTimeout(() => { if (btn.dataset.sure === '1') { btn.dataset.sure = ''; btn.textContent = label; } }, 4000);
        return;
      }
      btn.disabled = true;
      try { await action(); } finally { btn.disabled = false; btn.dataset.sure = ''; btn.textContent = label; }
    });
  }

  // ---------- Chizish ----------
  function renderTabs() {
    const t = $('tabs');
    t.hidden = sides.length < 2;
    t.replaceChildren(...sides.map(s => {
      const b = el('button', '', NAMES[s]);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(s === side));
      b.addEventListener('click', () => { if (s !== side) { side = s; renderTabs(); load(); } });
      return b;
    }));
  }

  const SLOTS = [
    ['hero', 'Bosh rasm', 1600, false],
    ['kuyov', 'Kuyov rasmi', 900, true],
    ['kelin', 'Kelin rasmi', 900, true]
  ];

  function render(v) {
    $('pname').textContent = v.name;
    $('glink').textContent = location.origin + (v.link || '/' + v.side);
    $('gopen').href = v.link || '/' + v.side;
    $('sr').textContent = String(v.rsvpCount || 0);
    $('sv').textContent = String(v.views || 0);

    // Sozlamalar
    const f = $('sf');
    FIELDS.forEach(k => { const i = f.elements[k]; if (i) i.value = v.settings[k] || ''; });

    // Rasm o‘rinlari
    $('slots').replaceChildren(...SLOTS.map(([slot, title, max, round]) => {
      const box = el('div', 'slot' + (round ? ' round' : ''));
      const img = el('img'); img.src = v.media[slot]; img.alt = title; img.loading = 'lazy';
      const row = el('div', 'row');
      const id = 'up-' + slot;
      const lab = el('label', 'btn', 'Almashtirish'); lab.htmlFor = id;
      const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.id = id; inp.hidden = true;
      inp.addEventListener('change', async () => {
        const file = inp.files[0]; inp.value = '';
        if (!file) return;
        msg('rmsg', `${title} yuklanmoqda…`);
        try { const blob = await shrink(file, max); render(await upload(`/${side}/rasm/${slot}`, blob, 'image/jpeg')); msg('rmsg', `${title} yangilandi.`); }
        catch (e) { msg('rmsg', 'Xato: ' + e.message, true); }
      });
      row.append(lab, inp);
      if (v.custom[slot]) {
        const reset = el('button', 'ghost', 'Standart'); reset.type = 'button';
        confirmBtn(reset, 'Standart', async () => {
          try { render(await call('DELETE', `/${side}/rasm/${slot}`)); msg('rmsg', `${title}: standart rasm qaytarildi.`); }
          catch (e) { msg('rmsg', 'Xato: ' + e.message, true); }
        });
        row.append(reset);
      }
      box.append(img, el('p', '', title), el('span', 'tag', v.custom[slot] ? 'O‘zingiz yuklagan' : 'Standart rasm'), row);
      return box;
    }));

    // Albom
    const custom = v.custom.album || [];
    $('ahint').textContent = custom.length
      ? `${custom.length} ta rasm (12 tagacha). Keragini × bilan o‘chiring.`
      : 'Hozir standart rasmlar turibdi. O‘zingiznikini qo‘shsangiz, ular o‘rniga sizning rasmlaringiz chiqadi.';
    $('album').replaceChildren(...v.media.album.map((u, i) => {
      const fig = el('figure');
      const img = el('img'); img.src = u; img.alt = 'Albom rasmi ' + (i + 1); img.loading = 'lazy';
      fig.append(img);
      if (custom.length) {
        const file = custom[i];
        const del = el('button', '', '×'); del.type = 'button'; del.setAttribute('aria-label', 'Rasmni o‘chirish');
        del.addEventListener('click', async () => {
          if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = '?'; setTimeout(() => { del.dataset.sure = ''; del.textContent = '×'; }, 3000); return; }
          try { render(await call('DELETE', `/${side}/album/${encodeURIComponent(file)}`)); msg('rmsg', 'Rasm o‘chirildi.'); }
          catch (e) { msg('rmsg', 'Xato: ' + e.message, true); }
        });
        fig.append(del);
      } else fig.append(el('span', 'def', 'standart'));
      return fig;
    }));

    // Musiqa
    const p = $('mplay');
    if (v.music) {
      $('mstate').textContent = `Yuklangan (${v.music.ext.toUpperCase()}): ${fmtSize(v.music.size)}, ${fmtDate(v.music.at)}. Mehmon ekranga birinchi tekkanda chalinadi.`;
      p.src = `/musiqa/${v.side}?v=${Math.round(v.music.at)}`; p.hidden = false; $('mdel').hidden = false;
    } else {
      $('mstate').textContent = 'Musiqa hali yuklanmagan, shuning uchun bu tomonda musiqa chalinmaydi.';
      p.removeAttribute('src'); p.hidden = true; $('mdel').hidden = true;
    }

    // Tilaklar
    const items = (v.tilaklar || []).map(w => {
      const li = el('li');
      const box = el('div');
      box.append(el('p', 'n', w.name || 'Mehmon'), el('p', '', w.text || ''), el('p', 'd', fmtDate(w.at)));
      const del = el('button', 'danger', 'O‘chirish'); del.type = 'button';
      confirmBtn(del, 'O‘chirish', async () => {
        try { render(await call('DELETE', `/${side}/tilaklar/${encodeURIComponent(w.id)}`)); } catch (e) { msg('smsg', 'Xato: ' + e.message, true); }
      });
      li.append(box, del);
      return li;
    });
    $('wl').replaceChildren(...items);
    $('wempty').hidden = items.length > 0;
  }

  async function renderKeys() {
    if (role !== 'super') { $('keys').hidden = true; return; }
    $('keys').hidden = false;
    try {
      const [k, links] = await Promise.all([call('GET', '/kalitlar'), call('GET', '/havolalar')]);
      $('klist').replaceChildren(...['kuyov', 'kelin'].map(s => {
        const box = el('div', 'k');
        const t = el('p'); t.style.margin = '0 0 6px'; t.append(el('b', '', NAMES[s]));
        const url = location.origin + links[s];
        const l1 = el('div', 'link');
        const lcode = el('code', '', url);
        const lcopy = el('button', 'ghost', 'Nusxalash'); lcopy.type = 'button';
        lcopy.addEventListener('click', () => copyText(url, lcopy));
        l1.append(el('span', '', 'Havola:'), lcode, lcopy);
        const l2 = el('div', 'link'); l2.style.marginTop = '8px';
        const inp = el('input'); inp.type = 'text'; inp.value = k[s] || ''; inp.maxLength = 64; inp.style.flex = '1 1 160px'; inp.setAttribute('aria-label', NAMES[s] + ' kaliti');
        const save = el('button', '', 'Saqlash'); save.type = 'button';
        save.addEventListener('click', async () => {
          save.disabled = true;
          try { await json('POST', '/kalitlar/' + s, { key: inp.value.trim() }); save.textContent = 'Saqlandi'; setTimeout(() => { save.textContent = 'Saqlash'; }, 1500); }
          catch (e) { save.textContent = e.message; setTimeout(() => { save.textContent = 'Saqlash'; }, 3000); }
          save.disabled = false;
        });
        const copy = el('button', 'ghost', 'Nusxalash'); copy.type = 'button';
        copy.addEventListener('click', () => copyText(inp.value, copy));
        l2.append(el('span', '', 'Kalit:'), inp, save, copy);
        box.append(t, l1, l2);
        return box;
      }));
    } catch (e) { $('klist').textContent = 'Kalitlarni olib bo‘lmadi: ' + e.message; }
  }

  async function copyText(text, btn) {
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) {}
    if (!ok) {
      const ta = el('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove();
    }
    const old = btn.textContent; btn.textContent = ok ? 'Nusxalandi' : 'Qo‘lda nusxalang'; setTimeout(() => { btn.textContent = old; }, 1800);
  }

  async function load() {
    try { render(await call('GET', '/' + side)); msg('smsg', ''); msg('rmsg', ''); msg('mmsg', ''); }
    catch (e) { msg('smsg', 'Xato: ' + e.message, true); }
  }

  async function login() {
    try {
      const w = await call('GET', '/whoami');
      if (TARGET && w.role !== 'super' && w.role !== TARGET) {
        const e = new Error('Bu kalit ' + NAMES[w.role].toLowerCase() + ' uchun. ' + NAMES[TARGET] + ' kalitini kiriting.'); e.status = 403; throw e;
      }
      role = w.role; sides = TARGET ? [TARGET] : w.sides; side = sides.includes(side) ? side : sides[0];
      $('who').textContent = role === 'super' ? 'Asosiy admin: ikkala tomonni boshqarasiz.' : NAMES[role] + ' boshqaruvi.';
      $('login').hidden = true; $('panel').hidden = false;
      renderTabs(); await load(); renderKeys();
    } catch (e) {
      $('login').hidden = false; $('panel').hidden = true;
      msg('lmsg', e.status === 401
        ? (TARGET ? 'Kalit noto‘g‘ri. Agar bu tomon kaliti hali o‘rnatilmagan bo‘lsa: ' + location.origin + '/admin sahifasiga asosiy kalit bilan kirib, "Tomonlar kalitlari" bo‘limida o‘rnating.' : 'Kalit noto‘g‘ri.')
        : e.message, true);
    }
  }

  // ---------- Hodisalar ----------
  $('lf').addEventListener('submit', e => {
    e.preventDefault();
    key = $('key').value.trim();
    try { sessionStorage.setItem(STORE, key); } catch (err) {}
    msg('lmsg', 'Tekshirilmoqda…');
    login();
  });
  $('out').addEventListener('click', () => {
    key = ''; role = null; try { sessionStorage.removeItem(STORE); } catch (e) {}
    $('panel').hidden = true; $('login').hidden = false; $('key').value = ''; msg('lmsg', '');
  });
  $('gcopy').addEventListener('click', () => copyText($('glink').textContent, $('gcopy')));

  $('sf').addEventListener('submit', async e => {
    e.preventDefault();
    const f = $('sf'), body = {};
    FIELDS.forEach(k => { body[k] = (f.elements[k].value || '').trim(); });
    $('ssave').disabled = true; msg('smsg', 'Saqlanmoqda…');
    try { render(await json('PUT', `/${side}/settings`, body)); msg('smsg', 'Saqlandi! Sayt yangilandi.'); }
    catch (err) { msg('smsg', 'Xato: ' + err.message, true); }
    $('ssave').disabled = false;
  });

  $('afile').addEventListener('change', async () => {
    const files = Array.from($('afile').files); $('afile').value = '';
    for (let i = 0; i < files.length; i++) {
      msg('rmsg', `Albomga yuklanmoqda: ${i + 1} / ${files.length}…`);
      try { render(await upload(`/${side}/rasm/album`, await shrink(files[i], 1400), 'image/jpeg')); }
      catch (e) { msg('rmsg', 'Xato: ' + e.message, true); return; }
    }
    if (files.length) msg('rmsg', 'Albom yangilandi.');
  });

  $('mfile').addEventListener('change', async () => {
    const f = $('mfile').files[0]; $('mfile').value = '';
    if (!f) return;
    if (f.size > 30 * 1024 * 1024) { msg('mmsg', 'Fayl juda katta: 30 MB gacha bo‘lishi kerak.', true); return; }
    $('mbar').hidden = false; $('mprog').style.width = '0';
    msg('mmsg', `Yuklanmoqda: ${f.name}`);
    try { render(await upload(`/${side}/musiqa`, f, f.type || 'application/octet-stream', p => { $('mprog').style.width = (p * 100).toFixed(0) + '%'; })); msg('mmsg', 'Musiqa yuklandi!'); }
    catch (e) { msg('mmsg', 'Xato: ' + e.message, true); }
    $('mbar').hidden = true;
  });
  confirmBtn($('mdel'), 'Musiqani o‘chirish', async () => {
    try { render(await call('DELETE', `/${side}/musiqa`)); msg('mmsg', 'Musiqa o‘chirildi.'); }
    catch (e) { msg('mmsg', 'Xato: ' + e.message, true); }
  });

  if (key) login();
})();
