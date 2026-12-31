/**
 * Contas Xtream Codes: login num painel IPTV e os canais ao vivo dele.
 *
 * Só os canais ao vivo entram: filmes e séries do FidalGO vêm dos addons do
 * Stremio (regra do GUIA_PROJETO_AGENTES_IA.md), então o VOD do painel fica
 * de fora de propósito.
 *
 * As contas (poucas, pequenas) ficam no localStorage; os canais (milhares)
 * ficam no IndexedDB, por conta, e são rebuscados a cada 12 h ou quando a
 * pessoa pede. O painel costuma ser http e não manda CORS, então cada pedido
 * tenta direto e, não dando, vai pelo /api/proxy do servidor FidalGO.
 */
import { useSyncExternalStore } from 'react';
import type { Channel, ChannelSource } from '../types/channel';
import { proxyUrl } from '../utils/streamUrl';
import type { WorkerProgramme } from '../workers/epgWorker';
import * as armazem from './armazem';
import { registrarProvedorDeGuia } from './epgService';
import { duracaoEmMinutos, formatarInicio, registrarProvedorDeArquivo } from './catchup';

export interface ContaXtream {
  id: string;
  nome: string;
  servidor: string;
  usuario: string;
  senha: string;
  /** Formatos que o painel entrega, na ordem em que viram fontes do canal. */
  formatos: Array<'m3u8' | 'ts'>;
  /** Vencimento da assinatura (ms), quando o painel informa. */
  expira: number | null;
  maxConexoes: number | null;
  totalCanais: number;
  atualizadaEm: number;
  /**
   * Diferença (ms) entre o relógio local do servidor e o UTC. O endereço de
   * timeshift do Xtream usa a hora local do servidor; contas salvas antes
   * desta versão não têm e ganham na próxima atualização dos canais.
   */
  fusoMs?: number | null;
}

export type DadosLogin = Pick<ContaXtream, 'servidor' | 'usuario' | 'senha'> & { nome?: string };

export type ResultadoTeste =
  | { ok: true; formatos: ContaXtream['formatos']; expira: number | null; maxConexoes: number | null; status: string; fusoMs: number | null }
  | { ok: false; motivo: string };

interface InfoServidor { time_now?: string; timestamp_now?: number | string; timezone?: string }

/**
 * Fuso do servidor a partir dos dois relógios que o painel manda: `time_now`
 * (hora local, "AAAA-MM-DD HH:MM:SS") e `timestamp_now` (UTC). Sem depender
 * de Intl com timeZone, que as TVs antigas não têm. Arredonda a 15 min.
 */
export function fusoDoServidor(info: InfoServidor | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(info?.time_now || ''));
  const ts = Number(info?.timestamp_now);
  if (!m || !Number.isFinite(ts) || ts <= 0) return null;
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
  const quinze = 15 * 60 * 1000;
  const fuso = Math.round((local - ts * 1000) / quinze) * quinze;
  return Math.abs(fuso) <= 14 * 60 * 60 * 1000 ? fuso : null;
}

interface InfoUsuario {
  auth?: number | string;
  status?: string;
  exp_date?: string | number | null;
  max_connections?: string | number | null;
  allowed_output_formats?: string[];
  message?: string;
}

interface CategoriaXtream { category_id: string | number; category_name: string }

interface CanalXtream {
  num?: number | string;
  name?: string;
  stream_id: number | string;
  stream_icon?: string;
  epg_channel_id?: string | null;
  category_id?: string | number | null;
  tv_archive?: number | string;
  tv_archive_duration?: number | string;
}

interface CacheCanais { at: number; canais: Channel[] }

const CHAVE_CONTAS = 'fidalgo-xtream-contas';
const EVENTO = 'fidalgo-xtream-mudou';
const EVENTO_INFO = 'fidalgo-xtream-info';
const VALIDADE_MS = 12 * 60 * 60 * 1000;
const PRAZO_MS = 20_000;
/** Categorias que o controle parental esconde. */
const ADULTO = /(adult|xxx|\+ ?18|18 ?\+|adulto|er[oó]tic|porn|hot ?club|playboy|sexy)/i;

