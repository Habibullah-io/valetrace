-- Pre-check: SELECT COUNT(*) FROM (SELECT proposal_id FROM projects WHERE proposal_id IS NOT NULL GROUP BY proposal_id HAVING COUNT(*)>1);
CREATE UNIQUE INDEX IF NOT EXISTS projects_proposal_uq ON projects(proposal_id) WHERE proposal_id IS NOT NULL;
