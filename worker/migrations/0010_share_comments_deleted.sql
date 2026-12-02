-- A comment its owner deleted, kept only for as long as Undo lasts (UNDO_MS), so Undo can put it
-- back as it was: the same words, name, spot, link, time and writer (`viewer_hash`, which the
-- owner never sees). Delete takes the comment out of share_comments at once; the Worker's hourly
-- trigger clears the copies older than that. Nothing else reads this table.
CREATE TABLE share_comments_deleted (
  id TEXT PRIMARY KEY,
  link_id TEXT NOT NULL REFERENCES share_links(token_hash) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  floor TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  text TEXT NOT NULL,
  name TEXT,
  created INTEGER NOT NULL,
  resolved INTEGER,
  viewer_hash TEXT NOT NULL,
  deleted INTEGER NOT NULL
);
CREATE INDEX share_comments_deleted_when ON share_comments_deleted(deleted);
