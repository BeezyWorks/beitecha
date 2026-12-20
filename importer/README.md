# Bulletin importer

Reads the Young Israel of St. Louis PDF bulletin. No AI: it reads by position on the page (`layout.ts`) and by the
bulletin's own headings and labels (`parse.ts`), then compares with the shul's schedule and dry-runs each change
through the engine's operations (`plan.ts`).

Real bulletins hold people's names: keep them out of the repo.

A sponsorship is parted into who and why (`sponsor.ts`) at the first words that open a dedication ("to commemorate",
"in honor of", "upon"). A line it can't part safely, goes up as written.
Two sponsors of one thing ("…, and by the Levys") go up as two sponsorships, each with its own dedication.

## Dry run

```
pnpm --filter ./importer dry-run /path/to/bulletin.pdf [shul-slug] [--json]
```

Lists what it would change, including yahrzeits, refuah names and times that differ. Writes nothing.

## On the Pi

A container on roburt (`~/beitecha-bulletin`) checks Gmail every 10 minutes for the week's bulletin (the PDF named
`*announce*.pdf` from `BULLETIN_FROM`), publishes its sponsorships and announcements, cancels what it says won't happen ("Pre-Mincha Shiur …… no shiur
this week", matched by name to that day's event), and mails a summary. A
corrected bulletin updates what the importer itself wrote; a sponsorship or notice someone else entered or edited is
left alone and reported. Mail that arrived before it was first started is ignored.

```
pnpm --filter ./importer deploy:pi          # build and (re)start; settings and memory on the Pi are kept
ssh pi@roburt 'cd beitecha-bulletin && docker compose logs --tail 20'
ssh pi@roburt 'cd beitecha-bulletin && docker compose run --rm bulletin node service.mjs --check'   # changes nothing
```

Settings:

- Gmail, for reading and for the summary: the app password in `~/.config/pihole-audit/smtp.env`, shared with the
  Pi-hole audit.
- `~/beitecha-bulletin/bulletin.env`: `BULLETIN_FROM` (only these senders can publish) and `BULLETIN_API_KEY`.
- The key: Beitecha > Connect > Create API key, with Sponsorships and Notices "Right away", Shiurim and programs (and
  Minyanim, for a cancelled minyan) for the cancellations (without them, they are listed under "Not added"), 365 days.
  Then `ssh -t pi@roburt beitecha-bulletin/set-key.sh`. Revoking it stops the importer; it expires after a year.
