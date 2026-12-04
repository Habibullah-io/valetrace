import { aiText } from './ai.js';
import { audit, recordDeployment } from './phases.js';
import { clip } from './util.js';
import {
  checkKindFromName, ciFromConclusion, cleanCommitSummary, cleanUrl, deploymentFromHook, hmacHex, isNoiseCommit,
} from './workflow.js';

const GH = 'https://api.github.com';
const GH_HEADERS = {
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'valetrace-studio',
};

const TRANSLATE_SYSTEM = 'Rewrite this git commit message for a non-technical client in plain English. Under 20 words. No jargon, no file names, no ticket numbers, no emoji. If the commit is only chores, config, dependency bumps, formatting, lint, CI or merge noise, reply with an empty string. Reply with the sentence only.';

function b64url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToBytes(pem) {
  const b64 = String(pem || '').replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function slug(name) {
  return String(name || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'project';
}

function uniqueFail(e) {
  return /UNIQUE constraint/i.test(String(e?.message || e));
}

async function gh(token, path, method, payload) {
  const res = await fetch(GH + path, {
    method,
    headers: { ...GH_HEADERS, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: payload == null ? undefined : JSON.stringify(payload),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: text.slice(0, 180) }; }
  return { ok: res.ok, status: res.status, data };
}

async function setGithub(env, projectId, { repo, status, client }) {
  const sets = [];
  const args = [];
  if (repo != null) { sets.push('github_repo=?'); args.push(repo); }
  if (status != null) { sets.push('github_status=?'); args.push(String(status).slice(0, 120)); }
  if (client != null) { sets.push('client_github=?'); args.push(client); }
  if (!sets.length) return;
  args.push(projectId);
  await env.DB.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id=?`).bind(...args).run();
}

async function appJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(env.GITHUB_APP_ID) })));
  const data = `${header}.${payload}`;
  const key = await crypto.subtle.importKey('pkcs8', pemToBytes(env.GITHUB_PRIVATE_KEY), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(data));
  return `${data}.${b64url(sig)}`;
}

export async function githubToken(env) {
  if (env.GITHUB_TOKEN) return env.GITHUB_TOKEN;
  if (!(env.GITHUB_APP_ID && env.GITHUB_PRIVATE_KEY && env.GITHUB_INSTALLATION_ID)) return null;
  const cacheKey = `gh:inst:${env.GITHUB_INSTALLATION_ID}`;
  if (env.KV) {
    const hit = await env.KV.get(cacheKey);
    if (hit) return hit;
  }
  const jwt = await appJwt(env);
  const res = await fetch(`${GH}/app/installations/${env.GITHUB_INSTALLATION_ID}/access_tokens`, { method: 'POST', headers: { ...GH_HEADERS, authorization: `Bearer ${jwt}` } });
  if (!res.ok) throw new Error('GitHub App token failed');
  const data = await res.json();
  const token = data.token;
  if (token && env.KV) await env.KV.put(cacheKey, token, { expirationTtl: 50 * 60 });
  return token || null;
}

export async function verifyGithubSignature(secret, raw, header) {
  if (!secret) return { ok: false, status: 501 };
  const expect = `sha256=${await hmacHex(secret, raw)}`;
  const got = String(header || '');
  if (expect.length !== got.length) return { ok: false, status: 401 };
  let diff = 0;
  for (let i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ got.charCodeAt(i);
  return diff ? { ok: false, status: 401 } : { ok: true };
}

export async function translateCommit(env, message) {
  if (isNoiseCommit(message)) return '';
  const r = await aiText(env, { system: TRANSLATE_SYSTEM, messages: [{ role: 'user', content: String(message || '').slice(0, 500) }], max: 80 });
  if (!r.text) return null;
  const clean = cleanCommitSummary(r.text);
  return clean || '';
}

export async function translateBatch(env, projectId, shas) {
  for (const sha of shas) {
    const row = await env.DB.prepare('SELECT id, raw_message, summary FROM build_log WHERE project_id=? AND commit_sha=?').bind(projectId, sha).first();
    if (!row || row.summary != null) continue;
    const summary = await translateCommit(env, row.raw_message);
    if (summary == null) continue;
    await env.DB.prepare('UPDATE build_log SET summary=?, visible=? WHERE id=?').bind(summary, summary ? 1 : 0, row.id).run();
  }
}

export async function addBuildEntry(env, row) {
  const projectId = Number(row.project_id) || 0;
  const summary = String(row.summary || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!projectId || !summary) return { error: 'A project and a summary are required', status: 400 };
  const ci = ['pass', 'fail', 'pending'].includes(row.ci_status) ? row.ci_status : 'pending';
  const reviewed = row.human_reviewed ? 1 : 0;
  const url = cleanUrl(row.url) || null;
  const inserted = await env.DB.prepare("INSERT INTO build_log (project_id, source, summary, ci_status, human_reviewed, visible, url) VALUES (?,'manual',?,?,?,1,?) RETURNING id").bind(projectId, summary, ci, reviewed, url).first();
  return { ok: true, id: inserted?.id };
}

export async function updateBuildEntry(env, id, fields = {}) {
  const row = await env.DB.prepare('SELECT id FROM build_log WHERE id=?').bind(id).first();
  if (!row) return { error: 'Not found', status: 404 };
  const sets = [];
  const args = [];
  if (fields.visible != null) { sets.push('visible=?'); args.push(fields.visible ? 1 : 0); }
  if (fields.human_reviewed != null) { sets.push('human_reviewed=?'); args.push(fields.human_reviewed ? 1 : 0); }
  if (fields.summary != null) { sets.push('summary=?'); args.push(String(fields.summary).replace(/\s+/g, ' ').trim().slice(0, 160)); }
  if (!sets.length) return { ok: true };
  args.push(id);
  await env.DB.prepare(`UPDATE build_log SET ${sets.join(', ')} WHERE id=?`).bind(...args).run();
  return { ok: true };
}

export async function listBuildLog(env, projectId, after = 0) {
  const sql = `SELECT id, summary, ci_status, human_reviewed, created_at, url FROM build_log
    WHERE project_id=? AND visible=1 AND summary IS NOT NULL AND summary != '' AND id > ? ORDER BY id ASC LIMIT 50`;
  const rows = (await env.DB.prepare(sql).bind(projectId, Number(after) || 0).all()).results || [];
  return rows;
}

const buildLogMissing = (e) => /no such (column|table)|has no column|no column named/i.test(String(e?.message || e));

export async function listClientBuildLog(env, projectId) {
  const out = [];
  let after = 0;
  for (let page = 0; page < 8; page++) {
    let batch = [];
    try {
      batch = (await env.DB.prepare(`SELECT id, summary, ci_status, human_reviewed, created_at, url, visible, COALESCE(internal,0) AS internal, source
        FROM build_log WHERE project_id=? AND id>? ORDER BY id ASC LIMIT 50`).bind(projectId, after).all()).results || [];
    } catch (e) {
      if (!buildLogMissing(e)) throw e;
      try { batch = await listBuildLog(env, projectId, after); }
      catch (err) { if (buildLogMissing(err)) return out; throw err; }
    }
    if (!batch.length) break;
    out.push(...batch);
    after = batch[batch.length - 1].id;
    if (batch.length < 50) break;
  }
  return out;
}

async function insertCheck(env, projectId, name, status, sha, url) {
  const kind = checkKindFromName(name);
  await env.DB.prepare('INSERT INTO check_results (project_id, kind, name, status, url, commit_sha, source) VALUES (?,?,?,?,?,?,?)').bind(projectId, kind, clip(name, 160), status, url || null, sha || null, 'github').run();
}

async function onPush(env, project, payload, delivery, waitUntil) {
  const commits = (payload.commits || []).slice(0, 20);
  const pending = [];
  for (const commit of commits) {
    const sha = String(commit.id || commit.sha || '').slice(0, 80);
    if (!sha) continue;
    const raw = String(commit.message || '').slice(0, 2000);
    const noise = isNoiseCommit(raw);
    const author = clip(commit.author?.name || commit.author?.username || '', 80);
    const url = cleanUrl(commit.url) || null;
    try {
      await env.DB.prepare(`INSERT OR IGNORE INTO build_log (project_id, source, commit_sha, raw_message, summary, ci_status, visible, author, url, delivery_id)
        VALUES (?,'github',?,?,?,'pending',?,?,?,?)`).bind(project.id, sha, raw, noise ? '' : null, noise ? 0 : 1, author, url, delivery).run();
    } catch (e) {
      if (!uniqueFail(e)) throw e;
    }
    if (!noise) pending.push(sha);
  }
  if (!pending.length) return;
  const job = translateBatch(env, project.id, pending).catch(() => {});
  if (typeof waitUntil === 'function') waitUntil(job);
  else await job;
}

async function onCheck(env, project, payload) {
  const run = payload.workflow_run || payload.check_suite || {};
  if (payload.action !== 'completed') return;
  const sha = String(run.head_sha || '').slice(0, 80);
  const status = ciFromConclusion(run.conclusion);
  const name = run.name || run.app?.name || (payload.workflow_run ? 'workflow' : 'check suite');
  if (sha) await env.DB.prepare('UPDATE build_log SET ci_status=? WHERE project_id=? AND commit_sha=?').bind(status, project.id, sha).run();
  await insertCheck(env, project.id, name, status, sha, cleanUrl(run.html_url));
}

export async function handleGithubWebhook(env, req, waitUntil) {
  const raw = await req.text();
  const sig = await verifyGithubSignature(env.GITHUB_WEBHOOK_SECRET, raw, req.headers.get('x-hub-signature-256'));
  if (!sig.ok) return { error: sig.status === 501 ? 'GitHub webhook secret is not set' : 'Bad signature', status: sig.status };
  const delivery = String(req.headers.get('x-github-delivery') || '').slice(0, 80);
  if (!delivery) return { error: 'Missing delivery id', status: 400 };
  try {
    await env.DB.prepare('INSERT INTO event_log (idem_key) VALUES (?)').bind('gh:' + delivery).run();
  } catch (e) {
    if (uniqueFail(e)) return { ok: true, duplicate: true };
    throw e;
  }
  let payload = {};
  try { payload = JSON.parse(raw || '{}'); } catch { return { error: 'Bad JSON', status: 400 }; }
  const event = req.headers.get('x-github-event') || '';
  if (event === 'ping') return { ok: true };
  const full = payload.repository?.full_name;
  const project = full ? await env.DB.prepare('SELECT id, github_repo FROM projects WHERE github_repo=?').bind(full).first() : null;
  if (!project) return { ok: true, ignored: true };
  if (event === 'push') await onPush(env, project, payload, delivery, waitUntil);
  else if (event === 'check_suite' || event === 'workflow_run') await onCheck(env, project, payload);
  else if (event === 'deployment_status') await recordDeployment(env, deploymentFromHook({ ...payload, project_id: project.id }));
  return { ok: true };
}

export async function inviteCollaborator(env, projectId, username, permission = 'pull') {
  const name = String(username || '').trim();
  if (!/^[A-Za-z0-9-]{1,39}$/.test(name)) return { error: 'Enter a GitHub username', status: 400 };
  const perm = permission === 'triage' ? 'triage' : 'pull'; // VT-CONFIRM default is pull
  let token = null;
  try { token = await githubToken(env); } catch (e) {
    const status = 'error:' + String(e.message || e).slice(0, 80);
    await setGithub(env, projectId, { status }).catch(() => {});
    return { ok: true, status };
  }
  const project = await env.DB.prepare('SELECT github_repo FROM projects WHERE id=?').bind(projectId).first();
  if (!token) {
    await setGithub(env, projectId, { client: name, status: 'not_configured' }).catch(() => {});
    return { ok: true, status: 'not_configured' };
  }
  if (!project?.github_repo) return { ok: true, status: 'pending' };
  const res = await gh(token, `/repos/${project.github_repo}/collaborators/${name}`, 'PUT', { permission: perm });
  const status = res.ok ? 'invited' : 'error:' + String(res.data?.message || res.status).slice(0, 80);
  await setGithub(env, projectId, { status });
  if (res.ok) await audit(env, 'studio', 'github.invite', 'project:' + projectId, name);
  return { ok: true, status };
}

export async function provisionRepo(env, projectId, origin) {
  try {
    const token = await githubToken(env);
    const project = await env.DB.prepare('SELECT id, name, github_repo, client_github FROM projects WHERE id=?').bind(projectId).first();
    if (!project) return { ok: false, status: 'missing' };
    if (!token) {
      await setGithub(env, projectId, { status: 'not_configured' });
      return { ok: true, status: 'not_configured' };
    }
    await setGithub(env, projectId, { status: 'pending' });
    let full = project.github_repo;
    if (!full) {
      const repoName = `vt-${project.id}-${slug(project.name)}`;
      const path = env.GITHUB_ORG ? `/orgs/${env.GITHUB_ORG}/repos` : '/user/repos';
      const res = await gh(token, path, 'POST', { name: repoName, private: true, auto_init: true });
      if (!res.ok) throw new Error(res.data?.message || 'Could not create the repository');
      full = res.data.full_name;
      await setGithub(env, projectId, { repo: full, status: 'created' });
    }
    if (env.GITHUB_WEBHOOK_SECRET && origin && full) {
      await gh(token, `/repos/${full}/hooks`, 'POST', {
        config: { url: String(origin).replace(/\/$/, '') + '/api/vt/github/webhook', content_type: 'json', secret: env.GITHUB_WEBHOOK_SECRET },
        events: ['push', 'check_suite', 'workflow_run', 'deployment_status'],
      });
    }
    await audit(env, 'studio', 'github.provision', 'project:' + projectId, full);
    if (project.client_github) return inviteCollaborator(env, projectId, project.client_github, 'pull');
    const current = await env.DB.prepare('SELECT github_status FROM projects WHERE id=?').bind(projectId).first();
    return { ok: true, status: current?.github_status || 'created', repo: full };
  } catch (e) {
    const status = 'error:' + String(e?.message || e).slice(0, 80);
    try {
      await setGithub(env, projectId, { status });
      await audit(env, 'studio', 'github.provision', 'project:' + projectId, status);
    } catch { /* column arrives with migration 0010 */ }
    return { ok: true, status };
  }
}

export async function githubAction(env, projectId, body, origin) {
  const action = body.action;
  const project = await env.DB.prepare('SELECT id, github_repo, github_status, client_github FROM projects WHERE id=?').bind(projectId).first();
  if (!project) return { error: 'Not found', status: 404 };
  if (action === 'create') return provisionRepo(env, projectId, origin);
  if (action === 'link') {
    const repo = String(body.repo || '').trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return { error: 'Use owner/name', status: 400 };
    await setGithub(env, projectId, { repo, status: 'created' });
    await audit(env, 'studio', 'github.link', 'project:' + projectId, repo);
    return { ok: true, status: 'created', repo };
  }
  if (action === 'invite') return inviteCollaborator(env, projectId, body.username || project.client_github, body.permission || 'pull');
  if (action === 'hook') {
    const token = await githubToken(env);
    if (!token || !project.github_repo || !env.GITHUB_WEBHOOK_SECRET) {
      return { ok: true, status: project.github_status || 'not_configured' };
    }
    await gh(token, `/repos/${project.github_repo}/hooks`, 'POST', {
      config: { url: String(origin).replace(/\/$/, '') + '/api/vt/github/webhook', content_type: 'json', secret: env.GITHUB_WEBHOOK_SECRET },
      events: ['push', 'check_suite', 'workflow_run', 'deployment_status'],
    });
    return { ok: true, status: project.github_status || 'created' };
  }
  return { error: 'Unknown GitHub action', status: 400 };
}
