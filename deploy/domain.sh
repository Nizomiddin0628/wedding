#!/usr/bin/env bash
# Taklifnomani domen bilan ochiladigan qiladi: Caddy yoki nginx orqali + bepul HTTPS.
#
#   curl -fsSL https://raw.githubusercontent.com/Nizomiddin0628/wedding/main/deploy/domain.sh | bash -s DOMEN [SUBDOMEN ...]
#
# Masalan:
#   ... | bash -s ulugbek-zarnigor.uz ulugbek zarnigor
# Natija:
#   https://ulugbek-zarnigor.uz        — tomonni tanlash sahifasi
#   https://ulugbek-zarnigor.uz/kuyov  — kuyov tomoni
#   https://ulugbek-zarnigor.uz/kelin  — kelin tomoni
#   (www va qo‘shimcha subdomenlar asosiy domenga yo‘naltiriladi)
#
# Avval domen DNS'ida shu nomlar uchun A yozuvi server IP manziliga qo‘yilgan bo‘lishi kerak.
# Qayta ishga tushirsa ham bo‘ladi. Serverdagi boshqa saytlarga tegmaydi.

main() {
  set -euo pipefail

  local DOMAIN="${1:-}"; shift || true
  local SUBS=("$@")
  local APP_DIR="${APP_DIR:-/opt/taklifnoma}"

  say()  { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
  ok()   { printf '  \033[1;32m✓\033[0m %s\n' "$*"; }
  warn() { printf '  \033[1;31m!\033[0m %s\n' "$*"; }
  die()  { printf '\n\033[1;31mXato: %s\033[0m\n' "$*" >&2; exit 1; }

  [ "$(id -u)" -eq 0 ] || die "Skriptni root foydalanuvchisi bilan ishga tushiring."
  [ -n "$DOMAIN" ] || die "Domenni yozing, masalan:  bash -s ulugbek-zarnigor.uz ulugbek zarnigor"
  DOMAIN="$(printf '%s' "$DOMAIN" | tr 'A-Z' 'a-z')"
  [[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "Domen noto‘g‘ri: $DOMAIN"
  [ -f "$APP_DIR/.env" ] || die "Taklifnoma $APP_DIR da topilmadi. Avval setup.sh ni ishga tushiring."
  command -v apt-get >/dev/null 2>&1 || die "Bu skript Ubuntu yoki Debian uchun yozilgan."

  set -a; . "$APP_DIR/.env"; set +a
  local PORT="${APP_PORT:-3000}"
  curl -fsS --max-time 5 "http://127.0.0.1:${PORT}/api/health" >/dev/null || die "Taklifnoma 127.0.0.1:${PORT} da javob bermayapti."

  # ---- Caddy: domen uchun alohida blok (boshqa saytlarga tegmaydi) ----
  setup_caddy() {
    systemctl is-active --quiet caddy 2>/dev/null || die "Caddy systemd xizmati sifatida topilmadi (ehtimol Docker ichida). Natijani yuboring."
    local CF
    CF="$(systemctl show -p ExecStart --value caddy 2>/dev/null | grep -o -- '--config [^ ;]*' | awk '{print $2}' | head -1)"
    CF="${CF:-/etc/caddy/Caddyfile}"
    [ -f "$CF" ] || die "Caddyfile topilmadi: $CF"
    command -v caddy >/dev/null 2>&1 || die "caddy buyrug‘i topilmadi."
    say "Caddy sozlanmoqda: $CF"
    local BAK="$CF.bak-$(date +%Y%m%d%H%M%S)" TMP
    cp -a "$CF" "$BAK"; ok "Zaxira nusxa: $BAK"
    TMP="$(dirname "$CF")/.taklifnoma-$$.Caddyfile"
    awk -v b="# taklifnoma-begin $DOMAIN" -v e="# taklifnoma-end $DOMAIN" '$0==b{skip=1} !skip{print} $0==e{skip=0}' "$CF" > "$TMP"
    {
      echo ""
      echo "# taklifnoma-begin $DOMAIN"
      local first=1 n line=""
      for n in "${OKN[@]}"; do if [ $first = 1 ]; then line="$n"; first=0; else line="$line, $n"; fi; done
      echo "$line {"
      echo "	request_body {"
      echo "		max_size 32MB"
      echo "	}"
      echo "	reverse_proxy 127.0.0.1:$PORT"
      echo "}"
      echo "# taklifnoma-end $DOMAIN"
    } >> "$TMP"
    if ! caddy validate --config "$TMP" --adapter caddyfile > "$TMP.log" 2>&1; then
      tail -8 "$TMP.log"; rm -f "$TMP" "$TMP.log"
      die "Caddy sozlamasi tekshiruvdan o‘tmadi — hech narsa o‘zgartirilmadi."
    fi
    rm -f "$TMP.log"
    cat "$TMP" > "$CF"; rm -f "$TMP"
    systemctl reload caddy
    ok "Caddy yangilandi. HTTPS sertifikatini Caddy o‘zi oladi."
  }

  # ---- Yakun: sayt manzili, tekshiruv ----
  finish() {
    local SCHEME="$1"
    say "Sayt manzili sozlanmoqda"
    if grep -q '^SITE_URL=' "$APP_DIR/.env"; then sed -i "s#^SITE_URL=.*#SITE_URL=$SCHEME://$DOMAIN#" "$APP_DIR/.env"
    else echo "SITE_URL=$SCHEME://$DOMAIN" >> "$APP_DIR/.env"; fi
    (cd "$APP_DIR" && docker compose up -d --force-recreate >/dev/null)
    say "Tekshirilmoqda"
    local i code=000
    for i in $(seq 1 20); do
      code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "$SCHEME://$DOMAIN/api/health" || true)"
      [ "$code" = 200 ] && break
      sleep 3
    done
    if [ "$code" = 200 ]; then ok "$SCHEME://$DOMAIN ishlayapti"; else warn "$SCHEME://$DOMAIN hali javob bermadi (kod: $code). Sertifikat olinishi 1–2 daqiqa olishi mumkin."; fi
    printf '\n\033[1;32m✓ Tayyor!\033[0m\n'
    printf '  Asosiy:      %s://%s\n' "$SCHEME" "$DOMAIN"
    printf '  Kuyov tomoni: %s://%s/kuyov\n' "$SCHEME" "$DOMAIN"
    printf '  Kelin tomoni: %s://%s/kelin\n' "$SCHEME" "$DOMAIN"
    printf '  Boshqaruv:   %s://%s/admin\n\n' "$SCHEME" "$DOMAIN"
  }

  # ---- 1. DNS ----
  local IP
  IP="$(curl -fsS -4 --max-time 6 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
  say "DNS tekshirilmoqda (server IP: $IP)"
  local NAMES=("$DOMAIN" "www.$DOMAIN") OKN=() n r s
  for s in "${SUBS[@]}"; do
    s="$(printf '%s' "$s" | tr 'A-Z' 'a-z')"
    [[ "$s" =~ ^[a-z0-9-]+$ ]] && NAMES+=("$s.$DOMAIN")
  done
  for n in "${NAMES[@]}"; do
    r="$(getent ahostsv4 "$n" 2>/dev/null | awk 'NR==1{print $1}')" || true
    if [ "$r" = "$IP" ]; then ok "$n → $r"; OKN+=("$n")
    else warn "$n → ${r:-topilmadi} (bo‘lishi kerak: $IP)"; fi
  done
  [ "${#OKN[@]}" -gt 0 ] || die "Hech bir nom bu serverga yo‘naltirilmagan. DNS'da A yozuvlarini qo‘shing, 5–30 daqiqa kutib, qayta ishga tushiring."

  # ---- 2. nginx ----
  say "80-port tekshirilmoqda"
  local OWNER
  OWNER="$(ss -ltnpH '( sport = :80 )' 2>/dev/null | grep -o 'users:(("[^"]*' | head -1 | sed 's/users:(("//')" || true
  echo "  80-portda: ${OWNER:-hech narsa yo‘q}"
  case "$OWNER" in
    ""|nginx) ;;
    caddy) setup_caddy; finish https; return 0;;
    docker-proxy) die "80-portni boshqa Docker konteyner egallagan (docker ps bilan ko‘ring). Uni avtomatik o‘zgartirmayman — natijani yuboring.";;
    *) die "80-portni '$OWNER' dasturi egallagan. Uni avtomatik o‘zgartirmayman — natijani yuboring.";;
  esac
  export DEBIAN_FRONTEND=noninteractive
  if ! command -v nginx >/dev/null 2>&1; then
    say "nginx o‘rnatilmoqda"
    apt-get update -qq && apt-get install -y -qq nginx >/dev/null
  fi

  local CONF
  if [ -d /etc/nginx/sites-available ]; then CONF="/etc/nginx/sites-available/taklifnoma-$DOMAIN"
  else CONF="/etc/nginx/conf.d/taklifnoma-$DOMAIN.conf"; fi
  say "nginx sozlanmoqda: $CONF"
  cat > "$CONF" <<EOF
