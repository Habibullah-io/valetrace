-- LOCAL EXAMPLE ONLY. Do not run this on production.
-- Example project: PM Track (example). Concept, not a real client.

INSERT INTO users (email, name)
SELECT 'example@valetrace.invalid', 'Example'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'example@valetrace.invalid');

INSERT INTO projects (user_id, name, status)
SELECT u.id, 'PM Track (example)', 'build'
FROM users u
WHERE u.email = 'example@valetrace.invalid'
AND NOT EXISTS (SELECT 1 FROM projects WHERE name = 'PM Track (example)');

INSERT INTO kb_entries (project_id, slug, type, title, body, source)
SELECT p.id, 'pm-tasks', 'feature', 'Create a task', 'Sample data. A person adds a task title and the list updates. Concept, not a real client.', 'seed'
FROM projects p
WHERE p.name = 'PM Track (example)'
AND NOT EXISTS (SELECT 1 FROM kb_entries k WHERE k.project_id = p.id AND k.slug = 'pm-tasks');

INSERT INTO demo_playbooks (project_id, demo_url, origin, transport, steps_json)
SELECT p.id, '/demo-app/', 'https://valetrace.com', 'iframe',
'[{"id":"create-task","title":"Create a task","say":"Here is how a task is created.","actions":[{"type":"click","demoId":"new-task"},{"type":"fill","demoId":"task-title","value":"Sample task"}],"kb_refs":["pm-tasks"]}]'
FROM projects p
WHERE p.name = 'PM Track (example)'
AND NOT EXISTS (SELECT 1 FROM demo_playbooks d WHERE d.project_id = p.id);
