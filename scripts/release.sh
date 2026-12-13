#!/usr/bin/env bash
set -euo pipefail
export SITE_MODE=production SITE_ORIGIN=https://elenium-beauty.ru BASE_PATH=/
npm run build
npm test
node scripts/consent.test.mjs
file=ELENIUM_REG_RU_PRODUCTION.zip
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
test -s dist/.htaccess && test -s dist/index.html || exit 1
find dist -type d -exec chmod 755 {} +
find dist -type f -exec chmod 644 {} +
(cd dist && zip -q -X -r "$work/$file" .)
unzip -q "$work/$file" -d "$work/check"
diff -qr dist "$work/check"
mv "$work/$file" release/
(cd release && sha256sum "$file" > "$file.sha256" && sha256sum -c "$file.sha256")
