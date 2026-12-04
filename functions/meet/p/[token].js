export function onRequest({ params, request }) {
  const token = String(params.token || '');
  if (!/^[a-f0-9]{48}$/i.test(token)) return new Response('Invalid meeting link', { status: 404 });
  const url = new URL('/meet', request.url);
  url.searchParams.set('invite', token);
  return Response.redirect(url.toString(), 302);
}
