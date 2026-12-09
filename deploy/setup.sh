#!/usr/bin/env bash
# Taklifnoma saytini serverga bitta buyruq bilan o‘rnatadi (Ubuntu / Debian, root).
#
#   curl -fsSL https://raw.githubusercontent.com/Nizomiddin0628/wedding/main/deploy/setup.sh | bash
#
# Nima qiladi: Docker'ni o‘rnatadi, loyihani GitHub'dan yuklaydi, .env yaratadi, saytni ishga tushiradi
# va GitHub'dagi har bir yangi o‘zgarishni 2 daqiqa ichida avtomatik oladigan qilib sozlaydi.
# Qayta ishga tushirsa ham bo‘ladi: bor sozlamalar va ma'lumotlar saqlanib qoladi.

main() {
  set -euo pipefail

  local REPO_URL="${REPO_URL:-https://github.com/Nizomiddin0628/wedding.git}"
  local APP_DIR="${APP_DIR:-/opt/taklifnoma}"
  local SERVER_IP="${SERVER_IP:-185.196.215.179}"

  say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
  die() { printf '\n\033[1;31mXato: %s\033[0m\n' "$*" >&2; exit 1; }

  [ "$(id -u)" -eq 0 ] || die "Skriptni root foydalanuvchisi bilan ishga tushiring."
  command -v apt-get >/dev/null 2>&1 || die "Bu skript Ubuntu yoki Debian uchun yozilgan."

  say "Kerakli dasturlar o‘rnatilmoqda (git, curl)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq git curl ca-certificates openssl iproute2 >/dev/null

  if ! command -v docker >/dev/null 2>&1; then
    say "Docker o‘rnatilmoqda (bir necha daqiqa ketadi)"
    curl -fsSL https://get.docker.com | sh
  fi
  systemctl enable --now docker >/dev/null 2>&1 || true
  docker compose version >/dev/null 2>&1 || die "'docker compose' topilmadi."

  if [ -d "$APP_DIR/.git" ]; then
    say "Loyiha yangilanmoqda"
    git -C "$APP_DIR" pull -q --ff-only
  else
    say "Loyiha GitHub'dan yuklab olinmoqda"
    mkdir -p "$(dirname "$APP_DIR")"
    git clone -q "$REPO_URL" "$APP_DIR"
  fi
  cd "$APP_DIR"

  if [ ! -f .env ]; then
    say "Sozlamalar (.env) yaratilmoqda"
    local port=80
    if ss -ltnH '( sport = :80 )' 2>/dev/null | grep -q .; then
      port=3000
      echo "80-port band ekan, sayt 3000-portda ishlaydi."
    fi
    local site="http://$SERVER_IP"
    [ "$port" = 80 ] || site="http://$SERVER_IP:$port"
    umask 077
    cat > .env <<EOF
ADMIN_KEY=$(openssl rand -hex 16)
SITE_URL=$site
APP_BIND=0.0.0.0
APP_PORT=$port
EOF
  fi
  set -a; . ./.env; set +a

  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
    ufw allow "${APP_PORT}/tcp" >/dev/null || true
  fi

  say "Sayt ishga tushirilmoqda"
  docker compose up -d --build

  say "Avtomatik yangilanish sozlanmoqda"
  cat > /etc/systemd/system/taklifnoma-update.service <<EOF
[Unit]
Description=Taklifnoma: GitHub'dagi yangilanishlarni olish
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
Environment=APP_DIR=$APP_DIR
ExecStart=/bin/bash $APP_DIR/deploy/update.sh
EOF
  cat > /etc/systemd/system/taklifnoma-update.timer <<EOF
[Unit]
Description=Taklifnoma: har 2 daqiqada yangilanishni tekshirish

[Timer]
OnBootSec=1min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now taklifnoma-update.timer >/dev/null

  say "Sayt tekshirilmoqda"
  local ok=0
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null 2>&1; then ok=1; break; fi
    sleep 2
  done
  [ "$ok" = 1 ] || die "Sayt javob bermadi. Jurnalni ko‘ring: docker compose -f $APP_DIR/docker-compose.yml logs"

  printf '\n\033[1;32m✓ Tayyor! Sayt ishlayapti:\033[0m  %s\n\n' "$SITE_URL"
  printf 'Admin kaliti (tilaklarni ko‘rish/o‘chirish uchun): %s\n' "$ADMIN_KEY"
  printf 'Kalit %s/.env faylida saqlangan.\n\n' "$APP_DIR"
  printf 'GitHub'"'"'ga yuklangan har bir o‘zgarish 2 daqiqa ichida saytga o‘zi tushadi.\n'
  printf 'Darhol yangilash:   bash %s/deploy/update.sh --force\n' "$APP_DIR"
  printf 'Jurnal:             docker compose -f %s/docker-compose.yml logs -f\n\n' "$APP_DIR"
}

main "$@"; exit $?
