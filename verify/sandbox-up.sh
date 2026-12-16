#!/usr/bin/env bash
# Bring up the fast preview loop inside a Vercel Sandbox (Ubuntu image), for sessions
# that have no browser of their own. Run from the repo root inside the sandbox:
#   bash verify/sandbox-up.sh
# Then after each edit: node verify/preview.mjs / [/other-path]
# Measured 16 Dec 2026: install 5s, browser 11s, system libraries 23s, server 0.7s,
# edit to phone + desktop screenshots 2.4s.
set -euo pipefail
npm install --silent
npm --prefix verify install --silent
npx --prefix verify playwright-core install chromium
if ! node -e "require('./verify/node_modules/playwright-core').chromium.launch({args:['--no-sandbox']}).then(b=>b.close())" 2>/dev/null; then
  sudo ./verify/node_modules/.bin/playwright-core install-deps chromium
fi
node verify/serve.mjs up
node verify/preview.mjs /
