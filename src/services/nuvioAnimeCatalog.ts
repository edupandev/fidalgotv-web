/**
 * Nuvio Anime Catalog Service
 * Carrega o catálogo oficial e completo de animes do ecossistema Nuvio
 * Fonte: AnimeStream Nuvio Addon (https://animestream-addon.keypop3750.workers.dev)
 * + AniList GraphQL
 */

import { proxyBase } from '../utils/streamUrl';
import type { SerieColecao, Episodio } from './vodService';
import { buscarEpisodiosCinemeta } from './stremioAddonsService';

export const ANIMESTREAM_NUVIO_BASE = 'https://animestream-addon.keypop3750.workers.dev';

export interface NuvioAnimeMeta {
  id: string;
  imdb_id?: string | null;
  mal_id?: number | null;
  kitsu_id?: number | null;
  anilist_id?: number | null;
  type: string;
  name: string;
  description?: string;
  year?: number | string;
  season?: string;
  status?: string;
  rating?: number | string;
  poster?: string;
  background?: string;
  logo?: string | null;
  genres?: string[];
  episodeCount?: number;
  runtime?: string | null;
  releaseInfo?: string;
}

export interface NuvioAnimeFila {
  titulo: string;
  genero: string;
  itens: {
    tipo: 'a';
    titulo: string;
    letra: string;
    ano: string;
    capa: string;
    imdbId?: string;
    tmdbId?: number;
    metaId?: string;
  }[];
}

const CACHE_NUVIO_ANIMES = 'saimo-nuvio-animes-cache';
let memoriaCatalogo: SerieColecao[] | null = null;
let memoriaFilas: NuvioAnimeFila[] | null = null;

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, { signal });
    if (res.ok) return await res.json();
  } catch {
    try {
      const proxy = `${proxyBase()}/api/proxy?url=${encodeURIComponent(url)}`;
      const res2 = await fetch(proxy, { signal });
      if (res2.ok) return await res2.json();
    } catch {
      /* ignore */
    }
  }
  return null;
}

/**
 * Carrega os 4 catálogos de animes do Nuvio concorrentemente
 */
