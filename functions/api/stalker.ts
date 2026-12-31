/**
 * Portal Stalker / MAG (Ministra) — Cloudflare Pages Function, também servida
 * pelo servidor Node do fidalGO (server/fidalgoSaimo.js).
 *
 * O portal se identifica pelo MAC address do aparelho e exige, a cada pedido,
 * `Cookie: mac=…` e `Authorization: Bearer <token>` com User-Agent de MAG.
 * O navegador não deixa mandar Cookie nem passar pelo CORS, então o protocolo
 * inteiro roda aqui e o app só faz perguntas simples:
 *
 *   ?acao=testar&portal=…&mac=…       → { ok, nome, expira }
 *   ?acao=canais&portal=…&mac=…       → { ok, canais: [...] }
 *   ?acao=guia&portal=…&mac=…&canal=… → { ok, programas: [...] } (agora e próximos)
 *   ?acao=tocar&portal=…&mac=…&cmd=…  → 302 para /api/proxy?url=<link novo>
 *
 * `tocar` existe porque o link do canal vence em minutos: ele é criado na hora
 * em que o player abre (`create_link`) e entregue já pelo proxy, então o
 * player não sabe que é Stalker. O `cmd` vem em hexadecimal para não conter
 * por acaso "m3u8"/"hls", que mudariam a detecção de formato do player.
 *
 * Arquivo autocontido (sem imports): o fidalgo-build-funcoes.mjs transpila
 * cada função isoladamente para o servidor Node.
 */

const UA_MAG = 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3';
const PRAZO_MS = 15_000;
const MAC_VALIDO = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

