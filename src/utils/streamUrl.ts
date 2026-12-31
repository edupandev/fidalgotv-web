/**
 * Endereços de reprodução que o navegador consegue abrir.
 */

import type { ChannelSource } from '../types/channel';
import { httpsFirst } from './sourceOrder';
import { ehAppDaTv, hlsNativo } from '../plataforma/tv';

export function isDash(url: string): boolean {
  return url.toLowerCase().includes('.mpd');
}

export function isHls(url: string): boolean {
  const lower = url.toLowerCase();
  const path = lower.split('?')[0];
  return (
    lower.includes('.m3u8') ||
    lower.includes('hls-proxy') ||
    /(^|[=/_.?&%-])(m3u8|hls)($|[=/_.?&%-])/i.test(lower) ||
    path.endsWith('.txt') ||
    lower.includes('dadinhodetapioca.fun')
  );
}

/** Fluxo MPEG-TS cru, servido sem playlist. */
export function isMpegTs(url: string): boolean {
  return /\.ts(\?|$)/i.test(url);
}

/**
 * Só o conteúdo misto ou servidores que redirecionam HTTPS -> HTTP / não enviam CORS
 * precisam passar obrigatoriamente pelo proxy no navegador.
 */
export function needsProxy(source: ChannelSource | { url: string }): boolean {
  const src = source as Partial<ChannelSource>;
  if (src.referer || src.userAgent) return true;
  if (precisaComecarPeloProxy(source as ChannelSource)) return true;

  const lowerUrl = (source.url || '').toLowerCase();
  const path = lowerUrl.split('?')[0];

  const obrigatorioProxy = (
    path.endsWith('.txt') ||
    lowerUrl.includes('dadinhodetapioca.fun') ||
    lowerUrl.includes('fenixflix.fenixhub.online/r/') ||
    lowerUrl.includes('oneplayer.site') ||
    lowerUrl.includes('nelsonflix') ||
    lowerUrl.includes('rfc-infinite.top') ||
    lowerUrl.includes('zunderflix.lat') ||
    lowerUrl.includes('pixel-sus-4k-image.com') ||
    lowerUrl.includes('dbonline.tech-cdn.top') ||
    lowerUrl.includes('blackbr.store') ||
    lowerUrl.includes('dafonte.uk') ||
    lowerUrl.includes('zjo.lat') ||
    hostsSemCors().some((h) => lowerUrl.includes(h.toLowerCase()))
  );
  if (obrigatorioProxy) return true;

  if (ehAppDaTv()) return false;
  if (source.url.includes('s23-cloudfront-net.lat')) return false;
  return source.url.startsWith('http://');
}

export function proxyBase(): string {
  const injetado = (globalThis as { __SAIMO_PROXY__?: string }).__SAIMO_PROXY__;
  if (injetado) return injetado;
  const externo = import.meta.env.VITE_PROXY_BASE;
  if (externo) return externo.replace(/\/$/, '');
  if (ehAppDaTv()) return PROXY_PRINCIPAL;
  if (typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null' && !window.location.origin.startsWith('file:')) {
    return window.location.origin;
  }
  const principal = PROXY_PRINCIPAL;
  if (proxyPrincipalCaido && principal !== PROXY_RESERVA) return PROXY_RESERVA;
  return principal;
}

// fidalGO: o proxy é sempre o do servidor fidalGO (server.js → /api/proxy).
const PROXY_PRINCIPAL = 'https://fidalgotv.ngrok.app';
const PROXY_RESERVA = 'https://fidalgotv.ngrok.app';
let proxyPrincipalCaido = false;

export async function sondarProxy(): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const base = ehAppDaTv() ? PROXY_PRINCIPAL : window.location.origin;
  if (!/^https?:/.test(base) || base === PROXY_RESERVA) { proxyPrincipalCaido = false; return; }
  try {
    const r = await fetch(`${base}/api/proxy`, { cache: 'no-store' });
    const tipo = r.headers.get('content-type') || '';
    proxyPrincipalCaido = tipo.includes('text/html');
  } catch {
    // Sem rede ou bloqueio: não dá para dizer que o proxy caiu.
  }
}

/**
 * O proxy em uso consegue buscar fontes http?
 *
 * O proxy da Cloudflare (site em *.pages.dev) leva 403 dos CDNs http, que
 * recusam a faixa de IPs dela — por isso o site desistia de fonte http na hora.
 * O servidor do fidalGO (fidalgotv.ngrok.app, ou o próprio servidor local)
 * sai pela internet da casa e busca essas fontes normalmente (medido em
 * 10/11/2026: 7 a 71 Mbit/s pelos canais 24 Horas do 64.31.23.207).
 */
export function proxyAtendeHttp(): boolean {
  try {
    const host = new URL(proxyBase()).host.toLowerCase();
    if (host.endsWith('.pages.dev') || host.endsWith('.workers.dev')) return false;
    return host.includes('ngrok') || host.startsWith('localhost') || host.startsWith('127.0.0.1') || host === new URL(PROXY_PRINCIPAL).host;
  } catch {
    return false;
  }
}

