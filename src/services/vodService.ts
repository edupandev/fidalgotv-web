/**
 * Filmes e séries, baixados por pedaço do mesmo repositório que o app lê.
 *
 * Porte de `Vod.kt`. A lista de origem tem trinta megabytes e trezentas mil
 * linhas, o que nenhum navegador de TV abre; ela já vem pré-digerida em um
 * catálogo fatiado por letra, com as séries ainda repartidas dentro da letra, de
 * modo que nenhum download passa de uns cem quilobytes. Como a tela também
 * navega por letra, o download acompanha o dedo em vez de contrariá-lo.
 *
 * As capas não existem na origem e vêm do TMDB, buscadas e pontuadas com o
 * mesmo algoritmo do `api-saimo-tv` — o gerador que alimenta o catálogo do
 * Supabase. Pegar só o primeiro resultado (como este site fazia antes, via
 * Cinemeta) errava a capa com frequência; pontuar por título e ano é o que
 * torna a busca confiável o bastante para usar sem checagem manual.
 */

import { linkFilmes } from './listas';
import { melhorMatch, posterUrl, type TmdbTipo } from './tmdbService';
import { peneirar as semDesligados } from './fontesDesativadas';
import { ehTv } from '../plataforma/tv';


export const LETRAS = [
  '#', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
];

/** Versão (dublado/legendado) -> fontes em ordem de preferência. */
export interface Filme {
  titulo: string;
  fontes: Record<string, string[]>;
}

export interface Serie {
  titulo: string;
  ano: string;
  pedaco: number;
  episodios: number;
  nomeCompleto: string;
}

export interface Episodio {
  temporada: number;
  numero: number;
  versao: string;
  urls: string[];
  cumulativeNumero?: number;
}

export type ColecaoVod = 'animes' | 'doramas';

/**
 * Série de uma coleção editorial publicada pelo gerador RedeFlix.
 *
 * Ao contrário do catálogo geral, estas listas são pequenas e já carregam os
 * episódios no mesmo arquivo. O `tmdbId` vem da lista oficial de IDs e evita
 * misturar títulos homônimos quando a capa/metadados forem enriquecidos.
 */
export interface SerieColecao {
  titulo: string;
  ano: string;
  tmdbId: string;
  episodios: Episodio[];
  nomeCompleto: string;
}

export interface Gaveta {
  letra: string;
  filmes: number;
  series: number;
  reservados: number;
}

export interface Achado {
  titulo: string;
  serie: boolean;
  letra: string;
  ano: string;
  nomeCompleto: string;
}

/** Os começos de endereço, numerados. Preenchidos ao ler o índice. */
let bases: string[] = [];
const arquivos = new Map<string, Promise<string | null>>();
let indiceBusca: string | null = null;
const colecoes = new Map<ColecaoVod, Promise<SerieColecao[]>>();
/** De qual endereço vem tudo o que está em memória aqui. */
let baseDaMemoria = '';

/**
 * Esquece o que foi lido de outro endereço. Trocar ou apagar o link de filmes
 * em Ajustes não pode deixar a tela com títulos da lista anterior.
 */
function sincronizar(): string {
  const base = linkFilmes();
  if (base !== baseDaMemoria) {
    baseDaMemoria = base;
    bases = [];
    arquivos.clear();
    indiceBusca = null;
    colecoes.clear();
    filasEmMemoria = null;
    generosEmMemoria = null;
  }
  return base;
}

function gaveta(letra: string): string {
  return letra === '#' ? '%23' : letra;
}

/**
 * Conteúdo do arquivo, memorizado.
 *
 * O catálogo muda de vez em quando e nunca no meio de uma navegação, então o que
 * já foi lido serve para o resto da visita: poupa a rede e faz voltar à mesma
 * letra abrir na hora.
 */
const FALLBACK_VOD_BASE = 'https://saimo-tv.pages.dev/listas/filmes/';

async function fetchTextoComFallback(base: string, nome: string): Promise<string | null> {
  const tentar = async (url: string, ms: number): Promise<string | null> => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      return r.ok ? await r.text() : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  };
  const primario = await tentar(base + nome, 4500);
  if (primario !== null) return primario;
  if (base !== FALLBACK_VOD_BASE) return tentar(FALLBACK_VOD_BASE + nome, 7000);
  return null;
}