# Taklifnoma — $DOMAIN (deploy/domain.sh yaratgan)
server {
    listen 80;
    listen [::]:80;
    server_name ${OKN[*]};

    client_max_body_size 32m;   # rasm va musiqa yuklash uchun

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  [ -d /etc/nginx/sites-enabled ] && ln -sf "$CONF" "/etc/nginx/sites-enabled/taklifnoma-$DOMAIN"
  nginx -t 2>&1 | tail -2
  systemctl enable --now nginx >/dev/null 2>&1 || true
  systemctl reload nginx
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then ufw allow 'Nginx Full' >/dev/null || true; fi

  # ---- 3. HTTPS ----
  say "Bepul HTTPS sertifikati olinmoqda"
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null
  local ARGS=() SCHEME=http
  for n in "${OKN[@]}"; do ARGS+=(-d "$n"); done
  if certbot --nginx --non-interactive --agree-tos --register-unsafely-without-email --redirect --keep-until-expiring --expand "${ARGS[@]}"; then
    SCHEME=https; ok "HTTPS yoqildi (sertifikat o‘zi yangilanib turadi)"
  else
    warn "HTTPS olinmadi — sayt hozircha http orqali ishlaydi. Keyinroq skriptni qayta ishga tushiring."
  fi

  finish "$SCHEME"
}

main "$@"; exit $?
