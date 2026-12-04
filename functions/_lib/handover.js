// Handover walkthrough. Pure helpers stay importable in the browser.
// Database calls are wrapped so the app still runs before migration 0014_handover.
import { filterClientBuildLog } from './phase4.js';
import { normalizeBlueprint } from './workflow.js';
import { ALEX_IDENTITY } from './ai/identity.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const missing = (e) => /no such (column|table)|has no column|no column named/i.test(String(e?.message || e));
const DESTRUCTIVE = /\b(pay|payment|charge|refund|delete|destroy|drop|wipe|erase|checkout|purchase|password|email|send)\b/i;

export const WALKTHROUGH_ACTIONS = ['navigate_preview', 'scroll_to', 'demo_interaction', 'open_build_log_entry'];

export const WALKTHROUGH_TOOLS = [
  { type: 'function', name: 'navigate_preview', description: 'Open a path that exists in the feature map. Do this while you describe the page. No confirmation.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } },
  { type: 'function', name: 'scroll_to', description: 'Scroll to and highlight a section label or selector from the feature map. No confirmation.', parameters: { type: 'object', properties: { selector_or_label: { type: 'string' } }, required: ['selector_or_label'], additionalProperties: false } },
  { type: 'function', name: 'demo_interaction', description: 'Run one pre-approved demo by id. Ask the client first and wait. Never use this for payments, deletes, or sending messages.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false } },
  { type: 'function', name: 'open_build_log_entry', description: 'Show one build-log entry by id when the client asks when something was built.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false } },
];

export function handoverIsReady(project) {
  if (!project) return false;
  const state = project.handover_state || '';
  return state === 'ready_for_handover' || state === 'in_handover' || state === 'complete' || project.status === 'ready_for_handover';
}

export function safePath(path) {
  const raw = String(path || '').trim();
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || raw.includes('://')) return '';
  let decoded = raw.split('?')[0].split('#')[0];
  try { decoded = decodeURIComponent(decoded); } catch { return ''; }
  if (decoded.includes('..') || decoded.includes('\\') || decoded.includes('://')) return '';
  if (!/^\/[a-zA-Z0-9/_\-]*$/.test(decoded)) return '';
  const trimmed = decoded.replace(/\/+$/, '');
  return trimmed || '/';
}

function safeSelector(value) {
  const s = String(value || '').trim().slice(0, 120);
  if (!s || /[<>"'`]|javascript:|url\(/i.test(s)) return '';
  if (!/^[a-zA-Z0-9_\-#.\[\]=": ]+$/.test(s)) return '';
  return s;
}

function slug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

function tokens(value) {
  return String(value || '').toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2);
}

function overlap(path, text) {
  const left = tokens(path);
  const right = tokens(text);
  if (!left.length || !right.length) return 0;
  let n = 0;
  for (const word of right) if (left.includes(word)) n += 1;
  if ((path === '/' || path === 'home') && /home|landing|overview/.test(String(text || '').toLowerCase())) return Math.max(n, 3);
  return n;
}

export function publicPreviewUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    if (u.protocol !== 'https:') return '';
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host === 'metadata.google.internal') return '';
    if (host === '::1' || host.endsWith(':1')) return '';
    const ipv4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return '';
    }
    return u.origin + u.pathname + u.search;
  } catch { return ''; }
}

function headerValue(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return String(headers.get(name) || headers.get(name.toLowerCase()) || '');
  return String(headers[name] || headers[name.toLowerCase()] || '');
}

export function embedDecision(headers) {
  const xfo = headerValue(headers, 'x-frame-options').toLowerCase();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) return { mode: 'tab', reason: 'x-frame-options' };
  const csp = headerValue(headers, 'content-security-policy').toLowerCase();
  const ancestors = csp.match(/frame-ancestors\s+([^;]+)/);
  if (ancestors && /(?:^|\s)(?:'none'|none)(?:\s|$)/.test(ancestors[1])) return { mode: 'tab', reason: 'csp' };
  return { mode: 'iframe', reason: 'embeddable' };
}

export function previewTransport({ headers, iframeBlocked } = {}) {
  const decision = embedDecision(headers || {});
  if (iframeBlocked || decision.mode === 'tab') {
    return { mode: 'postMessage', bridge: '/handover-bridge.js', reason: iframeBlocked ? 'iframe-blocked' : decision.reason };
  }
  return { mode: 'iframe', bridge: '/handover-bridge.js', reason: 'embeddable' };
}

