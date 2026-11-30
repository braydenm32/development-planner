-- Where a desktop app's sign-in link was asked for, roughly: the country Cloudflare places the
-- request in (two letters, or null). The browser shows it, with when, before the link is approved,
-- so a link someone else started (and sent) looks like what it is.
ALTER TABLE app_links ADD COLUMN country TEXT;