function arquivo(nome: string): Promise<string | null> {
  // Sem endereço de filmes não se pede nada.
  const BASE = sincronizar();
  if (!BASE) return Promise.resolve(null);
  const existente = arquivos.get(nome);
  if (existente) return existente;

  const promessa = fetchTextoComFallback(BASE, nome)
    .then((texto) => {
      // Um download falho não pode virar "não existe" para sempre: sem
      // esquecê-lo, uma oscilação de rede deixaria a letra vazia até recarregar.
      if (texto === null) arquivos.delete(nome);
      return texto;
    });

  arquivos.set(nome, promessa);
  return promessa;
}

/**
 * O item guarda "base:resto"; o endereço inteiro sairia dezenas de vezes maior,
 * e o começo é sempre o mesmo punhado de servidores. Sem a base o que sobra é
 * "0:19927", que só falharia na hora de tocar — melhor devolver vazio.
 */
function montar(valor: string): string {
  if (valor.startsWith('http')) return valor;
  const corte = valor.indexOf(':');
  if (corte <= 0) return '';
  const indice = Number(valor.slice(0, corte));
  if (!Number.isInteger(indice)) return '';
  const resto = valor.slice(corte + 1);
  const base = bases[indice];
  if (!base) return '';
  return resto.includes('.') ? base + resto : `${base}${resto}.mp4`;
}

/** Letra -> quantos filmes, séries e reservados começam com ela. */
export async function indice(): Promise<Gaveta[]> {
  const texto = await arquivo('indice.txt');
  if (!texto) return [];
  const out: Gaveta[] = [];
  const encontradas: string[] = [];

  for (const linha of texto.split('\n')) {
    if (linha.startsWith('base:')) {
      const partes = linha.slice('base:'.length).trim().split(/\s+/);
      if (partes.length >= 2) encontradas[Number(partes[0])] = partes.slice(1).join(' ');
    } else if (linha.trim()) {
      const campos = linha.split('\t');
      if (campos.length >= 3) {
        out.push({
          letra: campos[0],
          filmes: Number(campos[1]) || 0,
          series: Number(campos[2]) || 0,
          reservados: Number(campos[3]) || 0,
        });
      }
    }
  }
  if (encontradas.length) bases = encontradas;
  return out;
}

/** Garante que as bases de endereço já foram lidas antes de montar uma URL. */
async function comBases<T>(trabalho: () => Promise<T>): Promise<T> {
  if (!bases.length) await indice();
  return trabalho();
}

function ordenarFontes(urls: string[]): string[] {
  const unicas = Array.from(new Set(urls));
  if (unicas.length <= 1) return unicas;
  let viuDbonline = false;
  return unicas
    .map((u, idx) => {
      const lower = u.toLowerCase();
      let peso = 3;
      if (lower.includes('brstream.cc') || lower.includes('seekplays.online')) peso = 0;
      else if (lower.includes('embedplayer2.xyz')) peso = 1;
      else if (lower.includes('dbonline.tech-cdn.top')) {
        if (!viuDbonline) {
          viuDbonline = true;
          peso = 2;
        } else {
          peso = 5;
        }
      } else if (lower.includes('pub-bda823ef358c448ea310cdf9539f9628.r2.dev')) peso = 6;
      else if (lower.includes('corruptx.org') || lower.includes('acaidopt.org') || lower.includes('governosptx.org')) peso = 4;
      return { u, idx, peso };
    })
    .sort((a, b) => (a.peso !== b.peso ? a.peso - b.peso : a.idx - b.idx))
    .map((x) => x.u);
}

function expandirEspelhosRamys(urls: string[]): string[] {
  const out: string[] = [];
  for (const u of urls) {
    out.push(u);
    if (u.includes('://corruptx.org') && !u.includes('/3llohwk4g9/')) {
      out.push(u.replace('://corruptx.org', '://acaidopt.org'));
    }
  }
  return ordenarFontes(out);
}

const LISTAS_ARLESSON = [
  'https://raw.githubusercontent.com/arlessonlista/filmeseseries.m3u/main/FILMES.m3u',
  'https://raw.githubusercontent.com/arlessonlista/filmeseseries.m3u/main/filmes%2Cm3u',
];

interface ArlessonCache {
  porLetra: Map<string, Filme[]>;
  achados: Achado[];
  capas: Map<string, string>;
}