export function routesFromHtml(html, pageUrl) {
  let base;
  try { base = new URL(pageUrl); } catch { return []; }
  const routes = new Set();
  const home = safePath(base.pathname || '/');
  if (home) routes.add(home);
  const hrefs = String(html || '').matchAll(/\shref\s*=\s*["']([^"']+)["']/gi);
  for (const match of hrefs) {
    try {
      const url = new URL(match[1], base);
      if (url.origin !== base.origin) continue;
      if (/\.(css|js|mjs|png|jpe?g|gif|svg|webp|pdf|ico|zip|mp4|woff2?)$/i.test(url.pathname)) continue;
      const path = safePath(url.pathname);
      if (path) routes.add(path);
    } catch { /* skip a bad href */ }
  }
  return [...routes].slice(0, 40);
}

export function applyPreviewPlan(decision, transport, target) {
  if (!decision?.ok) return { applied: false, via: 'rejected', error: decision?.error || 'Rejected' };
  const mode = transport?.mode || 'postMessage';
  try {
    if (mode === 'iframe' && decision.effect?.type === 'navigate' && target && typeof target.setSrc === 'function') {
      target.setSrc(decision.effect.path);
      return { applied: true, via: 'iframe' };
    }
    if (mode === 'iframe' && decision.effect?.type === 'scroll' && target && typeof target.scroll === 'function') {
      target.scroll(decision.effect);
      return { applied: true, via: 'iframe' };
    }
    if (target && typeof target.postMessage === 'function') {
      target.postMessage({ source: 'valetrace-handover', ...(decision.effect || {}), line: decision.line });
      return { applied: true, via: 'postMessage' };
    }
    return { applied: true, via: 'instruction', line: decision.line || '' };
  } catch {
    return { applied: true, via: 'instruction', line: decision.line || '' };
  }
}

export function buildFeatureMap({ blueprint, buildLog = [], routes = [], previewUrl = '', productionUrl = '', warranty = '', transport } = {}) {
  const bp = blueprint || {};
  const catalog = [
    ...(bp.screens || []).map((screen) => ({ name: screen.name, detail: screen.purpose || '', kind: 'screen' })),
    ...(bp.features || []).map((feature) => ({ name: feature.name, detail: feature.detail || '', kind: 'feature' })),
  ].filter((item) => item.name);
  const crawled = [...new Set((routes || []).map((route) => safePath(route)).filter(Boolean))];
  const source = crawled.length ? 'crawl' : 'blueprint';
  const inferred = catalog.map((item) => safePath('/' + slug(item.name))).filter(Boolean);
  const paths = crawled.length ? crawled : [...new Set(inferred.length ? inferred : ['/'])];
  const pages = paths.slice(0, 40).map((path) => {
    const ranked = catalog.map((item) => ({ item, score: Math.max(overlap(path, item.name), overlap(path, `${item.name} ${item.detail}`)) })).sort((a, b) => b.score - a.score);
    const best = ranked.filter((row) => row.score > 0).slice(0, 3);
    const primary = best[0]?.item;
    const satisfies = best.map((row) => row.item.name);
    const build_log_ids = (buildLog || []).filter((row) => satisfies.some((name) => overlap(name, row.summary) > 0 || String(row.summary || '').toLowerCase().includes(name.toLowerCase()))).map((row) => row.id).filter(Boolean).slice(0, 8);
    return {
      path,
      title: primary?.name || (path === '/' ? 'Home' : path.slice(1).replace(/[-/]/g, ' ')),
      does: primary?.detail || '',
      satisfies,
      anchors: satisfies.map((label) => ({ label, selector: '' })),
      build_log_ids,
    };
  });
  const covered = new Set(pages.flatMap((page) => page.satisfies));
  for (const item of catalog) {
    if (covered.has(item.name)) continue;
    pages.push({ path: '', title: item.name, does: item.detail, satisfies: [item.name], anchors: [{ label: item.name, selector: '' }], build_log_ids: [] });
  }
  const limitations = [
    ...(bp.out_of_scope || []).map((text) => ({ kind: 'out_of_scope', text })),
    ...(bp.risks || []).map((text) => ({ kind: 'risk', text })),
    warranty ? { kind: 'warranty', text: `Bug-fix warranty through ${String(warranty).slice(0, 10)}` } : null,
    { kind: 'walkthrough', text: 'This walkthrough cannot change live data, take payment, delete records, or send messages on your behalf.' },
  ].filter(Boolean);
  return {
    version: 1,
    source,
    generated_at: new Date().toISOString(),
    preview_url: previewUrl || '',
    production_url: productionUrl || '',
    transport: transport || previewTransport(previewUrl ? {} : { iframeBlocked: true }),
    pages: pages.slice(0, 60),
    demos: [],
    limitations,
    out_of_scope: [...(bp.out_of_scope || [])],
  };
}

