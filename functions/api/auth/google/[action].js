import { googleCallback, googleStart } from '../../../_lib/oauth.js';

// GET /api/auth/google/start and /api/auth/google/callback
export async function onRequestGet({ request, env, params }) {
  if (params.action === 'start') return googleStart(request, env);
  if (params.action === 'callback') return googleCallback(request, env);
  return new Response('Not found', { status: 404 });
}
