-- A calendar (ICS) a shul brings its events in from. Kept out of the schedule document, which is public: the address
-- may be a secret one. `state` is what the calendar last said about each event, for merging later changes.
CREATE TABLE calendar_feeds (
  id TEXT PRIMARY KEY,
  shul_id TEXT NOT NULL REFERENCES shuls(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  created_by TEXT NOT NULL,  -- saves made by a sync are recorded as this member's
  created_at INTEGER NOT NULL,
  synced_at INTEGER,         -- last attempt
  error TEXT,                -- why the last attempt failed
  all_day INTEGER NOT NULL DEFAULT 0, -- upcoming all-day events left out
  state TEXT NOT NULL DEFAULT '{}',
  UNIQUE (shul_id, url)
);
