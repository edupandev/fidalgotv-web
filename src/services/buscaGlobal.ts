/**
 * Busca global unificada em todas as fontes do fidalGO TV:
 * - Acervo VOD local + Arlesson (vodService.buscar)
 * - TMDB Multi-Search (Filmes, Séries, Animes e Doramas com capa e tmdbId)
 * - Cinemeta + Addons Stremio instalados (com busca nativa de catálogo)
 * - Nuvio Animes (carregarCatalogoNuvioAnimes) + AnimeFire
 */
import { buscar as buscarVodLocal, semAno, type ItemDestaque } from './vodService';
import {
  CINEMETA_BASE,
  fetchJsonAddon,
  getInstalledAddons,
} from './stremioAddonsService';
import { posterUrl } from './tmdbService';
import { carregarCatalogoNuvioAnimes } from './nuvioAnimeCatalog';

const TMDB_API_KEY = '15d2ea6d0dc1d476efbca3eba2b9bbfb';
const TMDB_BASE = 'https://api.themoviedb.org/3';

export interface ResultadoBuscaRemota {
  filmes: ItemDestaque[];
  series: ItemDestaque[];
  animes: ItemDestaque[];
  doramas: ItemDestaque[];
}

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function dedupeKey(item: ItemDestaque): string {
  return `${item.tipo}|${norm(semAno(item.titulo))}|${item.ano || ''}`;
}

