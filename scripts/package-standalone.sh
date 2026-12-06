#!/usr/bin/env bash
# Prépare le paquet déployé sur App Service : build standalone de Next.js + fichiers statiques, zippé.
#   scripts/package-standalone.sh [sortie.zip]   (par défaut : app.zip à la racine)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/app.zip}"
SA="apps/web/.next/standalone"
[ -f "$SA/apps/web/server.js" ] || { echo "Build standalone absent : lancez d'abord \`npx next build\` dans apps/web" >&2; exit 1; }
rm -rf "$SA/apps/web/.next/static" "$SA/apps/web/public"
cp -r apps/web/.next/static "$SA/apps/web/.next/static"
[ -d apps/web/public ] && cp -r apps/web/public "$SA/apps/web/public"
# Migrations Prisma embarquées pour pouvoir les rejouer depuis le paquet si besoin.
mkdir -p "$SA/packages/db/prisma" && cp -r packages/db/prisma/migrations "$SA/packages/db/prisma/"
rm -f "$OUT"
(cd "$SA" && zip -qr "$OUT" .)
echo "Paquet : $OUT ($(du -h "$OUT" | cut -f1))"
