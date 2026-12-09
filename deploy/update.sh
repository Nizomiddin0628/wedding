#!/usr/bin/env bash
# GitHub'da yangi o‘zgarish bo‘lsa, saytni yangilaydi.
# systemd timer (taklifnoma-update.timer) uni har 2 daqiqada chaqiradi.
# Qo‘lda:  bash /opt/taklifnoma/deploy/update.sh --force

main() {
  set -euo pipefail
  cd "${APP_DIR:-/opt/taklifnoma}"

  exec 9>/tmp/taklifnoma-update.lock
  flock -n 9 || exit 0

  git fetch -q origin main
  local cur new
  cur="$(git rev-parse HEAD)"
  new="$(git rev-parse origin/main)"
  if [ "$cur" = "$new" ] && [ "${1:-}" != "--force" ]; then exit 0; fi

  echo "Yangilanmoqda: ${cur:0:7} -> ${new:0:7}"
  git merge -q --ff-only origin/main
  docker compose up -d --build
  docker image prune -f >/dev/null
  echo "Tayyor."
}

main "$@"; exit $?
