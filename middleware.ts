// Vendas só pela Guru (desde 2026-12-07; a Hotmart está pausada).
// Todas as entradas de LP que levavam à Hotmart redirecionam para as LPs da Guru:
//   /lp-v1, /lp-a               → /lp-b
//   /lp-v1-aberta, /lp-a-aberta → /lp-b-aberta
// Vale com ou sem barra final e com /index.html. A query string (UTMs, fbclid, sck)
// é preservada. Redirect 307 (temporário) para facilitar uma eventual volta da Hotmart.
// O cookie co_variant do antigo A/B 70/30 é apagado.

const ENTRADAS = ['/lp-v1', '/lp-v1-aberta', '/lp-a', '/lp-a-aberta'];

// A Vercel exige matcher literal (analisado estaticamente no build).
export const config = {
  matcher: [
    '/lp-v1', '/lp-v1/', '/lp-v1/index.html',
    '/lp-v1-aberta', '/lp-v1-aberta/', '/lp-v1-aberta/index.html',
    '/lp-a', '/lp-a/', '/lp-a/index.html',
    '/lp-a-aberta', '/lp-a-aberta/', '/lp-a-aberta/index.html',
  ],
};

export default function middleware(request: Request) {
  const url = new URL(request.url);
  const caminho = url.pathname
    .toLowerCase()
    .replace(/\/index\.html$/, '')
    .replace(/\/+$/, '');

  if (!ENTRADAS.includes(caminho)) return; // segue para o arquivo estático

  url.pathname = caminho.endsWith('-aberta') ? '/lp-b-aberta' : '/lp-b';

  return new Response(null, {
    status: 307,
    headers: {
      Location: url.toString(),
      'Cache-Control': 'no-store',
      'Set-Cookie': 'co_variant=; Max-Age=0; Path=/',
    },
  });
}
