/**
 * Hiraku Anime Service
 * Baseado no Hiraku-Project (https://github.com/PolarGenericName/Hiraku-Project.git)
 * Integração com AnimeFire (api.animefire.one) e AniList GraphQL (graphql.anilist.co)
 */

import { proxyBase } from '../utils/streamUrl';
import type { MovieSource } from '../types/movie';

const ANIMEFIRE_API = 'https://api.animefire.one';
const ANILIST_GRAPHQL = 'https://graphql.anilist.co';

export interface AnimeFireItem {
  id: string;
  titles: { BR?: string; JP?: string; EN?: string };
  poster_src?: string;
  audio?: string;
  status?: string;
  published_at?: string;
  last_episode_at?: string;
}

export interface AnimeFireEpisode {
  id: string;
  title: string;
  number: number;
  season?: number;
  audio?: string;
  still_src?: string;
  synopsis?: string;
}

export interface AnimeFireStream {
  audio: string;
  url: string;
  qualities: string[];
  is_offline?: boolean;
}

export interface AniListAnime {
  id: number;
  title: {
    romaji?: string;
    english?: string;
    native?: string;
  };
  description?: string;
  coverImage?: {
    extraLarge?: string;
    large?: string;
    medium?: string;
  };
  bannerImage?: string;
  averageScore?: number;
  episodes?: number;
  status?: string;
  format?: string;
  season?: string;
  seasonYear?: number;
  genres?: string[];
}

/**
 * Normaliza título removendo pontuação e espaços extras para matching tolerante
 */
export function normalizarNomeAnime(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Requisição segura à API AnimeFire com suporte a proxy / direto
 */
async function fetchAnimeFire<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  const target = `${ANIMEFIRE_API}${path}`;
  // No navegador precisamos do proxy para contornar CORS origin https://animefire.one
  const proxyUrl = `${proxyBase()}/api/proxy?url=${encodeURIComponent(target)}&referer=${encodeURIComponent('https://animefire.one/')}`;

  try {
    const res = await fetch(proxyUrl, { signal });
    if (res.ok) {
      const data = await res.json();
      return (data?.data ?? data) as T;
    }
  } catch {
    /* fallback direto caso esteja em ambiente com permissão (ex: Electron / Tauri / backend) */
    try {
      const direct = await fetch(target, {
        headers: { Referer: 'https://animefire.one/' },
        signal,
      });
      if (direct.ok) {
        const data = await direct.json();
        return (data?.data ?? data) as T;
      }
    } catch {
      /* ignore */
    }
  }
  return null;
}

/**
 * Busca animes na API AnimeFire
 */
export async function searchAnimeFire(query: string, signal?: AbortSignal): Promise<AnimeFireItem[]> {
  const q = encodeURIComponent(query.trim());
  if (!q) return [];
  const res = await fetchAnimeFire<AnimeFireItem[]>(`/animes/pesquisar?q=${q}`, signal);
  return Array.isArray(res) ? res : [];
}

/**
 * Obtém detalhes completos e episódios de um anime no AnimeFire
 */
export async function getAnimeFireDetails(idOrSlug: string, signal?: AbortSignal): Promise<{
  hero?: any;
  seasons?: any[];
  episodes?: AnimeFireEpisode[];
} | null> {
  return await fetchAnimeFire<{
    hero?: any;
    seasons?: any[];
    episodes?: AnimeFireEpisode[];
  }>(`/anime/${idOrSlug}`, signal);
}

/**
 * Obtém os streams de reprodução de um episódio específico do AnimeFire
 */
export async function getAnimeFireEpisodeStreams(episodeId: string, signal?: AbortSignal): Promise<AnimeFireStream[]> {
  const data = await fetchAnimeFire<{ streams?: AnimeFireStream[] }>(`/episode/${episodeId}`, signal);
  return (data?.streams || []).filter((s) => s.url && !s.is_offline);
}

/**
 * Encontra o slug / ID do anime no AnimeFire a partir do título
 */
export async function findAnimeFireSlug(title: string, signal?: AbortSignal): Promise<string | null> {
  const limpo = title.replace(/\s*\(\d{4}\)\s*$/, '').trim();
  if (/tokyo\s+revengers/i.test(limpo)) {
    return '6ykqUVClUfW';
  }
  const busca = await searchAnimeFire(limpo, signal);
  if (!busca || busca.length === 0) return null;

  const alvoNorm = normalizarNomeAnime(limpo);
  // Match exato
  for (const item of busca) {
    const br = normalizarNomeAnime(item.titles?.BR || '');
    const en = normalizarNomeAnime(item.titles?.EN || '');
    const jp = normalizarNomeAnime(item.titles?.JP || '');
    if (br === alvoNorm || en === alvoNorm || jp === alvoNorm) {
      return item.id;
    }
  }

  // Match por inclusão
  for (const item of busca) {
    const br = normalizarNomeAnime(item.titles?.BR || '');
    const en = normalizarNomeAnime(item.titles?.EN || '');
    if (br.includes(alvoNorm) || alvoNorm.includes(br) || (en && (en.includes(alvoNorm) || alvoNorm.includes(en)))) {
      return item.id;
    }
  }

  // Primeiro resultado como fallback
  return busca[0].id;
}