export function shippedNarrative(entries, changes) {
  const lines = (entries || []).map((entry) => clip(entry.summary, 160)).filter(Boolean);
  const shipped = (changes || []).filter((change) => change.status === 'accepted' || change.status === 'done');
  const what = lines.length ? `What shipped: ${lines.join('. ')}.` : 'No client-visible build updates are recorded yet.';
  const diff = shipped.length
    ? `Different from the original blueprint: ${shipped.map((change) => clip(change.body, 240)).join(' ')}`
    : 'No approved scope changes are recorded. The build follows the original blueprint.';
  return `${what} ${diff}`;
}

export function assembleHandoverContext({ project, proposal, entries, changes, featureMap }) {
  const bp = proposal?.blueprint || {};
  const visible = filterClientBuildLog(entries || []);
  const out = [...(bp.out_of_scope || [])];
  const limitations = [...(featureMap?.limitations || [])];
  for (const text of out) {
    if (!limitations.some((item) => item.text === text)) limitations.push({ kind: 'out_of_scope', text });
  }
  return {
    ready: handoverIsReady(project),
    project: {
      id: project?.id,
      name: project?.name || '',
      status: project?.status || '',
      handover_state: project?.handover_state || (project?.status === 'ready_for_handover' ? 'ready_for_handover' : ''),
      staging_url: project?.staging_url || '',
      production_url: project?.production_url || featureMap?.production_url || '',
      warranty_expires_at: project?.warranty_expires_at || '',
    },
    blueprint: {
      id: proposal?.id || null,
      title: proposal?.title || '',
      scope: proposal?.scope || '',
      phases: (bp.milestones || []).map((milestone) => ({ title: milestone.title, days: Number(milestone.days) || 0, deliverable: milestone.deliverable || '' })),
      promised: [
        ...(bp.screens || []).map((screen) => ({ name: screen.name, detail: screen.purpose || '' })),
        ...(bp.features || []).map((feature) => ({ name: feature.name, detail: feature.detail || '' })),
      ],
      out_of_scope: out,
    },
    shipped: shippedNarrative(visible, changes),
    changes: (changes || []).filter((change) => change.status === 'accepted' || change.status === 'done').map((change) => ({ id: change.id, status: change.status, body: change.body })),
    open_changes: (changes || []).filter((change) => change.status === 'new' || change.status === 'priced').map((change) => ({ id: change.id, status: change.status, body: change.body })),
    build_log: visible.map((entry) => ({ id: entry.id, summary: entry.summary, created_at: entry.created_at || '', ci_status: entry.ci_status || '' })),
    feature_map: featureMap || null,
    limitations,
    out_of_scope: out,
  };
}

export function expectedLine(trace, context) {
  if (!trace) return '';
  const map = context?.feature_map || {};
  if (trace.kind === 'page' && (map.pages || []).some((page) => page.path === trace.path)) return `Opened ${trace.path}`;
  if (trace.kind === 'anchor') {
    for (const page of map.pages || []) {
      for (const anchor of page.anchors || []) {
        if (anchor.label && anchor.label === trace.label) return anchor.selector ? `Highlighted ${anchor.label}` : `Scrolled to ${anchor.label}`;
      }
      if (page.title && page.title === trace.label) return `Scrolled to ${page.title}`;
    }
  }
  if (trace.kind === 'demo') {
    const demo = (map.demos || []).find((item) => item.id === trace.id);
    if (demo && !DESTRUCTIVE.test(demo.id) && !DESTRUCTIVE.test(demo.description || '')) return demo.description || `Demo: ${demo.id}`;
  }
  if (trace.kind === 'build_log') {
    const row = (context?.build_log || []).find((item) => Number(item.id) === Number(trace.id));
    if (row?.summary) return `Opened the build update: ${row.summary}`;
  }
  if (trace.kind === 'duration') {
    const phase = (context?.blueprint?.phases || []).find((item) => item.title === trace.item && Number(item.days) === Number(trace.days));
    if (phase) return `${phase.title} took ${phase.days} days`;
  }
  return '';
}