async function buscarTmdbMulti(termo: string, signal?: AbortSignal): Promise<ItemDestaque[]> {
  try {
    const url = `${TMDB_BASE}/search/multi?api_key=${TMDB_API_KEY}&language=pt-BR&include_adult=false&query=${encodeURIComponent(termo)}`;
    const r = await fetch(url, { signal });
    if (!r.ok) return [];
    const data = (await r.json()) as {
      results?: Array<{
        id?: number;
        media_type?: string;
        title?: string;
        name?: string;
        release_date?: string;
        first_air_date?: string;
        poster_path?: string | null;
        genre_ids?: number[];
        origin_country?: string[];
        original_language?: string;
      }>;
    };
    const out: ItemDestaque[] = [];
    for (const item of data.results ?? []) {
      if (item.media_type !== 'movie' && item.media_type !== 'tv') continue;
      const titulo = (item.title || item.name || '').trim();
      if (!titulo) continue;
      const ano = (item.release_date || item.first_air_date || '').slice(0, 4);
      const capa = posterUrl(item.poster_path, 'w342') ?? '';
      const genres = item.genre_ids ?? [];
      const countries = item.origin_country ?? [];
      const lang = (item.original_language || '').toLowerCase();

      let tipo: string = item.media_type === 'movie' ? 'f' : 's';
      if (item.media_type === 'tv') {
        const isAnime = genres.includes(16) && (countries.includes('JP') || lang === 'ja');
        const isDorama = !isAnime && (countries.some((c) => ['KR', 'JP', 'CN', 'TW'].includes(c)) || ['ko', 'zh'].includes(lang));
        if (isAnime) tipo = 'a';
        else if (isDorama) tipo = 'd';
      }

      out.push({
        tipo,
        titulo: ano ? `${titulo} (${ano})` : titulo,
        letra: titulo.charAt(0).toUpperCase(),
        ano,
        capa,
        tmdbId: item.id,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function buscarCinemetaEAddons(termo: string, signal?: AbortSignal): Promise<ItemDestaque[]> {
  const q = encodeURIComponent(termo);
  const endpoints: Array<{ url: string; tipo: 'f' | 's' | 'a' }> = [
    { url: `${CINEMETA_BASE}/catalog/movie/top/search=${q}.json`, tipo: 'f' },
    { url: `${CINEMETA_BASE}/catalog/series/top/search=${q}.json`, tipo: 's' },
  ];

  // Inclui addons instalados habilitados que suportam busca de catálogo (Cinebra, AnimeStream, Pleiades, etc.)
  const addons = getInstalledAddons().filter((a) => a.enabled);
  for (const addon of addons) {
    const base = addon.url.replace(/\/manifest\.json$/i, '').replace(/\/$/, '');
    const idLower = addon.id.toLowerCase();
    if (idLower.includes('cinebra')) {
      endpoints.push({ url: `${base}/catalog/movie/cinebra_movies/search=${q}.json`, tipo: 'f' });
      endpoints.push({ url: `${base}/catalog/series/cinebra_series/search=${q}.json`, tipo: 's' });
    } else if (idLower.includes('anime') || idLower.includes('pleiades')) {
      endpoints.push({ url: `${base}/catalog/anime/top/search=${q}.json`, tipo: 'a' });
      endpoints.push({ url: `${base}/catalog/series/top/search=${q}.json`, tipo: 'a' });
    }
  }

  const results = await Promise.all(
    endpoints.map(async (ep) => {
      try {
        const data = await fetchJsonAddon(ep.url, signal);
        const metas = Array.isArray(data?.metas) ? data.metas : [];
        return metas.slice(0, 18).map((m: Record<string, unknown>): ItemDestaque | null => {
          const nome = String(m.name || '').trim();
          if (!nome) return null;
          const rawYear = String(m.releaseInfo || m.year || '');
          const ano = rawYear.match(/(19|20)\d{2}/)?.[0] ?? '';
          const idStr = String(m.imdb_id || m.id || '');
          const imdbId = idStr.startsWith('tt') ? idStr : undefined;
          const capa = typeof m.poster === 'string' && m.poster.startsWith('http') ? m.poster : '';
          return {
            tipo: ep.tipo,
            titulo: ano && !nome.includes(ano) ? `${nome} (${ano})` : nome,
            letra: nome.charAt(0).toUpperCase(),
            ano,
            capa,
            imdbId,
          };
        }).filter((x: ItemDestaque | null): x is ItemDestaque => x !== null);
      } catch {
        return [] as ItemDestaque[];
      }
    }),
  );

  return results.flat();
}

let nuvioCache: ItemDestaque[] | null = null;
async function buscarNuvioAnimes(termo: string, signal?: AbortSignal): Promise<ItemDestaque[]> {
  try {
    if (!nuvioCache) {
      const cat = await carregarCatalogoNuvioAnimes(signal);
      nuvioCache = cat.filas.flatMap((fila) => fila.itens);
    }
    const alvo = norm(termo);
    return (nuvioCache ?? []).filter((a) => norm(a.titulo).includes(alvo)).slice(0, 24);
  } catch {
    return [];
  }
}

export async function buscarEmTodasFontes(
  termo: string,
  temListaFilmes: boolean,
  signal?: AbortSignal,
): Promise<ResultadoBuscaRemota> {
  const [locais, tmdb, addons, nuvio] = await Promise.all([
    temListaFilmes
      ? buscarVodLocal(termo)
          .then((list) =>
            list.map((a): ItemDestaque => ({
              tipo: a.serie ? 's' : 'f',
              titulo: a.titulo,
              letra: a.letra,
              ano: a.ano,
              capa: '',
            })),
          )
          .catch(() => [] as ItemDestaque[])
      : Promise.resolve([] as ItemDestaque[]),
    buscarTmdbMulti(termo, signal),
    buscarCinemetaEAddons(termo, signal),
    buscarNuvioAnimes(termo, signal),
  ]);

  // Mescla preservando capa/tmdbId/imdbId quando o mesmo título aparece em múltiplas fontes
  const mapa = new Map<string, ItemDestaque>();
  const inserir = (item: ItemDestaque) => {
    const k = dedupeKey(item);
    const kSemAno = `${item.tipo}|${norm(semAno(item.titulo))}|`;
    const existente = mapa.get(k) ?? (item.ano ? mapa.get(kSemAno) : undefined);
    if (!existente) {
      mapa.set(k, item);
      return;
    }
    mapa.set(k, {
      ...existente,
      capa: existente.capa || item.capa,
      tmdbId: existente.tmdbId ?? item.tmdbId,
      imdbId: existente.imdbId ?? item.imdbId,
      ano: existente.ano || item.ano,
      letra: existente.letra || item.letra,
    });
  };

  // Prioridade: TMDB (capa + tmdbId) + Local VOD (stream direto) + Addons Stremio + Nuvio Animes
  for (const item of [...tmdb, ...locais, ...addons, ...nuvio]) {
    inserir(item);
  }

  const filmes: ItemDestaque[] = [];
  const series: ItemDestaque[] = [];
  const animes: ItemDestaque[] = [];
  const doramas: ItemDestaque[] = [];

  for (const item of mapa.values()) {
    if (item.tipo === 'f') filmes.push(item);
    else if (item.tipo === 'a') animes.push(item);
    else if (item.tipo === 'd') doramas.push(item);
    else series.push(item);
  }

  return {
    filmes: filmes.slice(0, 60),
    series: series.slice(0, 60),
    animes: animes.slice(0, 48),
    doramas: doramas.slice(0, 48),
  };
}
