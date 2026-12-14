# Ulug‘bek & Zarnigor — Nikoh to‘yi taklifnomasi

Onlayn to‘y taklifnomasi sayti. Tungi osmon uslubida (to‘q ko‘k va oltin rang), uchib yurgan kapalaklar bilan bezatilgan.

**Ikki tomon:** sayt kuyov tomoni va kelin tomoniga bo‘lingan. Har bir tomonning o‘z havolasi bor:

| Sahifa | Kim uchun |
|---|---|
| `/taklifnoma.ulugbek` (yoki `/kuyov`) | Kuyov tomoni mehmonlari |
| `/taklifnoma.zarnigor` (yoki `/kelin`) | Kelin tomoni mehmonlari |
| `/` | Ikkala tomonni tanlash sahifasi |
| `/admin` | Boshqaruv |

Havoladagi nom boshqaruvdagi ismdan avtomatik olinadi (kuyov tomoni: kuyov ismi, kelin tomoni: kelin ismi). Domen ulansa, `ulugbek.domen.uz` va `zarnigor.domen.uz` ham o‘z tomonini ochadi.

Har bir tomonning **o‘z** to‘yxonasi, manzili, sanasi, vaqti, tadbir nomi, taklif matni, rasmlari (bosh rasm, kuyov, kelin, fotoalbom), musiqasi, mehmonlari ("Albatta boraman"), tilaklari va ko‘rishlar soni bor. Bir tomondagi o‘zgarish ikkinchi tomonga ta'sir qilmaydi. Kelin tomonida ismlar kelin ismidan boshlanadi.

**Saytda nimalar bor:**
- **Ochilish ekrani**: mehmon muhrni suradi, muhr sinib oltin uchqunlar sochiladi, ikki eshik ochilib taklifnoma chiqadi; musiqa birinchi teginishda boshlanadi va sahifa sekin o‘zi aylanadi
- Kelin-kuyov rasmlari, to‘yxona, vaqt va manzil, "Xaritada ochish" tugmasi
- **Sana**: katta sana, orqaga sanoq, kalendar va "Kalendarga qo‘shish" tugmasi
- **Fotoalbom** karuseli, **tilaklar** karuseli va ro‘yxati, **ulashish** tugmasi, ko‘rishlar soni
- Telegram va boshqa ilovalarda havola shu tomonning rasmi va sarlavhasi bilan chiqadi

## Boshqaruv (`/admin`)

Uchta havola bor:

| Havola | Kalit | Nimani boshqaradi |
|---|---|---|
| `/admin` | asosiy (`.env` dagi `ADMIN_KEY`) | ikkala tomonni |
| `/admin/<kuyov ismi>` | kuyov tomoni kaliti | faqat kuyov tomonini |
| `/admin/<kelin ismi>` | kelin tomoni kaliti | faqat kelin tomonini |

Tomon kalitlarini asosiy kalit bilan kirib, "Tomonlar kalitlari" bo‘limida o‘zingiz yozib o‘rnatasiz. Kalitlarni bu repoga yozmang: repo ochiq.

Kalitlar:

- **Asosiy kalit** (`.env` dagi `ADMIN_KEY`): ikkala tomonni boshqaradi va tomonlar kalitlarini ko‘radi.
- **Kuyov tomoni kaliti** va **kelin tomoni kaliti**: faqat o‘z tomonini boshqaradi. Ular birinchi ishga tushishda o‘zi yaratiladi. Asosiy kalit bilan kirib, "Tomonlar kalitlari" bo‘limidan ko‘rasiz va har bir oilaga o‘zinikini berasiz. Kerak bo‘lsa, "Yangi kalit" tugmasi bilan almashtirasiz.

Boshqaruvda har bir tomon:
- **To‘y sozlamalari**: ismlar, tadbir (Nikoh to‘yi, Kelin to‘yi, Qiz bazmi…), sana, vaqt, to‘yxona, manzil, xarita havolasi, taklif matni, to‘y egalari
- **Rasmlar**: bosh rasm, kuyov va kelin rasmi, fotoalbom (12 tagacha). Telefondagi rasm yuklashdan oldin o‘zi kichraytiriladi
- **Musiqa**: MP3 yuklash. Fayl faqat serverda saqlanadi, GitHub'ga chiqmaydi. Musiqa mehmon ekranga birinchi marta tekkanda boshlanadi (brauzerlar undan oldin ovoz chiqarishga ruxsat bermaydi). MP3 yuklanmaguncha musiqa tugmasi ko‘rinmaydi
- **Mehmonlar soni**, **ko‘rishlar** va **tilaklar** (keraksizini o‘chirish mumkin)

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

### Domen va HTTPS

1. Domen panelida (masalan, ahost.uz → domen → **DNS xosting**) **A** yozuvlarini server IP manziliga yo‘naltiring: `@`, `www` va kerak bo‘lsa tomonlar uchun subdomenlar (kuyov va kelin ismi bilan, masalan `ulugbek`, `zarnigor`).
2. 5–30 daqiqa kutib, serverda bitta buyruqni bering:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/Nizomiddin0628/wedding/main/deploy/domain.sh | bash -s DOMEN SUBDOMEN1 SUBDOMEN2
   ```
   Skript DNS'ni tekshiradi, serverdagi veb-serverni (Caddy yoki nginx) sozlaydi, bepul HTTPS oladi va saytga domenni yozib qo‘yadi. Serverdagi boshqa saytlarga tegmaydi; Caddy sozlamasining zaxira nusxasini oladi.

Subdomen tomon ismi bilan bir xil bo‘lsa (masalan `ulugbek.domen.uz`), o‘sha tomonning taklifnomasi ochiladi. Asosiy domen tomonni tanlash sahifasini ochadi.

## Dizaynni o‘zgartirish

- Sahifa shabloni: `public/index.html` (matnlar `/admin` dan to‘ldiriladi)
- Ranglar, shriftlar va animatsiyalar: `public/css/style.css`
- Standart rasmlar (tomon o‘z rasmini yuklamaguncha ko‘rinadi): `public/images/`

O‘zgartirib, push qilsangiz, sayt serverda o‘zi yangilanadi.

## Ma'lumotlarning zaxira nusxasi

```bash
docker cp taklifnoma:/app/data ./taklifnoma-zaxira     # db.json + media/ (rasmlar, musiqa)
```
