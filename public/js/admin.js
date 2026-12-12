(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let key = '';
  try { key = sessionStorage.getItem('tk_admin') || ''; } catch (e) {}

  async function call(method, path, body, type) {
    const res = await fetch('/api' + path, {
      method,
      headers: Object.assign({ 'x-admin-key': key }, type ? { 'Content-Type': type } : {}),
      body,
      cache: 'no-store'
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'Xato'); e.status = res.status; throw e; }
    return data;
  }

  const fmtSize = b => (b / 1024 / 1024).toFixed(1) + ' MB';
  const fmtDate = t => new Date(t).toLocaleString('uz-UZ');

  function showMusic(m) {
    const p = $('mplay');
    if (m) {
      $('mstate').textContent = `Yuklangan: ${fmtSize(m.size)}, ${fmtDate(m.at)}. Mehmon taklifnomani ochganda shu musiqa chalinadi.`;
      p.src = '/musiqa.mp3?v=' + Math.round(m.at); p.hidden = false; $('mdel').hidden = false;
    } else {
      $('mstate').textContent = 'MP3 hali yuklanmagan, shuning uchun saytda musiqa chalinmaydi. Pastdagi tugma orqali MP3 faylni tanlang.';
      p.removeAttribute('src'); p.hidden = true; $('mdel').hidden = true;
    }
  }

  function render(d) {
    $('sr').textContent = String(d.rsvpCount || 0);
    $('sv').textContent = String(d.views || 0);
    showMusic(d.music);
    const ul = $('wl');
    const items = (d.tilaklar || []).map(w => {
      const li = document.createElement('li');
      const box = document.createElement('div');
      const n = document.createElement('p'); n.className = 'n'; n.textContent = w.name || 'Mehmon';
      const t = document.createElement('p'); t.textContent = w.text || '';
      const dt = document.createElement('p'); dt.className = 'd'; dt.textContent = fmtDate(w.at);
      box.append(n, t, dt);
      const del = document.createElement('button');
      del.className = 'danger'; del.type = 'button'; del.textContent = 'O‘chirish';
      del.addEventListener('click', async () => {
        if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Rostdan o‘chirilsinmi?'; return; }
        del.disabled = true;
        try { await call('DELETE', '/tilaklar/' + encodeURIComponent(w.id)); refresh(); }
        catch (e) { del.disabled = false; del.textContent = 'Xato: ' + e.message; }
      });
      li.append(box, del);
      return li;
    });
    ul.replaceChildren(...items);
    $('wempty').hidden = items.length > 0;
  }

  async function refresh() {
    try {
      render(await call('GET', '/admin'));
      $('login').hidden = true; $('panel').hidden = false;
    } catch (e) {
      $('login').hidden = false; $('panel').hidden = true;
      $('lmsg').textContent = e.status === 401 ? 'Kalit noto‘g‘ri.' : e.status === 404 ? 'Serverda ADMIN_KEY o‘rnatilmagan.' : 'Xato: ' + e.message;
    }
  }

  $('lf').addEventListener('submit', e => {
    e.preventDefault();
    key = $('key').value.trim();
    try { sessionStorage.setItem('tk_admin', key); } catch (err) {}
    $('lmsg').textContent = 'Tekshirilmoqda…';
    refresh();
  });
  $('out').addEventListener('click', () => {
    key = ''; try { sessionStorage.removeItem('tk_admin'); } catch (e) {}
    $('panel').hidden = true; $('login').hidden = false; $('key').value = ''; $('lmsg').textContent = '';
  });

  // MP3 yuklash (yuklanish jarayoni ko‘rinadi)
  $('mfile').addEventListener('change', () => {
    const f = $('mfile').files[0];
    $('mfile').value = '';
    if (!f) return;
    if (f.size > 30 * 1024 * 1024) { $('mmsg').textContent = 'Fayl juda katta: 30 MB gacha bo‘lishi kerak.'; return; }
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', '/api/admin/musiqa');
    xhr.setRequestHeader('x-admin-key', key);
    xhr.setRequestHeader('Content-Type', 'audio/mpeg');
    $('mbar').hidden = false; $('mprog').style.width = '0';
    $('mmsg').textContent = `Yuklanmoqda: ${f.name}`;
    xhr.upload.onprogress = e => { if (e.lengthComputable) $('mprog').style.width = (e.loaded / e.total * 100).toFixed(0) + '%'; };
    xhr.onload = () => {
      let d = {}; try { d = JSON.parse(xhr.responseText); } catch (e) {}
      $('mbar').hidden = true;
      if (xhr.status === 200) { $('mmsg').textContent = 'Musiqa yuklandi!'; showMusic(d.music); }
      else $('mmsg').textContent = 'Xato: ' + (d.error || xhr.status);
    };
    xhr.onerror = () => { $('mbar').hidden = true; $('mmsg').textContent = 'Tarmoq xatosi, qayta urinib ko‘ring.'; };
    xhr.send(f);
  });
  $('mdel').addEventListener('click', async () => {
    const b = $('mdel');
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Rostdan o‘chirilsinmi?'; return; }
    b.dataset.sure = ''; b.textContent = 'Musiqani o‘chirish';
    try { const d = await call('DELETE', '/admin/musiqa'); showMusic(d.music); $('mmsg').textContent = 'Musiqa o‘chirildi.'; }
    catch (e) { $('mmsg').textContent = 'Xato: ' + e.message; }
  });

  if (key) refresh();
})();
