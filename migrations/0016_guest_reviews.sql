CREATE TABLE IF NOT EXISTS guest_reviews (
 id TEXT PRIMARY KEY,
 request_key TEXT NOT NULL UNIQUE,
 fingerprint TEXT NOT NULL,
 name TEXT NOT NULL,
 display_name TEXT NOT NULL,
 email TEXT NOT NULL,
 phone TEXT NOT NULL,
 stay_month TEXT NOT NULL DEFAULT '',
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 10),
 experience TEXT NOT NULL,
 improvement TEXT NOT NULL DEFAULT '',
 publication_consent INTEGER NOT NULL DEFAULT 0 CHECK(publication_consent IN (0,1)),
 consent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','archived')),
 photo_mime TEXT,
 photo_payload TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 published_at TEXT,
 moderated_at TEXT,
 moderated_by TEXT REFERENCES users(id),
 moderation_note TEXT NOT NULL DEFAULT '',
 version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS guest_reviews_status ON guest_reviews(status,created_at DESC);
CREATE TABLE IF NOT EXISTS guest_review_limits (key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires_at INTEGER NOT NULL);
