/**
 * Contas de portal Stalker / MAG: um portal e o MAC address cadastrado nele.
 *
 * O protocolo (token, cookie de MAC, User-Agent de MAG) roda no servidor, em
 * `functions/api/stalker.ts`; daqui só saem perguntas simples para
 * `/api/stalker`. O link de cada canal vence em minutos, então a fonte do
 * canal aponta para `/api/stalker?acao=tocar…`, que cria o link na hora e
 * redireciona para o proxy: o player abre como qualquer outro canal.
 *
 * Mesmo desenho das contas Xtream (services/xtream.ts): contas no
 * localStorage, canais no IndexedDB por conta, renovados a cada 12 h,
 * estado único compartilhado pelos componentes.
 */
import { useSyncExternalStore } from 'react';
import type { Channel, ChannelSource } from '../types/channel';
import { proxyBase } from '../utils/streamUrl';
import type { WorkerProgramme } from '../workers/epgWorker';
import * as armazem from './armazem';
import { registrarProvedorDeGuia } from './epgService';
import { ehCategoriaAdulta } from './xtream';

export interface ContaStalker {
  id: string;
  nome: string;
  portal: string;
  mac: string;
  expira: number | null;
  totalCanais: number;
  atualizadaEm: number;
}

interface CanalDoServidor {
  id: string; nome: string; numero: number | null; logo: string; cmd: string;
  genero: string; epgId: string; arquivoDias: number; adulto: boolean;
}

interface CacheCanais { at: number; canais: Channel[] }

const CHAVE_CONTAS = 'fidalgo-stalker-contas';
const EVENTO = 'fidalgo-stalker-mudou';
const EVENTO_INFO = 'fidalgo-stalker-info';
const VALIDADE_MS = 12 * 60 * 60 * 1000;
const PRAZO_MS = 30_000;

// ============================================================
// Entrada
// ============================================================

/** Aceita `001a79aabbcc`, `00-1A-79-AA-BB-CC`… e devolve `00:1A:79:AA:BB:CC`. Nulo se não for MAC. */
export function normalizarMac(texto: string): string | null {
  const hex = (texto || '').replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (hex.length !== 12) return null;
  return hex.match(/.{2}/g)!.join(':');
}

