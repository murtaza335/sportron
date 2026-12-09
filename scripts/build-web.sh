#!/usr/bin/env bash
# Build the web bundle with the marketing landing page at "/" and the app shell at "/app".
# Usage: bash scripts/build-web.sh   (then: vercel ./dist --prod)
set -euo pipefail
cd "$(dirname "$0")/.."

npx expo export -p web

# Expo's "/" prerender is the app shell: move it to /app (cleanUrls serves dist/app.html at /app).
mv dist/index.html dist/app.html
# The landing page becomes the real "/".
cp landing/index.html dist/index.html
# Legal pages: /privacy and /terms (privacy.html is generated from PRIVACY_POLICY.md by scripts/build-legal.py).
cp landing/privacy.html dist/privacy.html
cp landing/terms.html dist/terms.html

cp vercel.json dist/vercel.json
cp "dist/+not-found.html" dist/404.html

echo "OK: dist/index.html = landing, dist/app.html = web app"
