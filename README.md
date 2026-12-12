# Ulug‘bek & Zarnigor — Nikoh to‘yi taklifnomasi

Onlayn to‘y taklifnomasi sayti. Tungi osmon uslubida (to‘q ko‘k va oltin rang), uchib yurgan kapalaklar bilan bezatilgan.

**Saytda nimalar bor:**
- **Ochilish ekrani**: mehmon muhrni suradi, muhr sinib oltin uchqunlar sochiladi, ikki eshik ochilib taklifnoma chiqadi; musiqa birinchi teginishda boshlanadi va sahifa sekin o‘zi aylanadi
- Kelin-kuyov rasmlari, to‘yxona, vaqt va manzil, "Xaritada ochish" tugmasi
- **Sana**: katta sana, orqaga sanoq (kun, soat, daqiqa, soniya), kalendar va "Kalendarga qo‘shish" tugmasi
- **Fotoalbom**: aylanadigan rasmlar karuseli
- **"Albatta boraman!"** tugmasi: mehmon tasdiqlaydi, nechta mehmon tasdiqlagani ko‘rinib turadi
- **Tilaklar**: mehmonlar ism va tilak qoldiradi, tilaklar karuselda va ro‘yxatda ko‘rinadi
- **Ulashish** tugmasi va taklifnoma necha marta ko‘rilgani
- **Boshqaruv sahifasi** (`/admin`): MP3 yuklash, javoblar, ko‘rishlar soni, tilaklarni o‘chirish
- Telegram va boshqa ilovalarda havola rasm va sarlavha bilan chiqadi (Open Graph)

## Sana va musiqa

- **To‘y sanasi**: `public/js/config.js` faylidagi `sana: ''` qatoriga yozing, masalan `sana: '2026-12-26'`. Sana yozilmaguncha sanoq va kalendar ko‘rinmaydi.
- **Musiqa**: `http://185.196.215.179:3000/admin` sahifasini oching, admin kalitini kiriting va MP3 faylni tanlang. Fayl faqat serverda saqlanadi, GitHub'ga chiqmaydi. Musiqa mehmon ekranga birinchi marta tekkanda boshlanadi (brauzerlar undan oldin ovoz chiqarishga ruxsat bermaydi). MP3 yuklanmaguncha musiqa tugmasi ko‘rinmaydi.

Texnologiya: Node.js + Express. Ma'lumotlar `data/db.json` faylida saqlanadi, Docker'da esa alohida volume'da turadi.

---

## Kompyuterda ishga tushirish

```bash
npm install
npm start          # http://localhost:3000
npm test           # tezkor tekshiruv
```

## Serverga o‘rnatish (bitta buyruq)

Server: **185.196.215.179** (Ubuntu yoki Debian, `root`).

1. Kompyuteringizda **PowerShell** (Windows) yoki **Terminal** (Mac/Linux) oching va serverga kiring:
   ```bash
   ssh root@185.196.215.179
   ```
   "Are you sure…" deb so‘rasa `yes` deb yozing, keyin parolni kiriting. Parol yozilayotganda ekranda ko‘rinmaydi, bu odatiy holat.
2. Serverga kirgach, quyidagi qatorni qo‘ying va Enter bosing:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/Nizomiddin0628/wedding/main/deploy/setup.sh | bash
   ```

Skript Docker'ni o‘rnatadi, saytni ishga tushiradi va oxirida sayt manzilini hamda admin kalitini chiqarib beradi. Sayt **http://185.196.215.179** manzilida ochiladi. Agar 80-port band bo‘lsa, `:3000` portida ishlaydi.

Skriptni qayta ishga tushirsa ham bo‘ladi: sozlamalar, javoblar va tilaklar saqlanib qoladi.

### Avtomatik yangilanish

Server har 2 daqiqada GitHub'ni tekshiradi. `main` branch'iga yangi o‘zgarish push qilinsa, sayt o‘zi yangilanadi. GitHub Secrets yoki SSH kalit kerak emas. GitHub Actions faqat testlarni ishlatadi.

```bash
bash /opt/taklifnoma/deploy/update.sh --force          # darhol yangilash
systemctl list-timers taklifnoma-update.timer          # taymer holati
docker compose -f /opt/taklifnoma/docker-compose.yml logs -f   # jurnal
```

### Domen va HTTPS (ixtiyoriy)

1. Domeningizning A yozuvini `185.196.215.179` ga yo‘naltiring.
2. `/opt/taklifnoma/.env` faylida `APP_BIND=127.0.0.1`, `APP_PORT=3000` va `SITE_URL=https://domeningiz.uz` qiling, keyin `cd /opt/taklifnoma && docker compose up -d` buyrug‘ini bering.
3. `deploy/nginx.conf` namunasini nginx'ga qo‘shing va `certbot` bilan bepul SSL oling. Buyruqlar fayl ichida yozilgan.

## Tilaklarni boshqarish (admin)

`.env` faylidagi `ADMIN_KEY` bilan ishlaydi:

```bash
# Barcha tilaklar va tasdiqlaganlar soni
curl -H "x-admin-key: KALIT" http://185.196.215.179/api/admin

# Tilakni o‘chirish (id yuqoridagi ro‘yxatda bor)
curl -X DELETE -H "x-admin-key: KALIT" http://185.196.215.179/api/tilaklar/ID
```

## Matn va rasmlarni o‘zgartirish

- Ismlar, to‘yxona, vaqt, manzil va taklif matni: `public/index.html`
- Rasmlar: `public/images/` (`juftlik.jpg` — bosh rasm, `kuyov.jpg`, `kelin.jpg`)
- Ranglar va shriftlar: `public/css/style.css`
- Sana va vaqt: `public/js/config.js`
- Qo‘shiq (MP3): `/admin` sahifasi orqali

O‘zgartirib, push qilsangiz, sayt serverda o‘zi yangilanadi.

## Ma'lumotlarning zaxira nusxasi

```bash
docker cp taklifnoma:/app/data/db.json ./db-zaxira.json
docker cp taklifnoma:/app/data/musiqa.mp3 ./musiqa-zaxira.mp3
```
