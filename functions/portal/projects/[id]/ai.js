export function onRequestGet({ params, request }) {
  const id = String(params.id || '').replace(/\D/g, '');
  if (!id) return new Response('Not found', { status: 404 });
  return Response.redirect(new URL(`/portal?tab=assistant&project=${id}`, request.url).toString(), 302);
}