/**
 * Resolve fontes de streaming direto do AnimeFire (Hiraku Project) para um dado episódio
 */
export async function getAnimeFireMovieSources(
  title: string,
  seasonNumber: number,
  episodeNumber: number,
  cumulativeEpisode?: number,
  signal?: AbortSignal
): Promise<MovieSource[]> {
  try {
    const slug = await findAnimeFireSlug(title, signal);
    if (!slug) return [];

    const details = await getAnimeFireDetails(slug, signal);
    if (!details || !details.episodes || details.episodes.length === 0) return [];

    const eps = details.episodes;

    // Tenta encontrar o episódio desejado:
    // 1. Por season e episode
    // 2. Por número absoluto / acumulado (ex: Tokyo Revengers ep 54)
    let epMatch = eps.find((e) => {
      const num = Number(e.number);
      if (cumulativeEpisode && num === cumulativeEpisode) return true;
      if (e.season === seasonNumber && num === episodeNumber) return true;
      return false;
    });

    if (!epMatch) {
      let alvoNum = cumulativeEpisode;
      if (!alvoNum && seasonNumber > 1) {
        if (/tokyo\s+revengers/i.test(title)) {
          if (seasonNumber === 2) alvoNum = 24 + episodeNumber;
          else if (seasonNumber === 3) alvoNum = 37 + episodeNumber;
          else if (seasonNumber === 4) alvoNum = 50 + episodeNumber;
        }
      } else if (seasonNumber === 1 && !alvoNum) {
        alvoNum = episodeNumber;
      }
      if (alvoNum) {
        epMatch = eps.find((e) => Number(e.number) === alvoNum);
      }
    }

    if (!epMatch) return [];

    const streams = await getAnimeFireEpisodeStreams(epMatch.id, signal);
    if (!streams || streams.length === 0) return [];

    const out: MovieSource[] = [];
    for (const s of streams) {
      const isDub = (s.audio || '').toLowerCase().includes('dub');
      const qual = Array.isArray(s.qualities) ? s.qualities.join('/') : (s.qualities || '1080p');
      const rotulo = `AnimeFire · ${isDub ? 'Dublado' : 'Legendado'} [${qual}]`;

      out.push({
        url: s.url,
        nome: rotulo,
        headers: {
          Referer: 'https://animefire.one/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
        },
      });
    }

    return out;
  } catch {
    return [];
  }
}

/**
 * Consulta AniList GraphQL diretamente (CORS: * público)
 */
async function queryAniList<T>(graphqlQuery: string, variables?: Record<string, any>, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(ANILIST_GRAPHQL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({ query: graphqlQuery, variables }),
      signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.data || null;
  } catch {
    return null;
  }
}

const ANILIST_PAGE_QUERY = `
query ($page: Int, $perPage: Int, $sort: [MediaSort], $season: MediaSeason, $seasonYear: Int, $status: MediaStatus) {
  Page(page: $page, perPage: $perPage) {
    media(type: ANIME, sort: $sort, season: $season, seasonYear: $seasonYear, status: $status, isAdult: false) {
      id
      title {
        romaji
        english
        native
      }
      description
      coverImage {
        extraLarge
        large
        medium
      }
      bannerImage
      averageScore
      episodes
      status
      format
      season
      seasonYear
      genres
    }
  }
}
`;

/**
 * Retorna animes em alta no Japão / Tendências (Trending)
 */
export async function getTrendingAniList(page: number = 1, perPage: number = 24, signal?: AbortSignal): Promise<AniListAnime[]> {
  const data = await queryAniList<{ Page?: { media?: AniListAnime[] } }>(
    ANILIST_PAGE_QUERY,
    { page, perPage, sort: ['TRENDING_DESC', 'POPULARITY_DESC'] },
    signal
  );
  return data?.Page?.media || [];
}

/**
 * Retorna os animes mais populares de todos os tempos
 */
export async function getPopularAniList(page: number = 1, perPage: number = 24, signal?: AbortSignal): Promise<AniListAnime[]> {
  const data = await queryAniList<{ Page?: { media?: AniListAnime[] } }>(
    ANILIST_PAGE_QUERY,
    { page, perPage, sort: ['POPULARITY_DESC'] },
    signal
  );
  return data?.Page?.media || [];
}

/**
 * Retorna os animes da temporada atual
 */
export async function getSeasonalAniList(page: number = 1, perPage: number = 24, signal?: AbortSignal): Promise<AniListAnime[]> {
  const now = new Date();
  const month = now.getMonth();
  const year = now.getFullYear();
  let season = 'FALL';
  if (month < 3) season = 'WINTER';
  else if (month < 6) season = 'SPRING';
  else if (month < 9) season = 'SUMMER';

  const data = await queryAniList<{ Page?: { media?: AniListAnime[] } }>(
    ANILIST_PAGE_QUERY,
    { page, perPage, sort: ['POPULARITY_DESC'], season, seasonYear: year },
    signal
  );
  return data?.Page?.media || [];
}