let arlessonPromessa: Promise<ArlessonCache> | null = null;
const capasArlesson = new Map<string, string>();

function extrairAno(titulo: string): string {
  const m = /\(((?:19|20)\d{2})\)\s*$/.exec(titulo.trim());
  return m ? m[1] : '';
}

function chaveComAno(titulo: string): string {
  const base = normalizar(semAno(titulo));
  const ano = extrairAno(titulo);
  return ano ? `${base} ${ano}` : base;
}

function letraInicial(titulo: string): string {
  const norm = titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const c = norm.charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
}

function carregarArlesson(): Promise<ArlessonCache> {
  if (arlessonPromessa) return arlessonPromessa;
  if (ehTv()) {
    return (arlessonPromessa = Promise.resolve({ porLetra: new Map(), achados: [], capas: new Map() }));
  }
  arlessonPromessa = Promise.all(
    LISTAS_ARLESSON.map((u) =>
      fetch(u)
        .then((r) => (r.ok ? r.text() : ''))
        .catch(() => ''),
    ),
  ).then((textos) => {
    const porLetraMap = new Map<string, Map<string, { titulo: string; dub: string[]; leg: string[] }>>();
    const achados: Achado[] = [];
    const capas = new Map<string, string>();

    for (const texto of textos) {
      if (!texto) continue;
      let extinf = '';
      for (const linhaCrua of texto.split('\n')) {
        const linha = linhaCrua.trim();
        if (!linha) continue;
        if (linha.toUpperCase().startsWith('#EXTINF')) {
          extinf = linha;
        } else if (!linha.startsWith('#') && extinf) {
          const url = linha;
          const info = extinf;
          extinf = '';
          if (!url.startsWith('http://') && !url.startsWith('https://')) continue;
          const urlLower = url.toLowerCase();
          if (urlLower.includes('youtube.com') || urlLower.includes('youtu.be')) continue;

          const gMatch = /group-title="([^"]+)"/i.exec(info);
          const grupoLower = (gMatch ? gMatch[1] : '').toLowerCase();
          if (
            grupoLower.includes('24h') ||
            grupoLower.includes('canais') ||
            grupoLower.includes('canal') ||
            grupoLower.includes('cliente') ||
            grupoLower.includes('adulto') ||
            grupoLower.includes('xxx') ||
            grupoLower.includes('+18')
          ) {
            continue;
          }

          let idxVirgula = -1;
          let emAspas = false;
          for (let i = 0; i < info.length; i++) {
            const ch = info.charAt(i);
            if (ch === '"') emAspas = !emAspas;
            else if (ch === ',' && !emAspas) {
              idxVirgula = i;
              break;
            }
          }
          if (idxVirgula < 0) continue;
          const nomeBruto = info.slice(idxVirgula + 1).trim();
          if (!nomeBruto || /24h/i.test(nomeBruto)) continue;

          const leg = /\[l\]|\(leg\)|legendado/i.test(nomeBruto) || grupoLower.includes('legendado');
          let limpo = nomeBruto
            .replace(/\s*[\[\(]([^\]\)]{1,24})[\]\)]/g, (_, d: string) => {
              const t = d.trim();
              return /^(19|20)\d{2}$/.test(t) ? ` (${t})` : '';
            })
            .replace(/\s*[-–]\s*((?:19|20)\d{2})\s*$/, ' ($1)')
            .replace(/\s*\b(4k|uhd|fhd|hd|sd|h265|hevc|hdr|dv)\b\s*²?/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (limpo.length < 2) continue;

          const l = letraInicial(limpo);
          const ch = chaveComAno(limpo);
          const chSemAno = normalizar(semAno(limpo));
          if (!chSemAno) continue;

          let mapaLetra = porLetraMap.get(l);
          if (!mapaLetra) {
            mapaLetra = new Map();
            porLetraMap.set(l, mapaLetra);
          }
          let item = mapaLetra.get(ch);
          if (!item) {
            item = { titulo: limpo, dub: [], leg: [] };
            mapaLetra.set(ch, item);
          }
          const arr = leg ? item.leg : item.dub;
          if (arr.indexOf(url) < 0) arr.push(url);

          const logoMatch = /tvg-logo="([^"]+)"/i.exec(info);
          const logo = logoMatch ? logoMatch[1].trim().replace('http://image.tmdb.org/', 'https://image.tmdb.org/') : '';
          if (logo.startsWith('http')) {
            capas.set(`f|${limpo}`, logo);
            capas.set(`f|${semAno(limpo)}`, logo);
            capasArlesson.set(`f|${limpo}`, logo);
            capasArlesson.set(`f|${semAno(limpo)}`, logo);
          }
        }
      }
    }

    const porLetra = new Map<string, Filme[]>();
    porLetraMap.forEach((mapa, l) => {
      const lista: Filme[] = [];
      mapa.forEach((v) => {
        const fontes: Record<string, string[]> = {};
        if (v.dub.length) fontes.dub = v.dub;
        if (v.leg.length) fontes.leg = v.leg;
        if (Object.keys(fontes).length) {
          lista.push({ titulo: v.titulo, fontes });
          const ano = extrairAno(v.titulo);
          achados.push({
            titulo: v.titulo,
            serie: false,
            letra: l,
            ano,
            nomeCompleto: v.titulo,
          });
        }
      });
      porLetra.set(l, lista);
    });

    return { porLetra, achados, capas };
  });
  return arlessonPromessa;
}

