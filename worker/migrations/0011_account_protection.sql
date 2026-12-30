-- Checking it's really the owner before the account's ways in change (worker/src/fresh.ts).
-- When this session last signed in or was checked again (ms): a new recovery code, a passkey added
-- or removed, a change to the email and deleting the account need it within ten minutes. NULL: not
-- known (a session from before this, or a desktop app's, which does these on the website).
ALTER TABLE sessions ADD COLUMN verified INTEGER;

-- Sign-in codes asked for by a browser that gives back the random id it was handed
-- (worker/src/emailAuth.ts). One row an ask, whether or not an account has the address (user_id is
-- NULL when none does), so nothing about the two differs. Wrong tries count on the row, so someone
-- else's, who doesn't have the id, don't use up the owner's. Only hashes are kept: of the id, of
-- the address (`who`, as rate_limits' keys have it) and of the code. Ten minutes, single use; rows
-- that ran out go as new ones are made and hourly. Copies of the app that send no id keep using
-- email_codes.
CREATE TABLE email_asks (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  who TEXT NOT NULL,
  hash TEXT NOT NULL,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX email_asks_user ON email_asks(user_id);
CREATE INDEX email_asks_expires ON email_asks(expires);
