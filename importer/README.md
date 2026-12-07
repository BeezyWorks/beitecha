# Bulletin importer

Reads the Young Israel of St. Louis PDF bulletin and lists what it would change in Beitecha. No AI, and so far no
writing: it is a dry run.

```
pnpm --filter ./importer dry-run /path/to/bulletin.pdf [shul-slug] [--json]
```

It reads by position on the page (`layout.ts`) and by the bulletin's own headings and labels (`parse.ts`), then
compares with the shul's public schedule and dry-runs each change through the engine's operations (`plan.ts`).
Times are never written, only compared.

Real bulletins hold people's names: keep them out of the repo.
