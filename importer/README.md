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