export async function filmes(letra: string, reservados = false): Promise<Filme[]> {
  return comBases(async () => {
    const prefixo = reservados ? 'reservado' : 'filmes';
    const [texto, arlesson] = await Promise.all([
      arquivo(`${prefixo}-${gaveta(letra)}.txt`),
      reservados ? Promise.resolve(null) : carregarArlesson(),
    ]);

    const principais: Filme[] = [];
    if (texto) {
      for (const linha of texto.split('\n')) {
        const campos = linha.split('\t');
        if (campos.length < 2 || !campos[0].trim()) continue;
        const fontes: Record<string, string[]> = {};
        for (const parte of campos.slice(1)) {
          const marca = parte.indexOf('=');
          if (marca <= 0) continue;
          const urls = semDesligados(expandirEspelhosRamys(parte
            .slice(marca + 1)
            .split(',')
            .filter(Boolean)
            .map(montar)
            .filter(Boolean)));
          if (urls.length) fontes[parte.slice(0, marca)] = urls;
        }
        if (Object.keys(fontes).length) principais.push({ titulo: campos[0], fontes });
      }
    }

    if (reservados || !arlesson) return principais;
    const prioritarios = arlesson.porLetra.get(letra) ?? [];
    if (!prioritarios.length) return principais;

    const porChave = new Map<string, Filme>();
    for (const f of principais) {
      porChave.set(chaveComAno(f.titulo), f);
    }

    for (const prio of prioritarios) {
      const chAno = chaveComAno(prio.titulo);
      const baseCand = normalizar(semAno(prio.titulo));
      const anoCand = extrairAno(prio.titulo);
      let chAlvo: string | null = porChave.has(chAno) ? chAno : null;
      if (!chAlvo) {
        porChave.forEach((val, k) => {
          if (normalizar(semAno(val.titulo)) === baseCand) {
            const anoExist = extrairAno(val.titulo);
            if (!anoExist || !anoCand || anoExist === anoCand) {
              chAlvo = k;
            }
          }
        });
      }
      if (!chAlvo) {
        porChave.set(chAno, prio);
      } else {
        const existente = porChave.get(chAlvo)!;
        const combinadas: Record<string, string[]> = {};
        for (const v of ['dub', 'leg']) {
          const u = ordenarFontes([...(prio.fontes[v] ?? []), ...(existente.fontes[v] ?? [])]);
          if (u.length) combinadas[v] = u;
        }
        porChave.set(chAlvo, { titulo: existente.titulo, fontes: combinadas });
      }
    }

    const out: Filme[] = [];
    porChave.forEach((v) => out.push(v));
    return out;
  });
}

export async function series(letra: string): Promise<Serie[]> {
  const texto = await arquivo(`series-${gaveta(letra)}.txt`);
  if (!texto) return [];
  const out: Serie[] = [];
  for (const linha of texto.split('\n')) {
    const campos = linha.split('\t');
    if (campos.length < 4 || !campos[0].trim()) continue;
    const titulo = campos[0];
    const ano = campos[1];
    out.push({
      titulo,
      ano,
      pedaco: Number(campos[2]) || 0,
      episodios: Number(campos[3]) || 0,
      nomeCompleto: ano.trim() ? `${titulo} (${ano})` : titulo,
    });
  }
  return out;
}

