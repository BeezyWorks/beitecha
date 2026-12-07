#!/bin/sh
# Puts the Beitecha API key into bulletin.env without showing it or leaving it in the shell's history.
cd "$(dirname "$0")" || exit 1
printf 'Paste the Bulletin import API key, then press Enter: '
stty -echo
read -r key
stty echo
echo
case "$key" in bk_sec_*) ;; *) echo 'That does not look like a Beitecha key (bk_sec_…).'; exit 1 ;; esac
grep -v '^BULLETIN_API_KEY=' bulletin.env > bulletin.env.new
echo "BULLETIN_API_KEY=$key" >> bulletin.env.new
chmod 600 bulletin.env.new && mv bulletin.env.new bulletin.env
docker compose up -d
echo 'Saved. The importer is running.'
