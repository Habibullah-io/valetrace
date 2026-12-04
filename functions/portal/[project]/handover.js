export function onRequest({ params, request }) {
  const project = String(params.project || '');
  if (!/^\d+$/.test(project)) return new Response('Unknown project', { status: 404 });
  const url = new URL('/portal/handover/', request.url);
  url.searchParams.set('project', project);
  return Response.redirect(url.toString(), 302);
}