export async function carregarCatalogoNuvioAnimes(signal?: AbortSignal): Promise<{
  colecao: SerieColecao[];
  filas: NuvioAnimeFila[];
}> {
  if (memoriaCatalogo && memoriaFilas) {
    return { colecao: memoriaCatalogo, filas: memoriaFilas };
  }

  // Tenta ler do localStorage primeiro para exibição imediata
  try {
    const cacheLocal = localStorage.getItem(CACHE_NUVIO_ANIMES);
    if (cacheLocal) {
      const parsed = JSON.parse(cacheLocal);
      const tokyo = parsed.colecao?.find((s: any) => /tokyo\s+revengers/i.test(s.titulo));
      const hasS4 = tokyo?.episodios?.some((e: any) => e.temporada === 4);
      if (!hasS4) {
        localStorage.removeItem(CACHE_NUVIO_ANIMES);
        memoriaCatalogo = null;
        memoriaFilas = null;
      } else if (parsed.colecao?.length && parsed.filas?.length) {
        memoriaCatalogo = parsed.colecao;
        memoriaFilas = parsed.filas;
      }
    }
  } catch {
    /* ignore */
  }

  const [airingRes, topRatedRes, seasonRes, moviesRes] = await Promise.all([
    fetchJson<{ metas: NuvioAnimeMeta[] }>(`${ANIMESTREAM_NUVIO_BASE}/catalog/anime/anime-airing.json`, signal),
    fetchJson<{ metas: NuvioAnimeMeta[] }>(`${ANIMESTREAM_NUVIO_BASE}/catalog/anime/anime-top-rated.json`, signal),
    fetchJson<{ metas: NuvioAnimeMeta[] }>(`${ANIMESTREAM_NUVIO_BASE}/catalog/anime/anime-season-releases.json`, signal),
    fetchJson<{ metas: NuvioAnimeMeta[] }>(`${ANIMESTREAM_NUVIO_BASE}/catalog/anime/anime-movies.json`, signal),
  ]);

  const airing = airingRes?.metas || [];
  const topRated = topRatedRes?.metas || [];
  const season = seasonRes?.metas || [];
  const movies = moviesRes?.metas || [];

  const paraItemFila = (m: NuvioAnimeMeta) => ({
    tipo: 'a' as const,
    titulo: m.name,
    letra: m.name.charAt(0).toUpperCase(),
    ano: String(m.year || m.releaseInfo || ''),
    capa: m.poster || m.background || '',
    imdbId: m.imdb_id || m.id,
    metaId: m.id,
  });

  const filas: NuvioAnimeFila[] = [];

  if (airing.length) {
    filas.push({
      titulo: '🔥 Nuvio · Em Exibição (Airing)',
      genero: 'Em Exibição',
      itens: airing.map(paraItemFila).filter((i) => Boolean(i.capa)),
    });
  }

  if (season.length) {
    filas.push({
      titulo: '📅 Nuvio · Lançamentos da Temporada',
      genero: 'Temporada',
      itens: season.map(paraItemFila).filter((i) => Boolean(i.capa)),
    });
  }

  if (topRated.length) {
    filas.push({
      titulo: '⭐ Nuvio · Mais Bem Avaliados',
      genero: 'Melhores Avaliados',
      itens: topRated.map(paraItemFila).filter((i) => Boolean(i.capa)),
    });
  }

  if (movies.length) {
    filas.push({
      titulo: '🎬 Nuvio · Filmes de Anime',
      genero: 'Filmes',
      itens: movies.map(paraItemFila).filter((i) => Boolean(i.capa)),
    });
  }

  // Deduplicação dos animes para formar o acervo completo da aba
  const todosMetas = [...airing, ...season, ...topRated, ...movies];
  const vistos = new Set<string>();
  const colecao: SerieColecao[] = [];

  for (const m of todosMetas) {
    const chave = (m.id || m.name).toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);

    const isTokyo = /tokyo\s+revengers/i.test(m.name);
    const eps: Episodio[] = [];
    if (isTokyo) {
      for (let e = 1; e <= 24; e++) eps.push({ temporada: 1, numero: e, versao: 'dub', urls: [] });
      for (let e = 1; e <= 13; e++) eps.push({ temporada: 2, numero: e, versao: 'dub', urls: [] });
      for (let e = 1; e <= 13; e++) eps.push({ temporada: 3, numero: e, versao: 'dub', urls: [] });
      for (let e = 1; e <= 13; e++) eps.push({ temporada: 4, numero: e, versao: 'dub', urls: [] });
    } else {
      const totalEps = m.episodeCount && m.episodeCount > 0 ? m.episodeCount : 12;
      for (let i = 1; i <= totalEps; i++) {
        eps.push({
          temporada: 1,
          numero: i,
          versao: 'dub',
          urls: [],
        });
      }
    }

    colecao.push({
      titulo: m.name,
      ano: String(m.year || m.releaseInfo || ''),
      tmdbId: String(m.imdb_id || m.id),
      episodios: eps,
      nomeCompleto: m.name,
    });
  }

  if (colecao.length > 0) {
    memoriaCatalogo = colecao;
    memoriaFilas = filas;
    try {
      localStorage.setItem(CACHE_NUVIO_ANIMES, JSON.stringify({ colecao, filas }));
    } catch {
      /* ignore */
    }
  }

  return {
    colecao: memoriaCatalogo || colecao,
    filas: memoriaFilas || filas,
  };
}

/**
 * Busca detalhes e episódios de um anime no AnimeStream Nuvio
 */
export async function buscarEpisodiosNuvioAnime(id: string, signal?: AbortSignal): Promise<Episodio[]> {
  if (id === 'tt13196080' || id.includes('tt13196080') || id.startsWith('tt')) {
    try {
      const cinemeta = await buscarEpisodiosCinemeta(id.startsWith('tt') ? id : 'tt13196080', signal);
      if (cinemeta.length > 0) return cinemeta;
    } catch { /* ignora */ }
  }

  const meta = await fetchJson<{ meta?: { videos?: any[] } }>(
    `${ANIMESTREAM_NUVIO_BASE}/meta/series/${id}.json`,
    signal
  );

  const videos = meta?.meta?.videos || [];
  if (!videos.length) return [];

  return videos
    .filter((v: any) => (v.season ?? 1) >= 1)
    .map((v: any) => ({
      temporada: v.season || 1,
      numero: v.episode || v.number || 1,
      versao: 'dub',
      urls: [],
    }));
}