/** Episódios de uma série. Baixa só o pedaço em que ela está. */
export async function episodios(letra: string, serie: Serie): Promise<Episodio[]> {
  return comBases(async () => {
    const texto = await arquivo(`series-${gaveta(letra)}-${serie.pedaco}.txt`);
    if (!texto) return [];

    const out: Episodio[] = [];
    let dentro = false;
    for (const linha of texto.split('\n')) {
      if (linha.startsWith('@')) {
        // O arquivo é ordenado: passar do bloco procurado quer dizer que acabou.
        if (dentro) break;
        const identidade = linha.slice(1).split('\t');
        dentro = identidade[0] === serie.titulo && (identidade[1] ?? '') === serie.ano;
        continue;
      }
      if (!dentro) continue;
      const campos = linha.split('\t');
      if (campos.length < 4) continue;
      const urls = semDesligados(expandirEspelhosRamys(campos[3].split(',').filter(Boolean).map(montar).filter(Boolean)));
      if (!urls.length) continue;
      out.push({
        temporada: Number(campos[0]) || 0,
        numero: Number(campos[1]) || 0,
        versao: campos[2],
        urls,
      });
    }
    return out;
  });
}

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Procura em todo o acervo.
 *
 * O índice traz só nome, tipo e letra — menos de um megabyte para trinta mil
 * títulos — então dá para procurar no acervo inteiro sem baixar o acervo.
 */
export async function buscar(termo: string): Promise<Achado[]> {
  const alvo = normalizar(termo);
  if (alvo.length < 2) return [];
  sincronizar();
  const [texto, arlesson] = await Promise.all([
    indiceBusca ? Promise.resolve(indiceBusca) : arquivo('busca.txt'),
    carregarArlesson(),
  ]);
  if (texto) indiceBusca = texto;

  const out: Achado[] = [];
  const vistas = new Set<string>();
  for (const a of arlesson.achados) {
    if (!normalizar(`${a.titulo} ${a.ano}`).includes(alvo)) continue;
    vistas.add(normalizar(semAno(a.titulo)));
    out.push(a);
  }
  if (texto) {
    for (const linha of texto.split('\n')) {
      const campos = linha.split('\t');
      if (campos.length < 3) continue;
      const ano = campos[3] ?? '';
      if (!normalizar(`${campos[0]} ${ano}`).includes(alvo)) continue;
      const ch = normalizar(semAno(campos[0]));
      if (vistas.has(ch)) continue;
      out.push({
        titulo: campos[0],
        serie: campos[1] === 's',
        letra: campos[2],
        ano,
        nomeCompleto: ano.trim() ? `${campos[0]} (${ano})` : campos[0],
      });
      if (out.length >= 200) break;
    }
  }
  return out;
}

export async function todos(serie: boolean): Promise<Achado[]> {
  sincronizar();
  const [texto, arlesson] = await Promise.all([
    indiceBusca ? Promise.resolve(indiceBusca) : arquivo('busca.txt'),
    serie ? Promise.resolve(null) : carregarArlesson(),
  ]);
  if (texto) indiceBusca = texto;

  const out: Achado[] = [];
  const vistas = new Set<string>();
  if (texto) {
    for (const linha of texto.split('\n')) {
      const campos = linha.split('\t');
      if (campos.length < 3) continue;
      if ((campos[1] === 's') !== serie) continue;
      const ano = campos[3] ?? '';
      vistas.add(normalizar(semAno(campos[0])));
      out.push({
        titulo: campos[0],
        serie,
        letra: campos[2],
        ano,
        nomeCompleto: ano.trim() ? `${campos[0]} (${ano})` : campos[0],
      });
    }
  }
  if (arlesson) {
    for (const a of arlesson.achados) {
      const ch = normalizar(semAno(a.titulo));
      if (!vistas.has(ch)) {
        vistas.add(ch);
        out.push(a);
      }
    }
  }
  return out;
}

