// Server-side sign-in check for the /meet room (booking tokens and project invites stay open).
import { meetPageGate } from '../_lib/authgate.js';

export async function onRequest(ctx) {
  const r = await meetPageGate(ctx.request, ctx.env);
  return r || ctx.next();
}
