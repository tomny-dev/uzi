#!/usr/bin/env bash
set -euo pipefail
npm ci --prefix scripts/layout-check --ignore-scripts --legacy-peer-deps --no-fund --no-audit
scripts/layout-check/node_modules/.bin/playwright install --with-deps --only-shell chromium
node scripts/layout-check/check.mjs