/** Um filme específico, pelo nome e ano, dentro da letra dele. */
export async function filme(achado: Achado): Promise<Filme | null> {
  const escolher = (lista: Filme[]): Filme | null => {
    const chAno = chaveComAno(achado.nomeCompleto || achado.titulo);
    const chTitulo = chaveComAno(achado.titulo);
    const chSemAno = normalizar(semAno(achado.titulo));
    const anoAlvo = achado.ano || extrairAno(achado.titulo);
    return (
      lista.find((f) => f.titulo === achado.titulo) ??
      lista.find((f) => chaveComAno(f.titulo) === chAno) ??
      lista.find((f) => chaveComAno(f.titulo) === chTitulo) ??
      lista.find((f) => {
        const base = normalizar(semAno(f.titulo));
        const anoItem = extrairAno(f.titulo);
        return base === chSemAno && (!anoAlvo || !anoItem || anoAlvo === anoItem);
      }) ??
      null
    );
  };
  const lista = await filmes(achado.letra);
  const direto = escolher(lista);
  if (direto) return direto;
  const reservado = await filmes(achado.letra, true);
  return escolher(reservado);
}

/** Uma série específica, pelo nome, dentro da letra dela. */
export async function serie(achado: Achado): Promise<Serie | null> {
  const lista = await series(achado.letra);
  return lista.find(
    (s) => s.titulo === achado.titulo && (!achado.ano.trim() || s.ano === achado.ano),
  ) ?? null;
}

/** Lê `vod/redeflix/links-animes.txt` ou `links-doramas.txt`. */
export async function colecao(tipo: ColecaoVod): Promise<SerieColecao[]> {
  const BASE = sincronizar();
  if (!BASE) return [];
  if (!bases.length) await indice();
  const existente = colecoes.get(tipo);
  if (existente) return existente;

  // Estas duas listas são atualizadas semanalmente. O raw do GitHub aceita
  // cache agressivo e chegava a mostrar por horas a classificação anterior
  // (anime dentro de Doramas) mesmo depois do arquivo já ter sido corrigido.
  const promessa = fetch(
    `${BASE}redeflix/links-${tipo}.txt?v=${Math.floor(Date.now() / 60_000)}`,
    { cache: 'no-store' },
  )
    .then((r) => {
      if (!r.ok) throw new Error(`Coleção ${tipo} indisponível (${r.status})`);
      return r.text();
    })
    .then((texto) => {
      const out: SerieColecao[] = [];
      let atual: SerieColecao | null = null;

      for (const linhaBruta of texto.split('\n')) {
        const linha = linhaBruta.trim();
        if (!linha) continue;
        if (linha.startsWith('@')) {
          const [titulo = '', ano = '', tmdbId = ''] = linha.slice(1).split('\t');
          if (!titulo.trim()) { atual = null; continue; }
          atual = {
            titulo: titulo.trim(),
            ano: ano.trim(),
            tmdbId: tmdbId.trim(),
            episodios: [],
            nomeCompleto: ano.trim() ? `${titulo.trim()} (${ano.trim()})` : titulo.trim(),
          };
          out.push(atual);
          continue;
        }
        if (!atual) continue;
        const [temporada, numero, versao, urlsTexto] = linhaBruta.split('\t');
        const urls = semDesligados((urlsTexto ?? '').split(',')
          .map((url) => montar(url.trim()))
          .filter(Boolean));
        if (!urls.length) continue;
        atual.episodios.push({
          temporada: Number(temporada) || 0,
          numero: Number(numero) || 0,
          versao: versao?.trim() || 'dub',
          urls,
        });
      }
      return out.filter((serie) => serie.episodios.length > 0);
    })
    .catch((erro) => {
      colecoes.delete(tipo);
      throw erro;
    });

  colecoes.set(tipo, promessa);
  return promessa;
}

// ============================================================
// CAPAS
// ============================================================

/// Título -> capa. Vazio quer dizer procurado e não achado, e é guardado
/// também: sem isso a mesma busca infrutífera se repetiria a cada rolagem.
const capasEmMemoria = new Map<string, Promise<string | null>>();

export function capa(titulo: string, serieBool: boolean): Promise<string | null> {
  const chave = `${serieBool ? 's' : 'f'}:${titulo}`;
  const existente = capasEmMemoria.get(chave);
  if (existente) return existente;

  const tipo: TmdbTipo = serieBool ? 'tv' : 'movie';
  const promessa = melhorMatch(titulo, tipo)
    .then((match) => posterUrl(match?.resultado.poster_path))
    .catch(() => null);

  capasEmMemoria.set(chave, promessa);
  return promessa;
}