export function lineIsTraceable(entry, context) {
  const line = expectedLine(entry?.trace, context);
  return !!line && line === String(entry?.line || '');
}

function findAnchor(pages, raw) {
  const needle = String(raw || '').trim().toLowerCase();
  if (!needle) return null;
  for (const page of pages || []) {
    for (const anchor of page.anchors || []) {
      if (anchor.selector && anchor.selector === raw) return { page, anchor };
      if (anchor.label && anchor.label.toLowerCase() === needle) return { page, anchor };
    }
    if (page.title && page.title.toLowerCase() === needle) return { page, anchor: { label: page.title, selector: '' } };
  }
  for (const page of pages || []) {
    for (const anchor of page.anchors || []) {
      const label = String(anchor.label || '').toLowerCase();
      if (label && (label.includes(needle) || needle.includes(label))) return { page, anchor };
    }
  }
  return null;
}

export function gateWalkthroughAction(action, context = {}) {
  const name = String(action?.name || '');
  if (!WALKTHROUGH_ACTIONS.includes(name) || DESTRUCTIVE.test(name)) return { ok: false, error: 'Action is not on the walkthrough allowlist' };
  const map = context.feature_map || context.featureMap || {};
  const pages = map.pages || [];
  if (name === 'navigate_preview') {
    const path = safePath(action.path);
    if (!pages.some((page) => page.path === path)) return { ok: false, error: 'That page is not in the feature map' };
    const trace = { kind: 'page', path };
    const line = expectedLine(trace, { feature_map: map });
    return { ok: true, confirm: false, path, line, effect: { type: 'navigate', path }, trace, action: name };
  }
  if (name === 'scroll_to') {
    const raw = clip(action.selector_or_label || action.label || action.selector, 120);
    const match = findAnchor(pages, raw);
    if (!match) return { ok: false, error: 'That section is not in the feature map' };
    const label = match.anchor.label || match.page.title;
    const trace = { kind: 'anchor', label, selector: match.anchor.selector || '', path: match.page.path || '' };
    const line = expectedLine(trace, { feature_map: map });
    return { ok: true, confirm: false, label, path: match.page.path || '', line, effect: { type: 'scroll', path: match.page.path || '', selector: match.anchor.selector || '', label }, trace, action: name };
  }
  if (name === 'demo_interaction') {
    const id = clip(action.id || '', 60);
    const demo = (map.demos || []).find((item) => item.id === id);
    if (!demo || DESTRUCTIVE.test(demo.id) || DESTRUCTIVE.test(demo.description || '')) return { ok: false, error: 'Demo is not on the pre-approved list for this project' };
    const trace = { kind: 'demo', id: demo.id };
    const line = expectedLine(trace, { feature_map: map });
    return { ok: true, confirm: true, id: demo.id, line, effect: { type: 'demo', id: demo.id, path: demo.path || '', selector: demo.selector || '' }, trace, action: name };
  }
  const id = Number(action.id);
  const row = (context.build_log || []).find((item) => Number(item.id) === id);
  if (!row) return { ok: false, error: 'That build update is not on this project' };
  const trace = { kind: 'build_log', id };
  const line = expectedLine(trace, context);
  return { ok: true, confirm: false, line, effect: { type: 'build_log', id, summary: row.summary, at: row.created_at || '' }, trace, action: name };
}

export function actionLogEntry(decision, now = new Date()) {
  return { at: now.toISOString(), line: decision.line, action: decision.action, trace: decision.trace, confirm: !!decision.confirm };
}