/** Portal no formato `http(s)://host[:porta][/caminho]/c/`. Nulo se não parece endereço. */
export function normalizarPortal(texto: string): string | null {
  let s = (texto || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  try {
    const u = new URL(s);
    if (!u.hostname || (!u.hostname.includes('.') && u.hostname !== 'localhost')) return null;
    const caminho = u.pathname.replace(/\/(portal\.php|server\/load\.php)$/i, '').replace(/\/c\/?$/i, '').replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${caminho}/c/`;
  } catch {
    return null;
  }
}

function hex(texto: string): string {
  // UTF-8 em hexadecimal, em ES5 (sem TextEncoder).
  const utf8 = unescape(encodeURIComponent(texto));
  let saida = '';
  for (let i = 0; i < utf8.length; i++) {
    const h = utf8.charCodeAt(i).toString(16);
    saida += h.length === 1 ? `0${h}` : h;
  }
  return saida;
}

function consulta(conta: Pick<ContaStalker, 'portal' | 'mac'>, acao: string, extra = ''): string {
  return `${proxyBase()}/api/stalker?acao=${acao}&portal=${encodeURIComponent(conta.portal)}&mac=${encodeURIComponent(conta.mac)}${extra}`;
}

async function pedir<T>(url: string, sinal?: AbortSignal): Promise<T> {
  const controle = new AbortController();
  const relogio = window.setTimeout(() => controle.abort(), PRAZO_MS);
  const repassar = () => controle.abort();
  sinal?.addEventListener('abort', repassar);
  try {
    const r = await fetch(url, { signal: controle.signal, cache: 'no-store' });
    const texto = await r.text();
    try {
      return JSON.parse(texto) as T;
    } catch {
      // HTML no lugar de JSON = o servidor do FidalGO ainda não tem a rota /api/stalker.
      throw new Error(r.ok ? 'resposta inesperada do servidor' : `HTTP ${r.status}`);
    }
  } finally {
    window.clearTimeout(relogio);
    sinal?.removeEventListener('abort', repassar);
  }
}

// ============================================================
// Contas
// ============================================================

export function listarContas(): ContaStalker[] {
  try {
    const bruto = localStorage.getItem(CHAVE_CONTAS);
    const lista = bruto ? (JSON.parse(bruto) as ContaStalker[]) : [];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function salvarContas(contas: ContaStalker[], evento: string = EVENTO): void {
  try {
    localStorage.setItem(CHAVE_CONTAS, JSON.stringify(contas));
  } catch (erro) {
    console.error('[stalker] não consegui salvar as contas:', erro);
  }
  window.dispatchEvent(new Event(evento));
}

function atualizarConta(id: string, mudanca: Partial<ContaStalker>): void {
  salvarContas(listarContas().map((c) => (c.id === id ? { ...c, ...mudanca } : c)), EVENTO_INFO);
}

/** Testa o portal com o MAC e salva. Devolve a conta salva ou o motivo da recusa. */
export async function adicionarConta(dados: { portal: string; mac: string; nome?: string }): Promise<ContaStalker | string> {
  const portal = normalizarPortal(dados.portal);
  if (!portal) return 'Endereço do portal inválido.';
  const mac = normalizarMac(dados.mac);
  if (!mac) return 'MAC inválido. Use o formato 00:1A:79:XX:XX:XX.';
  let teste: { ok: boolean; motivo?: string; nome?: string; expira?: number | null };
  try {
    teste = await pedir(consulta({ portal, mac }, 'testar'));
  } catch (erro) {
    console.warn('[stalker] teste falhou:', erro);
    return 'Não consegui falar com o servidor do FidalGO. Ele precisa estar ligado e atualizado (rota /api/stalker).';
  }
  if (!teste.ok) return teste.motivo || 'O portal recusou este MAC.';
  const existentes = listarContas();
  const repetida = existentes.find((c) => c.portal === portal && c.mac === mac);
  const conta: ContaStalker = {
    id: repetida?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    nome: (dados.nome || '').trim() || new URL(portal).hostname,
    portal,
    mac,
    expira: teste.expira ?? null,
    totalCanais: repetida?.totalCanais ?? 0,
    atualizadaEm: repetida?.atualizadaEm ?? 0,
  };
  salvarContas(repetida ? existentes.map((c) => (c.id === conta.id ? conta : c)) : [...existentes, conta]);
  return conta;
}

export async function removerConta(id: string): Promise<void> {
  salvarContas(listarContas().filter((c) => c.id !== id));
  await armazem.apagar(chaveCanais(id));
}

// ============================================================
// Canais
// ============================================================

function chaveCanais(id: string): string {
  return `stalker-canais-${id}`;
}

function montarCanal(conta: ContaStalker, c: CanalDoServidor): Channel | null {
  if (!c.id || !c.nome || !c.cmd) return null;
  const tocar = consulta(conta, 'tocar', `&cmd=${hex(c.cmd)}`);
  // O formato só se sabe quando o link é criado: as duas fontes deixam o
  // fallback do player achar o certo (o final decide MPEG-TS ou HLS).
  const sources: ChannelSource[] = [
    { url: `${tocar}&x=.ts`, name: 'MPEG-TS' },
    { url: `${tocar}&x=.m3u8`, name: 'HLS' },
  ];
  const canal: Channel = {
    id: `stk-${conta.id}-${c.id}`,
    name: c.nome,
    url: sources[0].url,
    logo: c.logo,
    category: c.genero || 'Sem categoria',
    channelNumber: c.numero ?? undefined,
    sources,
    origem: `stalker:${conta.id}`,
  };
  if (c.epgId) canal.epgId = c.epgId;
  if (c.adulto || ehCategoriaAdulta(canal.category || '')) canal.restrito = true;
  return canal;
}

export async function canaisEmCache(conta: ContaStalker): Promise<CacheCanais | null> {
  const cache = await armazem.ler<CacheCanais>(chaveCanais(conta.id));
  return cache && Array.isArray(cache.canais) ? cache : null;
}

export async function baixarCanais(conta: ContaStalker, sinal?: AbortSignal): Promise<Channel[]> {
  const r = await pedir<{ ok: boolean; motivo?: string; canais?: CanalDoServidor[] }>(consulta(conta, 'canais'), sinal);
  if (!r.ok || !Array.isArray(r.canais)) throw new Error(r.motivo || 'o portal não entregou os canais');
  const canais: Channel[] = [];
  for (const bruto of r.canais) {
    const canal = montarCanal(conta, bruto);
    if (canal) canais.push(canal);
  }
  const agora = Date.now();
  const cache: CacheCanais = { at: agora, canais };
  await armazem.gravar(chaveCanais(conta.id), cache);
  atualizarConta(conta.id, { totalCanais: canais.length, atualizadaEm: agora });
  return canais;
}

export async function atualizarAgora(id: string): Promise<number> {
  const conta = listarContas().find((c) => c.id === id);
  if (!conta) return 0;
  const canais = await baixarCanais(conta);
  window.dispatchEvent(new Event(EVENTO));
  return canais.length;
}

// ============================================================
// Guia do portal (sob demanda, só os canais que aparecem na tela)
// ============================================================

function guiaDoPortal(canal: Channel): Promise<WorkerProgramme[] | null> | null {
  if (!canal.origem?.startsWith('stalker:')) return null;
  const conta = listarContas().find((c) => c.id === canal.origem!.slice('stalker:'.length));
  if (!conta) return null;
  const prefixo = `stk-${conta.id}-`;
  if (!canal.id.startsWith(prefixo)) return null;
  const idNoPortal = canal.id.slice(prefixo.length);
  type Resposta = { ok: boolean; programas?: Array<{ titulo: string; descricao: string; inicio: number; fim: number }> };
  return pedir<Resposta>(consulta(conta, 'guia', `&canal=${encodeURIComponent(idNoPortal)}`))
    .then((r) => {
      if (!r.ok || !r.programas?.length) return null;
      const lista = r.programas
        .map((p) => ({ title: p.titulo, description: p.descricao || undefined, category: '', start: p.inicio, stop: p.fim }))
        .sort((a, b) => a.start - b.start);
      // Sem sobreposição: o guia procura o programa atual por busca binária.
      for (let i = 1; i < lista.length; i++) if (lista[i].start < lista[i - 1].stop) lista[i - 1].stop = lista[i].start;
      return lista.filter((p) => p.stop > p.start);
    })
    .catch(() => null);
}

registrarProvedorDeGuia(guiaDoPortal);

// ============================================================
// Para as telas
// ============================================================

export function aoMudar(fn: () => void, tambemInfo = false): () => void {
  const porStorage = (e: StorageEvent) => { if (e.key === CHAVE_CONTAS && tambemInfo) fn(); };
  window.addEventListener(EVENTO, fn);
  if (tambemInfo) window.addEventListener(EVENTO_INFO, fn);
  window.addEventListener('storage', porStorage);
  return () => {
    window.removeEventListener(EVENTO, fn);
    window.removeEventListener(EVENTO_INFO, fn);
    window.removeEventListener('storage', porStorage);
  };
}

const VAZIO: Channel[] = [];
let compartilhados: Channel[] = VAZIO;
let carregouUmaVez = false;
let controleAtual: AbortController | null = null;
const assinantes = new Set<() => void>();

function publicarParaTodos(canais: Channel[]): void {
  compartilhados = canais;
  assinantes.forEach((fn) => fn());
}

function recarregar(): void {
  carregouUmaVez = true;
  controleAtual?.abort();
  const controle = new AbortController();
  controleAtual = controle;
  const contas = listarContas();
  if (!contas.length) { publicarParaTodos(VAZIO); return; }
  const porConta = new Map<string, Channel[]>();
  const publicar = () => {
    if (controle.signal.aborted) return;
    const todos: Channel[] = [];
    contas.forEach((c) => { const l = porConta.get(c.id); if (l) todos.push(...l); });
    publicarParaTodos(todos.length ? todos : VAZIO);
  };
  contas.forEach((conta) => {
    void canaisEmCache(conta).then((cache) => {
      if (controle.signal.aborted) return;
      if (cache) { porConta.set(conta.id, cache.canais); publicar(); }
      if (cache && Date.now() - cache.at < VALIDADE_MS) return;
      baixarCanais(conta, controle.signal)
        .then((lista) => { porConta.set(conta.id, lista); publicar(); })
        .catch((erro) => { if (!controle.signal.aborted) console.warn(`[stalker] ${conta.nome}: não atualizou`, erro); });
    });
  });
}

if (typeof window !== 'undefined') aoMudar(() => { if (carregouUmaVez) recarregar(); });

function assinar(aviso: () => void): () => void {
  assinantes.add(aviso);
  if (!carregouUmaVez) recarregar();
  return () => { assinantes.delete(aviso); };
}

function foto(): Channel[] {
  return compartilhados;
}

/** Os canais de todas as contas Stalker, compartilhados entre os componentes. */
export function useCanaisStalker(): Channel[] {
  return useSyncExternalStore(assinar, foto, foto);
}

/** Só para testes. */
export const _paraTeste = { hex, montarCanal, guiaDoPortal };
