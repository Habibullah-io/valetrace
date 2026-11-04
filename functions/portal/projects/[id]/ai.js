export function onRequestGet({ params }) {
  const id = String(params.id || '').replace(/\D/g, '');
  if (!id) return new Response('Not found', { status: 404 });
  return Response.redirect(`/portal?tab=assistant&project=${id}`, 302);
}
