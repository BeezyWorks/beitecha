# Bulletin importer

Reads the Young Israel of St. Louis PDF bulletin. No AI: it reads by position on the page (`layout.ts`) and by the
bulletin's own headings and labels (`parse.ts`), then compares with the shul's schedule and dry-runs each change
through the engine's operations (`plan.ts`).

Real bulletins hold people's names: keep them out of the repo.

## Dry run

```
pnpm --filter ./importer dry-run /path/to/bulletin.pdf [shul-slug] [--json]
```

Lists what it would change, including yahrzeits, refuah names and times that differ. Writes nothing.

## By email

`worker/bulletin.ts` takes the PDF named `*announce*.pdf` from an email, publishes its sponsorships and
announcements, and mails a summary. Sending the same bulletin again changes nothing; a corrected one updates what the
importer itself wrote. A sponsorship or notice someone else entered or edited is left alone and reported.

Setup, once:

1. A Workers Paid plan (reading a PDF takes far more than the free plan's 10 ms of CPU).
2. `wrangler secret put IMPORT_ADDRESS` (a hard-to-guess address at the domain: anyone who knows it can put text on
   the lobby screen) and `wrangler secret put IMPORT_REPORT_TO` (a verified Email Routing destination).
3. Cloudflare > the domain > Email Routing: a rule sending that address to the `beitecha` Worker.
4. Beitecha > Connect > Create API key, named exactly `Bulletin import`: Sponsorships and Notices, "Post right away",
   365 days. The key itself isn't needed; revoking it switches the importer off.
5. In the mailbox that gets the bulletin, add the address for forwarding (Gmail's confirmation is passed on to
   `IMPORT_REPORT_TO`) and filter the list's mail to it.
