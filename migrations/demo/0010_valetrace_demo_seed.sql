-- Demo database ONLY. Do not apply this to verishipped-db.
-- Confirm the demo project before applying:
--   npx wrangler d1 execute verishipped-demo --remote --command "SELECT p.id, p.user_id, p.name FROM projects p"
-- The statements below attach sample rows to the first project already in the demo database.

INSERT INTO build_log (project_id, source, summary, ci_status, human_reviewed, visible, author)
SELECT id, 'manual', 'The booking form now saves a name and a time.', 'pass', 1, 1, 'Valetrace' FROM projects ORDER BY id LIMIT 1;
INSERT INTO build_log (project_id, source, summary, ci_status, human_reviewed, visible, author)
SELECT id, 'manual', 'Reminder emails go out the day before a visit.', 'pass', 1, 1, 'Valetrace' FROM projects ORDER BY id LIMIT 1;
INSERT INTO build_log (project_id, source, summary, ci_status, human_reviewed, visible, author)
SELECT id, 'manual', 'The latest automated tests failed on the deposit step.', 'fail', 0, 1, 'Valetrace' FROM projects ORDER BY id LIMIT 1;

INSERT INTO check_results (project_id, kind, name, status, summary, source)
SELECT id, 'tests', 'ci', 'fail', 'Deposit step failed', 'manual' FROM projects ORDER BY id LIMIT 1;
INSERT INTO check_results (project_id, kind, name, status, source)
SELECT id, 'lighthouse', 'home', 'pass', 'manual' FROM projects ORDER BY id LIMIT 1;

INSERT OR IGNORE INTO mobile_readiness (project_id, apple_account, play_console, bundle_id, testflight_url)
SELECT id, 'enrolling', 'not_started', 'com.valetrace.sample', 'https://testflight.apple.com/join/sample' FROM projects ORDER BY id LIMIT 1;