/** Categoria de painel que só aparece com o controle parental liberado (Xtream e Stalker). */
export function ehCategoriaAdulta(nome: string): boolean {
  return ADULTO.test(nome);
}

// ============================================================
// Endereço do painel
// ============================================================

/** Servidor no formato `http(s)://host[:porta]`, sem barra no fim. Nulo se não parece endereço. */
export function normalizarServidor(texto: string): string | null {
  let s = (texto || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  try {
    const u = new URL(s);
    if (!u.hostname || (!u.hostname.includes('.') && u.hostname !== 'localhost')) return null;
    // Caminhos que o painel usa (/player_api.php, /get.php, /c/) não fazem parte do servidor.
    const caminho = u.pathname.replace(/\/(player_api\.php|get\.php|xmltv\.php|panel_api\.php|c)\/?$/i, '').replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${caminho}`;
  } catch {
    return null;
  }
}

/**
 * Lê um link M3U de painel (`.../get.php?username=X&password=Y&type=m3u_plus`)
 * e devolve servidor, usuário e senha. Nulo quando o texto não é desse tipo.
 */
export function interpretarLinkM3u(texto: string): DadosLogin | null {
  const s = (texto || '').trim();
  if (!/[?&]username=/i.test(s) || !/[?&]password=/i.test(s)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `http://${s}`);
    const usuario = u.searchParams.get('username');
    const senha = u.searchParams.get('password');
    const servidor = normalizarServidor(`${u.protocol}//${u.host}${u.pathname}`);
    if (!usuario || !senha || !servidor) return null;
    return { servidor, usuario, senha };
  } catch {
    return null;
  }
}

function api(conta: Pick<ContaXtream, 'servidor' | 'usuario' | 'senha'>, acao?: string): string {
  const base = `${conta.servidor}/player_api.php?username=${encodeURIComponent(conta.usuario)}&password=${encodeURIComponent(conta.senha)}`;
  return acao ? `${base}&action=${acao}` : base;
}

// ============================================================
// Rede: direto e, não dando, pelo proxy
// ============================================================

function comPrazo(sinal?: AbortSignal): { sinal: AbortSignal; soltar: () => void } {
  const controle = new AbortController();
  const relogio = window.setTimeout(() => controle.abort(), PRAZO_MS);
  const repassar = () => controle.abort();
  if (sinal) {
    if (sinal.aborted) controle.abort();
    else sinal.addEventListener('abort', repassar);
  }
  return {
    sinal: controle.signal,
    soltar: () => { window.clearTimeout(relogio); sinal?.removeEventListener('abort', repassar); },
  };
}

async function pedirJson<T>(url: string, sinal?: AbortSignal): Promise<T> {
  // Página https não pode pedir http (conteúdo misto): vai direto ao proxy.
  const paginaSegura = typeof location !== 'undefined' && location.protocol === 'https:';
  const caminhos = paginaSegura && url.startsWith('http://')
    ? [proxyUrl({ url })]
    : [url, proxyUrl({ url })];
  let ultimoErro: unknown = null;
  for (const caminho of caminhos) {
    const { sinal: s, soltar } = comPrazo(sinal);
    try {
      const resposta = await fetch(caminho, { signal: s, cache: 'no-store' });
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      const texto = await resposta.text();
      // Alguns painéis respondem HTML (página de erro, Cloudflare) com status 200.
      return JSON.parse(texto) as T;
    } catch (erro) {
      if (sinal?.aborted) throw erro;
      ultimoErro = erro;
    } finally {
      soltar();
    }
  }
  throw ultimoErro instanceof Error ? ultimoErro : new Error('falha de rede');
}

// ============================================================
// Contas
// ============================================================

export function listarContas(): ContaXtream[] {
  try {
    const bruto = localStorage.getItem(CHAVE_CONTAS);
    const lista = bruto ? (JSON.parse(bruto) as ContaXtream[]) : [];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

/**
 * `EVENTO` = contas entraram ou saíram (os canais são recarregados);
 * `EVENTO_INFO` = só mudou contagem/data de uma conta (a tela de Ajustes
 * redesenha). Separados porque recarregar os canais a cada contagem nova
 * cancelaria o download das outras contas no meio.
 */
function salvarContas(contas: ContaXtream[], evento: string = EVENTO): void {
  try {
    localStorage.setItem(CHAVE_CONTAS, JSON.stringify(contas));
  } catch (erro) {
    console.error('[xtream] não consegui salvar as contas:', erro);
  }
  window.dispatchEvent(new Event(evento));
}

function atualizarConta(id: string, mudanca: Partial<ContaXtream>): void {
  salvarContas(listarContas().map((c) => (c.id === id ? { ...c, ...mudanca } : c)), EVENTO_INFO);
}

function numero(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Confere usuário e senha no painel, sem salvar nada. */
export async function testarConta(dados: DadosLogin, sinal?: AbortSignal): Promise<ResultadoTeste> {
  const servidor = normalizarServidor(dados.servidor);
  if (!servidor) return { ok: false, motivo: 'Endereço do servidor inválido.' };
  if (!dados.usuario.trim() || !dados.senha.trim()) return { ok: false, motivo: 'Preencha usuário e senha.' };
  let resposta: { user_info?: InfoUsuario; server_info?: InfoServidor };
  try {
    resposta = await pedirJson(api({ servidor, usuario: dados.usuario.trim(), senha: dados.senha.trim() }), sinal);
  } catch (erro) {
    if (sinal?.aborted) return { ok: false, motivo: 'Cancelado.' };
    console.warn('[xtream] teste falhou:', erro);
    return { ok: false, motivo: 'Não consegui falar com o servidor. Confira o endereço e a porta.' };
  }
  const info = resposta?.user_info;
  if (!info || Number(info.auth) !== 1) {
    return { ok: false, motivo: info?.message || 'Usuário ou senha recusados pelo servidor.' };
  }
  const status = String(info.status || 'Active');
  if (/expired|banned|disabled/i.test(status)) {
    return { ok: false, motivo: `A conta está ${status === 'Expired' ? 'vencida' : 'bloqueada'} no servidor.` };
  }
  const permitidos = (info.allowed_output_formats || []).map((f) => String(f).toLowerCase());
  const formatos: ContaXtream['formatos'] = [];
  if (!permitidos.length || permitidos.includes('m3u8')) formatos.push('m3u8');
  if (!permitidos.length || permitidos.includes('ts')) formatos.push('ts');
  const exp = numero(info.exp_date);
  return {
    ok: true,
    formatos: formatos.length ? formatos : ['m3u8', 'ts'],
    expira: exp ? exp * 1000 : null,
    maxConexoes: numero(info.max_connections),
    status,
    fusoMs: fusoDoServidor(resposta.server_info),
  };
}

/** Testa e salva a conta. Devolve a conta salva ou o motivo da recusa. */
export async function adicionarConta(dados: DadosLogin, sinal?: AbortSignal): Promise<ContaXtream | string> {
  const teste = await testarConta(dados, sinal);
  if (!teste.ok) return teste.motivo;
  const servidor = normalizarServidor(dados.servidor) as string;
  const usuario = dados.usuario.trim();
  const senha = dados.senha.trim();
  const existentes = listarContas();
  const repetida = existentes.find((c) => c.servidor === servidor && c.usuario === usuario);
  const conta: ContaXtream = {
    id: repetida?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    nome: (dados.nome || '').trim() || new URL(servidor).hostname,
    servidor,
    usuario,
    senha,
    formatos: teste.formatos,
    expira: teste.expira,
    maxConexoes: teste.maxConexoes,
    fusoMs: teste.fusoMs,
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
  return `xtream-canais-${id}`;
}

function montarCanal(conta: ContaXtream, bruto: CanalXtream, categorias: Map<string, string>): Channel | null {
  const id = String(bruto.stream_id ?? '').trim();
  const nome = String(bruto.name ?? '').trim();
  if (!id || !nome) return null;
  const base = `${conta.servidor}/live/${encodeURIComponent(conta.usuario)}/${encodeURIComponent(conta.senha)}/${id}`;
  const sources: ChannelSource[] = conta.formatos.map((f) => ({
    url: `${base}.${f}`,
    name: f === 'm3u8' ? 'HLS' : 'MPEG-TS',
  }));
  const categoria = categorias.get(String(bruto.category_id ?? '')) || 'Sem categoria';
  const diasArquivo = Number(bruto.tv_archive) === 1 ? numero(bruto.tv_archive_duration) : null;
  const canal: Channel = {
    id: `xt-${conta.id}-${id}`,
    name: nome,
    url: sources[0].url,
    logo: bruto.stream_icon || '',
    category: categoria,
    channelNumber: numero(bruto.num) ?? undefined,
    sources,
    origem: `xtream:${conta.id}`,
  };
  if (bruto.epg_channel_id) canal.epgId = String(bruto.epg_channel_id);
  if (ADULTO.test(categoria)) canal.restrito = true;
  if (diasArquivo) {
    canal.arquivo = {
      dias: diasArquivo,
      modelo: `${conta.servidor}/timeshift/${encodeURIComponent(conta.usuario)}/${encodeURIComponent(conta.senha)}/{duracao}/{inicio}/${id}.ts`,
    };
  }
  return canal;
}

/** Os canais guardados da conta, sem rede. Nulo quando nunca foram baixados. */
export async function canaisEmCache(conta: ContaXtream): Promise<CacheCanais | null> {
  const cache = await armazem.ler<CacheCanais>(chaveCanais(conta.id));
  return cache && Array.isArray(cache.canais) ? cache : null;
}

/** Baixa categorias e canais ao vivo do painel e guarda. Lança erro se o painel não responder. */
export async function baixarCanais(conta: ContaXtream, sinal?: AbortSignal): Promise<Channel[]> {
  const [categorias, brutos, login] = await Promise.all([
    pedirJson<CategoriaXtream[]>(api(conta, 'get_live_categories'), sinal).catch(() => [] as CategoriaXtream[]),
    pedirJson<CanalXtream[]>(api(conta, 'get_live_streams'), sinal),
    // O login de novo atualiza vencimento e fuso (horário de verão muda o fuso).
    pedirJson<{ user_info?: InfoUsuario; server_info?: InfoServidor }>(api(conta), sinal).catch(() => null),
  ]);
  if (!Array.isArray(brutos)) throw new Error('resposta inesperada do painel');
  const mapa = new Map<string, string>();
  (Array.isArray(categorias) ? categorias : []).forEach((c) => mapa.set(String(c.category_id), String(c.category_name || '').trim()));
  const canais: Channel[] = [];
  for (const bruto of brutos) {
    const canal = montarCanal(conta, bruto, mapa);
    if (canal) canais.push(canal);
  }
  const agora = Date.now();
  const cache: CacheCanais = { at: agora, canais };
  await armazem.gravar(chaveCanais(conta.id), cache);
  const mudanca: Partial<ContaXtream> = { totalCanais: canais.length, atualizadaEm: agora };
  const fuso = fusoDoServidor(login?.server_info);
  if (fuso !== null) mudanca.fusoMs = fuso;
  const exp = numero(login?.user_info?.exp_date);
  if (exp) mudanca.expira = exp * 1000;
  atualizarConta(conta.id, mudanca);
  return canais;
}

// ============================================================
// Catchup: endereço da gravação de um programa
// ============================================================

/**
 * O Xtream tem dois jeitos de pedir a gravação, e cada painel aceita um ou os
 * dois: o caminho `/timeshift/u/p/duração/início/id.ext` e o
 * `/streaming/timeshift.php?…`. Vão os dois como fontes, na ordem dos
 * formatos da conta, para o fallback do player achar o que o painel aceita.
 */
function fontesDaGravacao(canal: Channel, inicio: number, fim: number): ChannelSource[] | null {
  if (!canal.origem?.startsWith('xtream:') || !canal.arquivo) return null;
  const conta = listarContas().find((c) => c.id === canal.origem!.slice('xtream:'.length));
  if (!conta) return null;
  const prefixo = `xt-${conta.id}-`;
  if (!canal.id.startsWith(prefixo)) return null;
  const id = canal.id.slice(prefixo.length);
  const quando = formatarInicio(inicio, conta.fusoMs ?? 0);
  const minutos = duracaoEmMinutos(inicio, fim);
  const u = encodeURIComponent(conta.usuario);
  const p = encodeURIComponent(conta.senha);
  const fontes: ChannelSource[] = conta.formatos.map((f) => ({
    url: `${conta.servidor}/timeshift/${u}/${p}/${minutos}/${quando}/${id}.${f}`,
    name: `Gravação ${f === 'm3u8' ? 'HLS' : 'TS'}`,
  }));
  // O fim `&x=.ts` só serve para o player abrir como MPEG-TS; o painel ignora.
  fontes.push({
    url: `${conta.servidor}/streaming/timeshift.php?username=${u}&password=${p}&stream=${id}&start=${quando}&duration=${minutos}&x=.ts`,
    name: 'Gravação (timeshift.php)',
  });
  return fontes;
}

registrarProvedorDeArquivo(fontesDaGravacao);

// ============================================================
// Guia de programação do painel
// ============================================================

interface ProgramaXtream {
  title?: string;
  description?: string;
  start_timestamp?: string | number;
  stop_timestamp?: string | number;
}

/** Os painéis mandam título e descrição em base64 de UTF-8. */
function deBase64(texto: string | undefined): string {
  if (!texto) return '';
  try {
    const binario = atob(texto);
    let saida: string;
    try {
      // escape/decodeURIComponent: converte UTF-8 em ES5, sem TextDecoder.
      saida = decodeURIComponent(escape(binario));
    } catch {
      // Não é UTF-8 válido: não era base64 do painel, era texto puro.
      return texto;
    }
    // Texto puro curto ("News") também "decodifica", e sai lixo com caracteres
    // de controle: aí o original é que valia.
    // eslint-disable-next-line no-control-regex
    return /[\u0000-\u0008\u000e-\u001f�]/.test(saida) ? texto : saida;
  } catch {
    // Alguns painéis já mandam texto puro.
    return texto;
  }
}

/** Em ordem e sem sobreposição: o guia procura o programa atual por busca binária. */
function arrumar(programas: WorkerProgramme[]): WorkerProgramme[] {
  const corte = Date.now() - 3 * 60 * 60 * 1000;
  const lista = programas
    .filter((p) => p.title && p.stop > p.start && p.stop > corte)
    .sort((a, b) => a.start - b.start);
  const saida: WorkerProgramme[] = [];
  for (const p of lista) {
    const anterior = saida[saida.length - 1];
    if (anterior && p.start === anterior.start) continue;
    if (anterior && p.start < anterior.stop) anterior.stop = p.start;
    saida.push({ ...p });
  }
  return saida;
}

function converterProgramas(brutos: ProgramaXtream[] | undefined): WorkerProgramme[] {
  if (!Array.isArray(brutos)) return [];
  const lista: WorkerProgramme[] = [];
  for (const b of brutos) {
    const inicio = Number(b.start_timestamp) * 1000;
    const fim = Number(b.stop_timestamp) * 1000;
    if (!Number.isFinite(inicio) || !Number.isFinite(fim) || !inicio || !fim) continue;
    lista.push({ title: deBase64(b.title).trim(), description: deBase64(b.description).trim() || undefined, category: '', start: inicio, stop: fim });
  }
  return arrumar(lista);
}

/**
 * Programação de um canal Xtream, direto do painel. Primeiro a tabela
 * completa (`get_simple_data_table`, que traz horas passadas e futuras);
 * painel que não tem, a curta (`get_short_epg`, só agora e próximos).
 */
function guiaDoPainel(canal: Channel): Promise<WorkerProgramme[] | null> | null {
  if (!canal.origem?.startsWith('xtream:')) return null;
  const idConta = canal.origem.slice('xtream:'.length);
  const conta = listarContas().find((c) => c.id === idConta);
  if (!conta) return null;
  const prefixo = `xt-${conta.id}-`;
  if (!canal.id.startsWith(prefixo)) return null;
  const stream = encodeURIComponent(canal.id.slice(prefixo.length));
  return (async () => {
    type Resposta = { epg_listings?: ProgramaXtream[] };
    const completa = await pedirJson<Resposta>(`${api(conta, 'get_simple_data_table')}&stream_id=${stream}`).catch(() => null);
    let programas = converterProgramas(completa?.epg_listings);
    if (!programas.length) {
      const curta = await pedirJson<Resposta>(`${api(conta, 'get_short_epg')}&stream_id=${stream}&limit=12`).catch(() => null);
      programas = converterProgramas(curta?.epg_listings);
    }
    return programas.length ? programas : null;
  })();
}

registrarProvedorDeGuia(guiaDoPainel);

/** Só para testes: converte uma resposta de guia do painel. */
export const _paraTeste = { converterProgramas, deBase64, guiaDoPainel, fontesDaGravacao };

function vencido(cache: CacheCanais | null): boolean {
  return !cache || Date.now() - cache.at > VALIDADE_MS;
}

// ============================================================
// Para as telas
// ============================================================

/** Contas entraram ou saíram. Com `tambemInfo`, avisa também contagem e data atualizadas. */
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

/** Força baixar de novo os canais de uma conta (botão "Atualizar" em Ajustes). */
export async function atualizarAgora(id: string): Promise<number> {
  const conta = listarContas().find((c) => c.id === id);
  if (!conta) return 0;
  const canais = await baixarCanais(conta);
  window.dispatchEvent(new Event(EVENTO));
  return canais.length;
}

const VAZIO: Channel[] = [];

/*
 * Estado único do módulo. `useCanais()` roda em vários componentes ao mesmo
 * tempo (App e a tela aberta); cada um com seu próprio carregamento baixaria
 * a lista do painel duas, três vezes. Aqui ela é carregada uma vez e todos
 * só assinam.
 */
let compartilhados: Channel[] = VAZIO;
let carregouUmaVez = false;
let controleAtual: AbortController | null = null;
const assinantes = new Set<() => void>();

function publicarParaTodos(canais: Channel[]): void {
  compartilhados = canais;
  assinantes.forEach((fn) => fn());
}

/**
 * Primeiro o que está guardado, na hora; depois, por trás, o painel é
 * rebuscado quando o guardado passou de 12 h. Um painel fora do ar não
 * esvazia a tela: fica valendo o que já estava.
 */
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
      if (!vencido(cache)) return;
      baixarCanais(conta, controle.signal)
        .then((lista) => { porConta.set(conta.id, lista); publicar(); })
        .catch((erro) => { if (!controle.signal.aborted) console.warn(`[xtream] ${conta.nome}: não atualizou`, erro); });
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

/** Os canais de todas as contas Xtream, compartilhados entre os componentes. */
export function useCanaisXtream(): Channel[] {
  return useSyncExternalStore(assinar, foto, foto);
}
