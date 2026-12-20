import { SKILL_FILES } from './files.generated'

/** The REST API guide (API.md) with one shul's own URLs filled in. Served by the MCP and put in the skill's zip. */
export const apiGuide = (apiBase: string, slug: string) =>
  SKILL_FILES['API.md'].replaceAll(
    'https://beitecha.baderech.app/v1/shuls/YOUR-SHUL',
    `${apiBase.replace(/\/$/, '')}/v1/shuls/${encodeURIComponent(slug)}`,
  )
