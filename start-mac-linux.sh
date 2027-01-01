#!/bin/sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Installeer eerst Node.js via https://nodejs.org"; exit 1; }
[ -d node_modules ] || npm install || exit 1
npm run build && npm start
