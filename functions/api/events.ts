/**
 * A agenda de jogos para o site. A embedtv não manda o cabeçalho de CORS, então
 * a busca passa por aqui. Quando ela não responde (ou é bloqueada pelo provedor
 * local), consulta o endpoint da Cloudflare do Saimo-TV e a lista do monitor:
 * a tela de Eventos não fica vazia por causa de uma fonte fora do ar.
 */
const EMBED = 'https://embedtv.cc/api/events';
const SAIMO_EVENTS = 'https://saimo-tv.pages.dev/api/events';
const MONITOR = 'https://saimo-tv.pages.dev/eventos-extra.json';
const AGENTE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function buscar(url: string, prazoMs: number, exigirItens = true): Promise<string | null> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), prazoMs);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': AGENTE }, signal: controle.signal });
    if (!r.ok) return null;
    const texto = await r.text();
    const dados = JSON.parse(texto);
    if (!Array.isArray(dados)) return null;
    if (exigirItens && dados.length === 0) return null;
    return texto;
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

export async function onRequest(): Promise<Response> {
  const cabecalhos = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=60',
  };
  const [embed, saimo, monitor] = await Promise.all([
    buscar(EMBED, 4500, true),
    buscar(SAIMO_EVENTS, 6000, true),
    buscar(MONITOR, 6000, false),
  ]);
  const corpo = embed ?? saimo ?? monitor;
  if (corpo) return new Response(corpo, { headers: cabecalhos });
  return new Response(JSON.stringify({ error: 'sem agenda' }), {
    status: 502,
    headers: { ...cabecalhos, 'Cache-Control': 'no-store' },
  });
};