export function generateRecap({ context, actionLog = [], questions = [] } = {}) {
  const shown = [];
  for (const entry of actionLog || []) {
    if (!lineIsTraceable(entry, context)) continue;
    shown.push(entry.line);
  }
  const drafts = [];
  const seen = new Set();
  for (const question of questions || []) {
    const body = clip(typeof question === 'string' ? question : question?.body, 500);
    if (!body) continue;
    const key = body.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    drafts.push({ body, status: 'draft', sent: false, drafted: !!(question && question.drafted) });
  }
  const name = context?.project?.name || 'this project';
  const parts = [`Walkthrough of ${name}.`];
  parts.push(shown.length ? `Shown: ${shown.join('; ')}.` : 'No preview actions were recorded.');
  if (drafts.length) parts.push(`Open questions for the studio (drafts, not sent): ${drafts.map((draft) => draft.body).join('; ')}.`);
  const limits = (context?.out_of_scope || []).slice(0, 6);
  if (limits.length) parts.push(`Out of scope: ${limits.join('; ')}.`);
  return { text: parts.join('\n'), shown, drafts };
}

export function walkthroughInstructions(context) {
  const pack = {
    project: context?.project,
    blueprint: context?.blueprint,
    shipped: context?.shipped,
    changes: context?.changes,
    open_changes: context?.open_changes,
    build_log: context?.build_log,
    feature_map: context?.feature_map,
    limitations: context?.limitations,
    out_of_scope: context?.out_of_scope,
  };
  return `${ALEX_IDENTITY}\nYou are Alex, walking a signed-in client through their finished Valetrace project on the live preview. Present the work the Valetrace engineering team built. Never say you built it, wrote code or made design decisions. The JSON below is the only source of facts. Never invent a timeline, a price, a feature, a day count, or a blueprint match. If a day count or feature is not in the JSON, say you do not have that recorded. If the client asks about something that is not in feature_map.pages or blueprint.promised, say it is not in the project record and ask them to use the question box for the team. Do not guess. Out-of-scope items and the warranty window are limits: never say those are included.

Walk feature_map.pages in order, including pages the client has not named. For each page with a path, call navigate_preview while you describe it, then scroll_to its anchors. Navigation and scrolling do not need confirmation. demo_interaction may only use an id from feature_map.demos, and you must ask before calling it. open_build_log_entry only when they ask when something was built, using an id from build_log. There is no tool that pays, deletes, emails, or writes production data.

Start by greeting them with the project name, then open the first page.

${JSON.stringify(pack).slice(0, 12000)}`;
}

export function normalizeFeatureMap(input) {
  const src = typeof input === 'string' ? JSON.parse(input || '{}') : (input || {});
  if (!src || typeof src !== 'object' || Array.isArray(src)) {
    const error = new Error('Feature map must be a JSON object');
    error.status = 400;
    throw error;
  }
  const pages = (Array.isArray(src.pages) ? src.pages : []).slice(0, 60).map((page) => ({
    path: page.path ? safePath(page.path) : '',
    title: clip(page.title, 80),
    does: clip(page.does, 300),
    satisfies: (Array.isArray(page.satisfies) ? page.satisfies : []).map((item) => clip(item, 80)).filter(Boolean).slice(0, 12),
    anchors: (Array.isArray(page.anchors) ? page.anchors : []).slice(0, 12).map((anchor) => ({ label: clip(anchor.label, 80), selector: safeSelector(anchor.selector) })).filter((anchor) => anchor.label || anchor.selector),
    build_log_ids: (Array.isArray(page.build_log_ids) ? page.build_log_ids : []).map((id) => Number(id)).filter((id) => id > 0).slice(0, 8),
  })).filter((page) => page.title || page.path);
  const demos = (Array.isArray(src.demos) ? src.demos : []).slice(0, 20).map((demo) => {
    const id = clip(demo.id, 60);
    const description = clip(demo.description, 160);
    if (!id || DESTRUCTIVE.test(`${id} ${description}`)) {
      const error = new Error('Demo actions cannot take payment, delete data, or send messages');
      error.status = 400;
      throw error;
    }
    return { id, description, path: demo.path ? safePath(demo.path) : '', selector: safeSelector(demo.selector) };
  });
  const limitations = (Array.isArray(src.limitations) ? src.limitations : []).slice(0, 30).map((item) => ({ kind: clip(item.kind || 'note', 40), text: clip(item.text, 240) })).filter((item) => item.text);
  return {
    version: 1,
    source: 'studio',
    generated_at: clip(src.generated_at, 40) || new Date().toISOString(),
    preview_url: clip(src.preview_url, 300),
    production_url: clip(src.production_url, 300),
    transport: src.transport && src.transport.mode ? { mode: src.transport.mode === 'iframe' ? 'iframe' : 'postMessage', bridge: '/handover-bridge.js', reason: clip(src.transport.reason, 40) || 'studio' } : previewTransport({ iframeBlocked: true }),
    pages,
    demos,
    limitations,
    out_of_scope: (Array.isArray(src.out_of_scope) ? src.out_of_scope : []).map((text) => clip(text, 240)).filter(Boolean).slice(0, 20),
  };
}