/** Endereço do proxy desta origem para uma fonte, com os cabeçalhos dela. */
export function proxyUrl(source: ChannelSource): string {
  const base = proxyBase();
  let out = `${base}/api/proxy?url=${encodeURIComponent(source.url)}`;
  if (source.referer) out += `&referer=${encodeURIComponent(source.referer)}`;
  if (source.userAgent) out += `&ua=${encodeURIComponent(source.userAgent)}`;
  return out;
}

/** Endereço a entregar ao player: o proxy quando obrigatório, a origem quando não. */
export function playableUrl(source: ChannelSource): string {
  return needsProxy(source) ? proxyUrl(source) : source.url;
}

/** Uma tentativa de reprodução: a mesma fonte, por um caminho ou pelo outro. */
export interface Attempt {
  source: ChannelSource;
  url: string;
  viaProxy: boolean;
  /** Na TV: entrega o endereço ao decodificador da própria TV (HLS nativo), sem hls.js. */
  nativo?: boolean;
}

const CHAVE_SEM_CORS = 'saimo-sem-cors';

function hostsSemCors(): string[] {
  try {
    const bruto = localStorage.getItem(CHAVE_SEM_CORS);
    return bruto ? (JSON.parse(bruto) as string[]) : ['jmp2.uk', 'pluto.tv', 'zunderflix.lat', 'fenixflix.fenixhub.online'];
  } catch { return ['jmp2.uk', 'pluto.tv', 'zunderflix.lat', 'fenixflix.fenixhub.online']; }
}

/** Anota que este endereço não abre direto, só pelo proxy. */
export function marcarSemCors(url: string): void {
  try {
    const host = new URL(url).host;
    const lista = hostsSemCors();
    if (lista.includes(host)) return;
    localStorage.setItem(CHAVE_SEM_CORS, JSON.stringify([...lista, host].slice(-100)));
  } catch { /* endereço estranho ou armazenamento bloqueado */ }
}

function precisaComecarPeloProxy(source: ChannelSource): boolean {
  if (source.referer || source.userAgent) return true;
  try {
    const host = new URL(source.url).host.toLowerCase();
    if (
      host.includes('jmp2.uk') ||
      host.includes('pluto.tv') ||
      host.includes('zunderflix.lat') ||
      host.includes('oneplayer.site') ||
      host.includes('nelsonflix') ||
      host.includes('rfc-infinite.top')
    ) return true;
    if (source.url.includes('fenixflix.fenixhub.online/r/')) return true;
    return hostsSemCors().some((sem) => host.includes(sem.toLowerCase()));
  } catch { return false; }
}

export function buildAttempts(sources: ChannelSource[]): Attempt[] {
  const out: Attempt[] = [];
  const tv = ehAppDaTv();
  for (const source of httpsFirst(sources)) {
    const semCors = precisaComecarPeloProxy(source);
    if (semCors) {
      out.push({ source, url: proxyUrl(source), viaProxy: true });
      continue;
    }
    if (tv) out.push({ source, url: source.url, viaProxy: false });
    if (tv && isHls(source.url) && hlsNativo()) out.push({ source, url: source.url, viaProxy: false, nativo: true });
    if (!tv && !needsProxy(source)) {
      out.push({ source, url: source.url, viaProxy: false });
    }
    out.push({ source, url: proxyUrl(source), viaProxy: true });
  }
  return out;
}

export function fixNestedPath(manifestUrl: string, requestUrl: string): string {
  let manifest: URL;
  let request: URL;
  try {
    manifest = new URL(manifestUrl);
    request = new URL(requestUrl);
  } catch {
    return requestUrl;
  }

  if (request.pathname === manifest.pathname) return requestUrl;
  if (manifest.protocol !== request.protocol || manifest.host !== request.host) return requestUrl;

  const rawQuery = manifest.search.replace(/^\?/, '');
  const nestedValue = rawQuery
    .split('&')
    .find((part) => part.startsWith('url='))
    ?.slice('url='.length);
  if (!nestedValue) return requestUrl;

  let nestedPath: string;
  try {
    nestedPath = new URL(decodeURIComponent(nestedValue)).pathname;
  } catch {
    return requestUrl;
  }

  const manifestDir = manifest.pathname.slice(0, manifest.pathname.lastIndexOf('/') + 1);
  const nestedDir = nestedPath.slice(0, nestedPath.lastIndexOf('/') + 1);
  if (!manifestDir || !nestedDir) return requestUrl;
  if (!request.pathname.startsWith(manifestDir)) return requestUrl;

  const corrected = nestedDir + request.pathname.slice(manifestDir.length);
  return `${request.protocol}//${request.host}${corrected}${request.search}${request.hash}`;
}

export function hexToBase64Url(hex: string): string {
  const clean = hex.replace(/-/g, '').trim();
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
  }
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
