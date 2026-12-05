// Routing Middleware: en cursos.aditron.com.ar la raíz muestra la tienda (/courses/) con 200, sin redirección.
export const config = { matcher: '/' };

export default function middleware(request) {
  const url = new URL(request.url);
  const host = (request.headers.get('host') || url.hostname).toLowerCase();
  if (host === 'cursos.aditron.com.ar' || url.searchParams.has('tiendaprueba')) {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/courses/', request.url).toString() } });
  }
}
