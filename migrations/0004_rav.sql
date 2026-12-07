-- The link a gabbai sends the rav, and what the rav sent back. One per shul. The token can only leave answers:
-- nothing in the schedule changes until a gabbai applies and saves them.
CREATE TABLE rav_links (
  shul_id TEXT PRIMARY KEY REFERENCES shuls(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  answers TEXT,
  submitted_at INTEGER
);
