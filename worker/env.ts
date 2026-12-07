export interface Env {
  DB: D1Database
  /** Static assets (the exported Expo web app). */
  ASSETS: Fetcher
  /** Service binding to the accounts Worker (auth.baderech.app). Absent in plain local dev. */
  AUTH?: Fetcher
  /** Accounts origin, used when there is no service binding. */
  AUTH_URL: string
  /** This site's origin, for invite links and ICS UIDs. */
  PUBLIC_URL: string
  /** Per-IP limit on the public reads (feed, directory, ICS). Absent in plain local dev. */
  PUBLIC_LIMIT?: RateLimit
  /** "off" stops every write through `/v1` on every shul (the kill switch). */
  V1_WRITES?: string
  /** The bulletin importer (`bulletin.ts`): secrets `IMPORT_ADDRESS` and `IMPORT_REPORT_TO`; off without them. */
  IMPORT_ADDRESS?: string
  IMPORT_REPORT_TO?: string
  IMPORT_FROM?: string
  IMPORT_SHUL?: string
  REPORT?: SendEmail
  /** Local dev only (`.dev.vars`): "1" accepts `Bearer dev-<name>` as user `dev-<name>`
   * and allows the Expo dev server's origin. Never set in production. */
  DEV_AUTH?: string
}