/**
 * As fileiras da tela inicial, prontas para desenhar.
 *
 * O acervo tem trinta e quatro mil filmes e nenhuma data de entrada, então não
 * há como o site descobrir sozinho o que é novidade — e perguntar a capa de
 * cada título ao TMDB, a cada abertura, seria uma tela que demora para
 * aparecer. A conta é feita no repositório (`gerar_destaques.py`) e chega aqui
 * pronta: seis fileiras, cento e vinte títulos, sete quilobytes, com o caminho
 * do pôster junto.
 *
 * O formato de cada item é o mesmo de um resultado de busca — tipo, título,
 * letra, ano —, então abrir um destaque passa pelo caminho que já abre um
 * título procurado. É o mesmo arquivo que a TV Box, o Mac e o Windows leem.
 */
export interface ItemDestaque {
  /** 'f' filme, 's' série, 'a' anime, 'd' dorama. */
  tipo: string;
  titulo: string;
  letra: string;
  ano: string;
  /** Endereço inteiro da capa, ou vazio quando o gerador não achou uma. */
  capa: string;
  imdbId?: string;
  tmdbId?: number;
}

export interface FilaDestaque {
  titulo: string;
  itens: ItemDestaque[];
}

let filasEmMemoria: FilaDestaque[] | null = null;

export async function destaques(): Promise<FilaDestaque[]> {
  sincronizar();
  if (filasEmMemoria) return filasEmMemoria;
  const texto = await arquivo('destaques.txt');
  if (!texto) return [];

  const filas: FilaDestaque[] = [];
  let titulo: string | null = null;
  let itens: ItemDestaque[] = [];
  let base = '';

  const fechar = () => {
    if (titulo && itens.length) filas.push({ titulo, itens });
    itens = [];
  };

  for (const linha of texto.split('\n')) {
    if (!linha.trim() || linha.startsWith('#')) continue;
    if (linha.startsWith('capa:')) { base = linha.slice('capa:'.length).trim(); continue; }
    if (linha.startsWith('fila\t')) { fechar(); titulo = linha.slice('fila\t'.length).trim(); continue; }
    const campos = linha.split('\t');
    if (campos.length < 3) continue;
    const poster = campos[4] ?? '';
    itens.push({
      tipo: campos[0]?.charAt(0) || 'f',
      titulo: campos[1],
      letra: campos[2],
      ano: campos[3] ?? '',
      capa: poster ? base + poster : '',
    });
  }
  fechar();
  filasEmMemoria = filas;
  return filas;
}

/**
 * O gênero de cada título: Ação, Terror, Animação, Comédia.
 *
 * O catálogo não tem gênero — as listas de origem trazem nome e endereço, nada
 * mais. Perguntar ao TMDB por trinta e quatro mil títulos, no navegador de cada
 * pessoa, é uma tela que nunca abre. A pergunta é feita uma vez no repositório
 * (`gerar_generos.py`) e chega aqui pronta, no mesmo arquivo que os aplicativos
 * leem.
 */
export interface Generos {
  /** "f|Nome" ou "s|Nome" -> os gêneros dele. */
  mapa: Map<string, string[]>;
  /** "f|Nome" ou "s|Nome" -> o endereço do pôster, quando o TMDB conhece. */
  capas: Map<string, string>;
  /**
   * "f|Nome" ou "s|Nome" -> o id do TMDB. Com ele, a ficha completa de um
   * título é um pedido só, sem busca por nome nem desempate.
   */
  ids: Map<string, number>;
  /**
   * O caminho inverso: id do TMDB -> título do acervo. É assim que a
   * filmografia de um ator vira uma lista clicável — só entra o que existe
   * aqui dentro. Série entra com o id negativo, para não colidir com o filme
   * de mesmo número.
   */
  porId: Map<number, string>;
  /** Todos os que aparecem no acervo, em ordem. */
  todos: string[];
}

let generosEmMemoria: Generos | null = null;

