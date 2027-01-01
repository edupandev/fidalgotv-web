/**
 * Catálogo do Yumeiro para a Tela Inicial do fidalGO TV.
 *
 * Replica as prateleiras oficiais de `YumeiroCatalog` (Trending, Top 10,
 * Filmes Populares, Séries em Alta, Animes, Doramas K-Drama/J-Drama e
 * Infantil/Animações) via TMDB em pt-BR, devolvendo itens compatíveis com
 * `ItemDestaque` para abrir diretamente no player/addons do fidalGO.
 */
import type { FilaDestaque, ItemDestaque } from './vodService';

const TMDB_API_KEY = '15d2ea6d0dc1d476efbca3eba2b9bbfb';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const IMG_POSTER = 'https://image.tmdb.org/t/p/w500';
const IMG_BACKDROP = 'https://image.tmdb.org/t/p/w1280';

export interface ItemYumeiro extends ItemDestaque {
  nota?: number;
  fundo?: string;
  sinopse?: string;
  origem: 'Yumeiro';
}

export interface FilaYumeiro extends FilaDestaque {
  id: string;
  filtro: 'all' | 'anime' | 'movie' | 'series' | 'drama';
  itens: ItemYumeiro[];
}

export interface DadosCatalogoYumeiro {
  hero: ItemYumeiro[];
  top10: ItemYumeiro[];
  filas: FilaYumeiro[];
}

interface TmdbEntry {
  id: number;
  media_type?: 'movie' | 'tv' | 'person';
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
  original_language?: string;
}

function primeiraLetra(titulo: string): string {
  const m = titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().match(/[A-Z]/);
  return m ? m[0] : '#';
}

function inferirTipo(entry: TmdbEntry, fallback: 'f' | 's' | 'a' | 'd'): 'f' | 's' | 'a' | 'd' {
  const genres = entry.genre_ids ?? [];
  const lang = entry.original_language ?? '';
  if (fallback === 'a' || (genres.includes(16) && lang === 'ja')) return 'a';
  if (fallback === 'd' || (entry.media_type === 'tv' && ['ko', 'zh', 'th'].includes(lang) && !genres.includes(16))) return 'd';
  if (entry.media_type === 'movie') return 'f';
  if (entry.media_type === 'tv') return 's';
  return fallback;
}

function mapEntry(entry: TmdbEntry, fallbackTipo: 'f' | 's' | 'a' | 'd'): ItemYumeiro | null {
  if (entry.media_type === 'person') return null;
  const titulo = (entry.title || entry.name || '').trim();
  if (!titulo || !entry.poster_path) return null;
  const data = entry.release_date || entry.first_air_date || '';
  const ano = data.slice(0, 4);
  return {
    tipo: inferirTipo(entry, fallbackTipo),
    titulo,
    letra: primeiraLetra(titulo),
    ano,
    capa: `${IMG_POSTER}${entry.poster_path}`,
    fundo: entry.backdrop_path ? `${IMG_BACKDROP}${entry.backdrop_path}` : undefined,
    sinopse: entry.overview?.trim() || undefined,
    nota: entry.vote_average && entry.vote_average > 0 ? Number(entry.vote_average.toFixed(1)) : undefined,
    tmdbId: entry.id,
    origem: 'Yumeiro',
  };
}

async function fetchTmdbList(endpoint: string, fallbackTipo: 'f' | 's' | 'a' | 'd', limit = 18): Promise<ItemYumeiro[]> {
  try {
    const sep = endpoint.includes('?') ? '&' : '?';
    const url = `${TMDB_BASE}${endpoint}${sep}api_key=${TMDB_API_KEY}&language=pt-BR`;
    const r = await fetch(url);
    if (!r.ok) return [];
    const data = (await r.json()) as { results?: TmdbEntry[] };
    const seen = new Set<number>();
    const out: ItemYumeiro[] = [];
    for (const raw of data.results ?? []) {
      if (seen.has(raw.id)) continue;
      const mapped = mapEntry(raw, fallbackTipo);
      if (!mapped) continue;
      seen.add(raw.id);
      out.push(mapped);
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

let cachePromessa: Promise<DadosCatalogoYumeiro> | null = null;

export function carregarCatalogoYumeiro(): Promise<DadosCatalogoYumeiro> {
  if (cachePromessa) return cachePromessa;

  cachePromessa = (async () => {
    const [
      trendingAll,
      popularMovies,
      trendingTv,
      animes,
      doramas,
      animacoes,
    ] = await Promise.all([
      fetchTmdbList('/trending/all/day', 'f', 16),
      fetchTmdbList('/movie/popular', 'f', 18),
      fetchTmdbList('/trending/tv/week', 's', 18),
      fetchTmdbList('/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc', 'a', 18),
      fetchTmdbList('/discover/tv?with_genres=18&with_original_language=ko&sort_by=popularity.desc', 'd', 18),
      fetchTmdbList('/discover/movie?with_genres=16&sort_by=popularity.desc', 'f', 16),
    ]);

    const hero = trendingAll.filter((i) => i.capa).slice(0, 6);
    const top10 = trendingAll.slice(0, 10);

    const filas: FilaYumeiro[] = [];
    if (trendingAll.length) {
      filas.push({ id: 'yu-trending', titulo: 'Em alta no Yumeiro', filtro: 'all', itens: trendingAll });
    }
    if (animes.length) {
      filas.push({ id: 'yu-anime', titulo: 'Animes em alta · Yumeiro', filtro: 'anime', itens: animes });
    }
    if (popularMovies.length) {
      filas.push({ id: 'yu-movies', titulo: 'Filmes populares · Yumeiro', filtro: 'movie', itens: popularMovies });
    }
    if (trendingTv.length) {
      filas.push({ id: 'yu-series', titulo: 'Séries em alta · Yumeiro', filtro: 'series', itens: trendingTv });
    }
    if (doramas.length) {
      filas.push({ id: 'yu-drama', titulo: 'Doramas & K-Drama · Yumeiro', filtro: 'drama', itens: doramas });
    }
    if (animacoes.length) {
      filas.push({ id: 'yu-kids', titulo: 'Animações & Família · Yumeiro', filtro: 'movie', itens: animacoes });
    }

    return { hero, top10, filas };
  })();

  return cachePromessa;
}