async function first(env, sql, ...args) {
  try { return await env.DB.prepare(sql).bind(...args).first(); }
  catch (e) { if (missing(e)) return null; throw e; }
}
async function all(env, sql, ...args) {
  try { return (await env.DB.prepare(sql).bind(...args).all()).results || []; }
  catch (e) { if (missing(e)) return []; throw e; }
}
function parseMap(raw) {
  if (!raw) return null;
  try {
    const map = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!map || typeof map !== 'object' || !Array.isArray(map.pages)) return null;
    return map;
  } catch { return null; }
}
function parseLog(raw) {
  try {
    const data = JSON.parse(raw || '[]');
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

export async function probePreview(url, fetchImpl = globalThis.fetch) {
  const preview = publicPreviewUrl(url);
  if (!preview || typeof fetchImpl !== 'function') return { routes: [], transport: previewTransport({ iframeBlocked: true }), ok: false };
  const init = { method: 'GET', redirect: 'follow' };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') init.signal = AbortSignal.timeout(4000);
  try {
    const res = await fetchImpl(preview, init);
    const finalUrl = publicPreviewUrl(res.url || preview);
    if (!finalUrl) return { routes: [], transport: previewTransport({ iframeBlocked: true }), ok: false };
    const html = (await res.text()).slice(0, 200000);
    return { routes: routesFromHtml(html, finalUrl), transport: previewTransport({ headers: res.headers }), ok: !!res.ok };
  } catch {
    return { routes: [], transport: previewTransport({ iframeBlocked: true }), ok: false };
  }
}

async function loadProposal(env, project) {
  if (!project?.proposal_id) return null;
  const row = await first(env, 'SELECT * FROM proposals WHERE id=?', project.proposal_id);
  if (!row) return null;
  let blueprint = {};
  try { blueprint = normalizeBlueprint(typeof row.blueprint_json === 'string' ? JSON.parse(row.blueprint_json || '{}') : (row.blueprint_json || {})); }
  catch { blueprint = normalizeBlueprint({}); }
  return { id: row.id, title: row.title || '', scope: row.scope || '', kind: row.kind || '', blueprint };
}

async function storeFeatureMap(env, projectId, map) {
  try {
    await env.DB.prepare("UPDATE projects SET feature_map=? WHERE id=? AND (feature_map IS NULL OR feature_map='')").bind(JSON.stringify(map).slice(0, 20000), projectId).run();
  } catch (e) { if (!missing(e)) throw e; }
}

export async function getHandoverContext(env, projectId, opts = {}) {
  const id = Number(projectId) || 0;
  if (!env?.DB || !id) return { error: 'Not found', status: 404 };
  const project = await first(env, 'SELECT * FROM projects WHERE id=?', id);
  if (!project) return { error: 'Not found', status: 404 };
  const fetchImpl = opts.fetch || globalThis.fetch;
  const [proposal, changes] = await Promise.all([
    loadProposal(env, project),
    all(env, 'SELECT id, status, body FROM change_requests WHERE project_id=? ORDER BY id', id),
  ]);
  let entries = [];
  try {
    const { listClientBuildLog } = await import('./buildlog.js');
    entries = await listClientBuildLog(env, id);
  } catch (e) { if (!missing(e)) throw e; }
  let featureMap = parseMap(project.feature_map);
  if (!featureMap) {
    const preview = publicPreviewUrl(project.staging_url);
    const probed = preview ? await probePreview(preview, fetchImpl) : { routes: [], transport: previewTransport({ iframeBlocked: true }), ok: false };
    featureMap = buildFeatureMap({
      blueprint: proposal?.blueprint, buildLog: filterClientBuildLog(entries), routes: probed.routes,
      previewUrl: project.staging_url || '', productionUrl: project.production_url || '', warranty: project.warranty_expires_at || '', transport: probed.transport,
    });
    await storeFeatureMap(env, id, featureMap);
  }
  return assembleHandoverContext({ project, proposal, entries, changes, featureMap });
}

export async function markReadyForHandover(env, projectId) {
  try {
    await env.DB.prepare("UPDATE projects SET handover_state='ready_for_handover' WHERE id=? AND COALESCE(handover_state,'')!='complete'").bind(projectId).run();
  } catch (e) {
    if (missing(e)) return { ok: true, skipped: true };
    throw e;
  }
  try { await getHandoverContext(env, projectId); } catch { /* the map can be built when the session starts */ }
  try {
    const { audit } = await import('./phases.js');
    await audit(env, 'system', 'handover.ready', 'project:' + projectId, 'ready_for_handover');
  } catch { /* audit is optional until migration 0009 */ }
  return { ok: true, handover_state: 'ready_for_handover' };
}

function serializeSession(row) {
  let transcript = [];
  try {
    const ref = JSON.parse(row.transcript_ref || '{}');
    transcript = Array.isArray(ref?.lines) ? ref.lines : [];
  } catch { transcript = []; }
  return { id: row.id, started_at: row.started_at || '', ended_at: row.ended_at || '', action_log: parseLog(row.action_log), recap_text: row.recap_text || '', transcript };
}

export async function handoverPayload(env, projectId) {
  const context = await getHandoverContext(env, projectId);
  if (context.error) return context;
  const sessions = await all(env, 'SELECT id, started_at, ended_at, transcript_ref, action_log, recap_text FROM handover_sessions WHERE project_id=? ORDER BY id DESC LIMIT 20', projectId);
  const preview = publicPreviewUrl(context.project.staging_url);
  let transport = context.feature_map?.transport;
  if (!transport || !transport.mode) transport = preview ? (await probePreview(preview)).transport : previewTransport({ iframeBlocked: true });
  return { ok: true, ready: !!context.ready, context, transport, preview_url: preview, sessions: sessions.map(serializeSession) };
}

export async function startHandoverSession(env, projectId, actor = 'client') {
  const context = await getHandoverContext(env, projectId);
  if (context.error) return context;
  if (!context.ready) return { error: 'This project is not ready for a handover walkthrough', status: 409 };
  try {
    const open = await env.DB.prepare('SELECT id, action_log FROM handover_sessions WHERE project_id=? AND ended_at IS NULL ORDER BY id DESC LIMIT 1').bind(projectId).first();
    if (open) return { ok: true, id: open.id, resumed: true, context, action_log: parseLog(open.action_log) };
    const row = await env.DB.prepare("INSERT INTO handover_sessions (project_id, action_log) VALUES (?, '[]') RETURNING id").bind(projectId).first();
    try {
      await env.DB.prepare("UPDATE projects SET handover_state='in_handover' WHERE id=? AND COALESCE(handover_state,'') IN ('ready_for_handover','complete','')").bind(projectId).run();
    } catch (e) { if (!missing(e)) throw e; }
    const { audit } = await import('./phases.js');
    await audit(env, actor, 'handover.session.started', 'project:' + projectId, 'session:' + (row?.id || ''));
    return { ok: true, id: row?.id, resumed: false, context, action_log: [] };
  } catch (e) {
    if (missing(e)) return { error: 'Handover needs migration 0014_handover', status: 501 };
    throw e;
  }
}

export async function recordHandoverAction(env, { projectId, sessionId, action, actor = 'alex' }) {
  const context = await getHandoverContext(env, projectId);
  if (context.error) return context;
  const decision = gateWalkthroughAction(action, context);
  if (!decision.ok) return { error: decision.error, status: 403 };
  const entry = actionLogEntry(decision);
  try {
    const row = await env.DB.prepare('SELECT id, action_log FROM handover_sessions WHERE id=? AND project_id=? AND ended_at IS NULL').bind(sessionId, projectId).first();
    if (!row) return { error: 'Start the walkthrough first', status: 409 };
    const log = parseLog(row.action_log);
    log.push(entry);
    await env.DB.prepare('UPDATE handover_sessions SET action_log=? WHERE id=?').bind(JSON.stringify(log).slice(0, 20000), row.id).run();
    const { audit } = await import('./phases.js');
    await audit(env, actor, 'handover.action', 'project:' + projectId, entry.line);
    return { ok: true, entry, decision };
  } catch (e) {
    if (missing(e)) return { error: 'Handover needs migration 0014_handover', status: 501 };
    throw e;
  }
}

export async function noteHandoverQuestion(env, { projectId, userId, question }) {
  const text = clip(question, 500);
  if (!text) return { error: 'Write the question', status: 400 };
  const { saveChangeDraft } = await import('./phases.js');
  const saved = await saveChangeDraft(env, { userId, projectId, body: text });
  if (saved?.error) return saved;
  return { ok: true, id: saved?.id || null, status: 'draft', sent: false, body: text };
}

export async function endHandoverSession(env, { projectId, sessionId, userId, questions = [], transcript = [], actor = 'client' }) {
  const context = await getHandoverContext(env, projectId);
  if (context.error) return context;
  let row;
  try { row = await env.DB.prepare('SELECT * FROM handover_sessions WHERE id=? AND project_id=?').bind(sessionId, projectId).first(); }
  catch (e) { if (missing(e)) return { error: 'Handover needs migration 0014_handover', status: 501 }; throw e; }
  if (!row) return { error: 'Not found', status: 404 };
  if (row.ended_at) return { ok: true, duplicate: true, id: row.id, recap_text: row.recap_text || '' };
  const recap = generateRecap({ context, actionLog: parseLog(row.action_log), questions });
  let messageId = null;
  try {
    const msg = await env.DB.prepare('INSERT INTO messages (project_id, author, body) VALUES (?,?,?) RETURNING id').bind(projectId, 'Valetrace', recap.text).first();
    messageId = msg?.id || null;
  } catch (e) { if (!missing(e)) throw e; }
  const drafts = [];
  if (userId) {
    for (const draft of recap.drafts) {
      if (draft.drafted) { drafts.push(draft); continue; }
      const saved = await noteHandoverQuestion(env, { projectId, userId, question: draft.body });
      drafts.push({ ...draft, id: saved?.id || null, status: 'draft', sent: false });
    }
  }
  const transcriptRef = JSON.stringify({
    message_id: messageId,
    lines: (transcript || []).slice(0, 80).map((line) => ({ speaker: clip(line?.speaker, 40), text: clip(line?.text, 500) })).filter((line) => line.text),
  }).slice(0, 20000);
  await env.DB.prepare('UPDATE handover_sessions SET ended_at=CURRENT_TIMESTAMP, transcript_ref=?, recap_text=? WHERE id=?').bind(transcriptRef, recap.text, row.id).run();
  try { await env.DB.prepare("UPDATE projects SET handover_state='complete' WHERE id=? AND COALESCE(handover_state,'') IN ('ready_for_handover','in_handover')").bind(projectId).run(); }
  catch (e) { if (!missing(e)) throw e; }
  try {
    const { audit } = await import('./phases.js');
    await audit(env, actor, 'handover.session.ended', 'project:' + projectId, 'session:' + row.id);
  } catch { /* audit is optional */ }
  return { ok: true, id: row.id, recap_text: recap.text, message_id: messageId, drafts };
}

export async function saveFeatureMap(env, projectId, input = {}) {
  const id = Number(projectId) || 0;
  const project = await first(env, 'SELECT id FROM projects WHERE id=?', id);
  if (!project) return { error: 'Not found', status: 404 };
  let map = null;
  if (input.feature_map) {
    try { map = normalizeFeatureMap(input.feature_map); }
    catch (e) { return { error: e.message || 'Feature map must be a JSON object', status: e.status || 400 }; }
  }
  const production = input.production_url == null ? null : (publicPreviewUrl(input.production_url) || '');
  try {
    if (map) await env.DB.prepare('UPDATE projects SET feature_map=? WHERE id=?').bind(JSON.stringify(map).slice(0, 20000), id).run();
    if (production != null) await env.DB.prepare('UPDATE projects SET production_url=? WHERE id=?').bind(production || null, id).run();
  } catch (e) {
    if (missing(e)) return { error: 'Handover needs migration 0014_handover', status: 501 };
    throw e;
  }
  try {
    const { audit } = await import('./phases.js');
    await audit(env, 'admin', 'handover.map.updated', 'project:' + id, map ? 'feature map' : 'production url');
  } catch { /* audit is optional */ }
  return { ok: true, id };
}