interface Sessao { api: string; base: string; token: string; at: number }
/** Token por portal+MAC. Dura enquanto a instância viver; sem ele, refaz o handshake. */
const sessoes = new Map<string, Sessao>();
const SESSAO_MS = 30 * 60 * 1000;

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** `http://host:porta/c/` ou `.../stalker_portal/c/` → base do portal e candidatos de API. */
function enderecos(portal: string): { base: string; apis: string[] } | null {
  let texto = portal.trim();
  if (!/^https?:\/\//i.test(texto)) texto = `http://${texto}`;
  let u: URL;
  try { u = new URL(texto); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const caminho = u.pathname.replace(/\/c\/?$/i, '').replace(/\/(portal\.php|server\/load\.php)$/i, '').replace(/\/+$/, '');
  const base = `${u.protocol}//${u.host}${caminho}`;
  const apis = caminho.toLowerCase().endsWith('stalker_portal')
    ? [`${base}/server/load.php`, `${u.protocol}//${u.host}/portal.php`]
    : [`${base}/portal.php`, `${base}/stalker_portal/server/load.php`, `${base}/server/load.php`];
  return { base, apis };
}

function cabecalhos(base: string, mac: string, token?: string): Record<string, string> {
  const h: Record<string, string> = {
    'User-Agent': UA_MAG,
    'X-User-Agent': 'Model: MAG250; Link: WiFi',
    Referer: `${base}/c/`,
    Cookie: `mac=${encodeURIComponent(mac)}; stb_lang=en; timezone=America%2FSao_Paulo`,
    Accept: '*/*',
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function pedir(url: string, h: Record<string, string>): Promise<{ js?: unknown } | null> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), PRAZO_MS);
  try {
    const r = await fetch(url, { headers: h, signal: controle.signal, redirect: 'follow' });
    if (!r.ok) return null;
    const texto = await r.text();
    try { return JSON.parse(texto) as { js?: unknown }; } catch { return null; }
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

/** Handshake (token) e perfil. O perfil "ativa" o MAC em muitos portais. */
async function abrirSessao(portal: string, mac: string, renovar = false): Promise<Sessao | string> {
  const chave = `${portal}|${mac}`;
  const guardada = sessoes.get(chave);
  if (!renovar && guardada && Date.now() - guardada.at < SESSAO_MS) return guardada;
  const end = enderecos(portal);
  if (!end) return 'Endereço do portal inválido.';
  for (const api of end.apis) {
    const r = await pedir(`${api}?type=stb&action=handshake&token=&JsHttpRequest=1-xml`, cabecalhos(end.base, mac));
    const token = (r?.js as { token?: string } | undefined)?.token;
    if (!token) continue;
    const sessao: Sessao = { api, base: end.base, token, at: Date.now() };
    const perfil = await pedir(
      `${api}?type=stb&action=get_profile&hd=1&stb_type=MAG250&num_banks=2&image_version=218&JsHttpRequest=1-xml`,
      cabecalhos(end.base, mac, token),
    );
    const p = perfil?.js as { status?: number | string; block_msg?: string; msg?: string } | undefined;
    // status 1 com mensagem = MAC não cadastrado ou bloqueado.
    if (p && Number(p.status) === 1 && (p.block_msg || p.msg)) return `O portal recusou este MAC: ${p.block_msg || p.msg}`;
    sessoes.set(chave, sessao);
    return sessao;
  }
  return 'Não consegui falar com o portal. Confira o endereço (ex.: http://servidor:porta/c/).';
}

/** Pedido autenticado; token vencido no meio é renovado uma vez. */
async function chamar(portal: string, mac: string, consulta: string): Promise<unknown | string> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const sessao = await abrirSessao(portal, mac, tentativa > 0);
    if (typeof sessao === 'string') return sessao;
    const r = await pedir(`${sessao.api}?${consulta}&JsHttpRequest=1-xml`, cabecalhos(sessao.base, mac, sessao.token));
    if (r && r.js !== undefined && r.js !== null && r.js !== false) return r.js;
  }
  return 'O portal não respondeu a este pedido.';
}

function logoAbsoluto(logo: string | undefined, base: string): string {
  if (!logo) return '';
  if (/^https?:\/\//i.test(logo)) return logo;
  const origem = new URL(base).origin;
  if (logo.startsWith('/')) return `${origem}${logo}`;
  return `${origem}/stalker_portal/misc/logos/320/${logo}`;
}

/** "ffmpeg http://…" / "ffrt http://…" → só o endereço. */
function limparCmd(cmd: string): string {
  return cmd.replace(/^\s*(ffmpeg|ffrt\d?|auto)\s+/i, '').trim();
}

function deHex(hex: string): string | null {
  if (!/^([0-9a-f]{2})+$/i.test(hex)) return null;
  let bin = '';
  for (let i = 0; i < hex.length; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  try { return decodeURIComponent(escape(bin)); } catch { return bin; }
}

interface CanalStalker {
  id?: string | number; name?: string; number?: string | number; cmd?: string; logo?: string;
  tv_genre_id?: string | number; xmltv_id?: string; tv_archive?: string | number; tv_archive_duration?: string | number;
  censored?: string | number;
}

export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  const acao = url.searchParams.get('acao') || '';
  const portal = url.searchParams.get('portal') || '';
  const mac = (url.searchParams.get('mac') || '').trim().toUpperCase();
  if (!portal) return json({ ok: false, motivo: 'Informe o endereço do portal.' }, 400);
  if (!MAC_VALIDO.test(mac)) return json({ ok: false, motivo: 'MAC inválido. Use o formato 00:1A:79:XX:XX:XX.' }, 400);

  if (acao === 'testar') {
    const sessao = await abrirSessao(portal, mac, true);
    if (typeof sessao === 'string') return json({ ok: false, motivo: sessao });
    const info = await chamar(portal, mac, 'type=account_info&action=get_main_info');
    const i = (typeof info === 'object' && info ? info : {}) as { end_date?: string; phone?: string; fname?: string };
    const fim = i.end_date ? Date.parse(i.end_date.replace(' ', 'T')) : NaN;
    return json({ ok: true, nome: i.fname || '', expira: Number.isFinite(fim) ? fim : null });
  }

  if (acao === 'canais') {
    const [generos, todos] = await Promise.all([
      chamar(portal, mac, 'type=itv&action=get_genres'),
      chamar(portal, mac, 'type=itv&action=get_all_channels'),
    ]);
    if (typeof todos === 'string') return json({ ok: false, motivo: todos });
    const lista = (Array.isArray(todos) ? todos : (todos as { data?: unknown[] })?.data) as CanalStalker[] | undefined;
    if (!Array.isArray(lista)) return json({ ok: false, motivo: 'O portal não entregou a lista de canais.' });
    const nomesGenero = new Map<string, string>();
    if (Array.isArray(generos)) {
      for (const g of generos as Array<{ id?: string | number; title?: string }>) {
        if (g && g.id !== undefined) nomesGenero.set(String(g.id), String(g.title || '').trim());
      }
    }
    const sessao = sessoes.get(`${portal}|${mac}`);
    const base = sessao?.base || enderecos(portal)?.base || portal;
    const canais = lista
      .filter((c) => c && c.cmd && c.name)
      .map((c) => ({
        id: String(c.id ?? ''),
        nome: String(c.name).trim(),
        numero: Number(c.number) || null,
        logo: logoAbsoluto(c.logo, base),
        cmd: String(c.cmd),
        genero: nomesGenero.get(String(c.tv_genre_id ?? '')) || 'Sem categoria',
        epgId: c.xmltv_id || '',
        arquivoDias: Number(c.tv_archive) === 1 ? Number(c.tv_archive_duration) || 0 : 0,
        adulto: Number(c.censored) === 1,
      }));
    return json({ ok: true, canais });
  }

  if (acao === 'guia') {
    const canal = url.searchParams.get('canal') || '';
    if (!/^[\w.-]{1,40}$/.test(canal)) return json({ ok: false, motivo: 'Canal inválido.' }, 400);
    const js = await chamar(portal, mac, `type=itv&action=get_short_epg&ch_id=${encodeURIComponent(canal)}&size=12`);
    const lista = (Array.isArray(js) ? js : (js as { data?: unknown[] } | null)?.data) as
      Array<{ name?: string; descr?: string; start_timestamp?: string | number; stop_timestamp?: string | number }> | undefined;
    const programas = (Array.isArray(lista) ? lista : [])
      .map((p) => ({
        titulo: String(p.name || '').trim(),
        descricao: String(p.descr || '').trim(),
        inicio: Number(p.start_timestamp) * 1000,
        fim: Number(p.stop_timestamp) * 1000,
      }))
      .filter((p) => p.titulo && Number.isFinite(p.inicio) && Number.isFinite(p.fim) && p.fim > p.inicio);
    return json({ ok: true, programas });
  }

  if (acao === 'tocar') {
    const cmd = deHex(url.searchParams.get('cmd') || '');
    if (!cmd) return json({ ok: false, motivo: 'Canal inválido.' }, 400);
    const js = await chamar(portal, mac, `type=itv&action=create_link&cmd=${encodeURIComponent(cmd)}&forced_storage=0&disable_ad=0`);
    const criado = typeof js === 'object' && js ? limparCmd(String((js as { cmd?: string }).cmd || '')) : '';
    if (!/^https?:\/\//i.test(criado)) {
      return json({ ok: false, motivo: typeof js === 'string' ? js : 'O portal não gerou o link do canal.' }, 502);
    }
    // O link novo vai pelo proxy desta mesma origem, com o User-Agent de MAG
    // que muitos servidores Stalker exigem também no vídeo.
    const destino = `${url.origin}/api/proxy?url=${encodeURIComponent(criado)}&ua=${encodeURIComponent(UA_MAG)}`;
    return new Response(null, { status: 302, headers: { ...CORS, Location: destino, 'Cache-Control': 'no-store' } });
  }

  return json({ ok: false, motivo: 'Ação desconhecida.' }, 400);
};
