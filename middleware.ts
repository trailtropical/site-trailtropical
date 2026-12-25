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
    '/acompanhamento-aluno', '/acompanhamento-aluno/:path*',
    '/(.*%.*)', // endereço com letras em código (%61...): sem isto, a página fechada abria por fora
  ],
};

/* /acompanhamento-aluno: página fechada, só para alunos.
   O app (já com login) pede à função "link-acompanhamento" do Supabase um link assinado que vale
   10 minutos: ?acesso=<validade>.<assinatura>. Aqui a assinatura é conferida, vira um cookie de
   30 dias e a página abre. Sem link válido, aparece só o aviso.
   A chave ACOMP_SEGREDO fica nas variáveis da Vercel e do Supabase, nunca no código (repositório público).
   Sem a chave configurada, a página fica fechada para todos. */
const FECHADA = '/acompanhamento-aluno';
// Aberta por decisão do dono (25/dez/2026): quem tem o link entra. Para voltar a fechar, trocar para true.
const TRANCA_LIGADA = false;
const DIAS_COOKIE = 30;
const agora = () => Math.floor(Date.now() / 1000);
const chave = (segredo: string) =>
  crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

async function assina(segredo: string, uso: string, validade: number) {
  const b = await crypto.subtle.sign('HMAC', await chave(segredo), new TextEncoder().encode(`${uso}:${validade}`));
  return `${validade}.${[...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}
async function confere(segredo: string, uso: string, passe: string | null | undefined) {
  const m = /^(\d{10})\.([0-9a-f]{64})$/.exec(passe || '');
  if (!m || Number(m[1]) < agora()) return false;
  const sig = Uint8Array.from(m[2].match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', await chave(segredo), sig, new TextEncoder().encode(`${uso}:${m[1]}`));
}

const AVISO = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Página para alunos</title><link rel="icon" type="image/svg+xml" href="/assets/marca.svg"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Sora:wght@700&display=swap"><link rel="stylesheet" href="/assets/serra.css"></head><body><header class="topo"><span class="marca"><img src="/assets/marca.svg" alt="" width="36" height="36">Corredor Sem Dor</span></header><main><h1>Esta página é só para alunos</h1><p>Abra pelo aplicativo: entre na sua conta, toque no menu e depois em <strong>Acompanhamento individual</strong>.</p><p>Se você acabou de vir do app, o link venceu. É só voltar e tocar de novo.</p></main></body></html>`;

async function paginaFechada(request: Request, url: URL) {
  const segredo = process.env.ACOMP_SEGREDO || '';
  if (segredo) {
    if (await confere(segredo, 'link', url.searchParams.get('acesso'))) {
      const passe = await assina(segredo, 'cookie', agora() + DIAS_COOKIE * 86400);
      return new Response(null, {
        status: 303,
        headers: {
          Location: `${url.origin}${FECHADA}`,
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'Set-Cookie': `acomp=${passe}; Max-Age=${DIAS_COOKIE * 86400}; Path=${FECHADA}; HttpOnly; Secure; SameSite=Lax`,
        },
      });
    }
    const cookie = /(?:^|;\s*)acomp=([^;]+)/.exec(request.headers.get('cookie') || '')?.[1];
    if (await confere(segredo, 'cookie', cookie)) return; // aluno: segue para o arquivo
  }
  return new Response(AVISO, {
    status: 403,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}

export default async function middleware(request: Request) {
  const url = new URL(request.url);
  let real = url.pathname;
  try { real = decodeURIComponent(real); } catch { /* endereço malformado: segue como veio */ }
  real = real.replace(/\/{2,}/g, '/').toLowerCase();
  if (TRANCA_LIGADA && (real === FECHADA || real.startsWith(`${FECHADA}/`))) return paginaFechada(request, url);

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
