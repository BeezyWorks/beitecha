#!/bin/sh
# Builds the importer into one file and starts it on the Pi. Its settings (bulletin.env) stay on the Pi.
set -e
cd "$(dirname "$0")"
host=${1:-pi@roburt}
pnpm exec esbuild src/service.ts --bundle --platform=node --format=esm --target=node22 \
  --outfile=dist/service.mjs --external:@napi-rs/canvas --log-level=warning \
  --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
ssh "$host" 'mkdir -p beitecha-bulletin/data && touch beitecha-bulletin/bulletin.env && chmod 600 beitecha-bulletin/bulletin.env && sudo chown 1000:1000 beitecha-bulletin/data'
scp -q dist/service.mjs deploy/Dockerfile deploy/compose.yaml deploy/set-key.sh "$host":beitecha-bulletin/
ssh "$host" 'cd beitecha-bulletin && docker compose up -d --build'