export async function generos(): Promise<Generos> {
  sincronizar();
  if (generosEmMemoria) return generosEmMemoria;
  const texto = await arquivo('fichas.txt');
  const mapa = new Map<string, string[]>();
  const capas = new Map<string, string>();
  const ids = new Map<string, number>();
  const porId = new Map<number, string>();
  const vistos = new Set<string>();
  let base = '';
  // tipo \t título \t id do TMDB \t pôster \t gêneros
  for (const linha of (texto ?? '').split('\n')) {
    if (!linha) continue;
    if (linha.startsWith('capa:')) { base = linha.slice('capa:'.length).trim(); continue; }
    if (linha.startsWith('#')) continue;
    const campos = linha.split('\t');
    if (campos.length < 5) continue;
    const chave = `${campos[0]}|${campos[1]}`;
    if (campos[3]) capas.set(chave, base + campos[3]);
    const id = Number(campos[2]);
    if (Number.isFinite(id) && id > 0) {
      ids.set(chave, id);
      const marca = campos[0] === 's' ? -id : id;
      // Um mesmo id pode aparecer duas vezes no acervo (o mesmo filme em duas
      // grafias); o primeiro basta.
      if (!porId.has(marca)) porId.set(marca, campos[1]);
    }
    const lista = campos[4].split(',').map((g) => g.trim()).filter(Boolean);
    if (!lista.length) continue;
    mapa.set(chave, lista);
    lista.forEach((g) => vistos.add(g));
  }
  generosEmMemoria = {
    mapa, capas, ids, porId,
    todos: [...vistos].sort((a, b) => a.localeCompare(b, 'pt-BR')),
  };
  return generosEmMemoria;
}

/** O título sem o ano final, que é como a lista de gêneros o guarda. */
export function semAno(titulo: string): string {
  return titulo.replace(/\s*\(\d{4}\)\s*$/, '').trim();
}

/**
 * A chave é o nome como o acervo o escreve — e o acervo escreve o ano dentro do
 * nome do filme, mas guarda o da série num campo à parte. Quem chama nem sempre
 * sabe de qual dos dois veio, então procura-se o nome como ele chegou e, não
 * achando, sem o ano.
 */
/** Chaves candidatas para casamento tolerante a pontuação e espaços em fichas.txt */
function chavesCandidatas(marca: string, titulo: string): string[] {
  const sAno = semAno(titulo);
  const chaves = new Set<string>();
  for (const t of [titulo, sAno]) {
    if (!t) continue;
    chaves.add(`${marca}|${t}`);
    // Variações de vírgula (com espaço / sem espaço)
    chaves.add(`${marca}|${t.replace(/,\s*/g, ', ')}`);
    chaves.add(`${marca}|${t.replace(/,\s*/g, ',')}`);
    // Variações de dois pontos
    chaves.add(`${marca}|${t.replace(/:\s*/g, ': ')}`);
    chaves.add(`${marca}|${t.replace(/:\s*/g, ':')}`);
    // Espaços em branco normais
    chaves.add(`${marca}|${t.replace(/\s+/g, ' ').trim()}`);
  }
  return [...chaves];
}

/**
 * O pôster de um título, pelo id que o gerador já resolveu.
 *
 * Antes a capa era procurada pelo nome no TMDB, no navegador de cada pessoa:
 * lento, e errado quando dois filmes se chamam igual. Quem não tem ficha fica
 * sem capa, e a tela põe uma marca no lugar.
 */
export function capaDaFicha(g: Generos, titulo: string, serie: boolean): string | null {
  const marca = serie ? 's' : 'f';
  for (const c of chavesCandidatas(marca, titulo)) {
    const val = g.capas.get(c) ?? capasArlesson.get(c);
    if (val) return val;
  }
  return null;
}

/** O id do TMDB de um título, quando o gerador o resolveu. */
export function idDaFicha(g: Generos, titulo: string, serie: boolean): number | null {
  const marca = serie ? 's' : 'f';
  for (const c of chavesCandidatas(marca, titulo)) {
    const val = g.ids.get(c);
    if (val) return val;
  }
  return null;
}

/** O título do acervo que corresponde a um id do TMDB, se houver. */
export function tituloDoId(g: Generos, id: number, serie: boolean): string | null {
  return g.porId.get(serie ? -id : id) ?? null;
}

export function temGenero(g: Generos, titulo: string, serie: boolean, genero: string): boolean {
  if (!genero) return true;
  const marca = serie ? 's' : 'f';
  for (const c of chavesCandidatas(marca, titulo)) {
    const lista = g.mapa.get(c);
    if (lista) return lista.includes(genero);
  }
  return false;
}
