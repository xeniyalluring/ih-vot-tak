-- Run on staging after a verified encrypted backup. SQL never receives encryption keys.
BEGIN;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret_migration text;
ALTER TABLE mfa_reissues ADD COLUMN IF NOT EXISTS secret_migration text;
COMMIT;
-- Preflight (counts only, never display raw secrets):
SELECT count(*) FILTER (WHERE mfa_secret IS NOT NULL AND mfa_secret NOT LIKE 'v%:%') AS plaintext_users,
       count(*) FILTER (WHERE mfa_secret LIKE 'v%:%') AS encrypted_users FROM users;
SELECT count(*) FILTER (WHERE secret NOT LIKE 'v%:%') AS plaintext_pending FROM mfa_reissues;
-- After app-side encryption and verification, drop staging columns in separate approved change:
-- ALTER TABLE users DROP COLUMN mfa_secret_migration;
-- ALTER TABLE mfa_reissues DROP COLUMN secret_migration;
