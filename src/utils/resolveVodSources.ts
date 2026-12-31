import type { Movie, MovieSource } from '../types/movie';
import { httpsFirst } from './sourceOrder';
import { proxyBase } from './streamUrl';
import { buscarStreamsAddons } from '../services/stremioAddonsService';
import { getAnimeFireMovieSources } from '../services/hirakuAnimeService';

function isAllowedTargetHost(hostname: string): boolean {
  return (
    hostname === 'dark-glade-b156.aa4f20382505.workers.dev' ||
    hostname === 'www-fontedecanais-live.77zzhf54vdll71.com' ||
    hostname.endsWith('.77zzhf54vdll71.com')
  );
}

/** Resolve ao abrir o título: URLs assinadas não ficam gravadas no catálogo. */
export async function resolveVodSources(
  sources: MovieSource[],
  signal: AbortSignal,
  movie?: Movie | null,
  onFirstSource?: (sources: MovieSource[]) => void,
): Promise<MovieSource[]> {
  const candidates = sources.filter((source) => {
    try {
      const url = new URL(source.url);
      if (url.protocol === 'http:' && url.hostname === 'dbonline.tech-cdn.top') return true;
      if (['http:', 'https:'].includes(url.protocol) && url.hostname === 'hubby-dmca.com') return true;
      return false;
    } catch {
      return false;
    }
  }).slice(0, 3);

  const isAnimeItem = Boolean(
    movie && (
      movie.origem?.tipo === 'a' ||
      movie.category === 'animes' ||
      /anime/i.test(movie.category || '') ||
      /anime/i.test(movie.seriesName || movie.name || '') ||
      /tokyo\s*revengers/i.test(movie.seriesName || movie.name || '')
    )
  );

  const preferredVersao = movie?.preferredVersao || (typeof localStorage !== 'undefined' ? localStorage.getItem('fidalgo_preferred_audio') : null) || 'dub';

  const buildSourceList = (addonStreams: MovieSource[], resolved: MovieSource[], remaining: MovieSource[]) => {
    const httpFontesNuvio = httpsFirst(addonStreams.filter((s) => !s.url.startsWith('magnet:')));
    const httpDaVersao = httpFontesNuvio.filter(s => s.versao === preferredVersao);
    const httpOutras = httpFontesNuvio.filter(s => s.versao !== preferredVersao);

    const isDead = (u: string) => /pub-bda823ef358c448ea310cdf9539f9628\\.r2\\.dev|frostview|nexustvplay|corruptx|vaiagora|vivlar|64\\.31\\.23\\.207/i.test(u);
    const m3uValidos = httpsFirst(remaining.filter((s) => !s.url.startsWith('magnet:') && !s.url.includes('dbonline.tech-cdn.top') && !isDead(s.url)));
    const m3uDbonline = remaining.filter((s) => s.url.includes('dbonline.tech-cdn.top') && !isDead(s.url));

    const fontesHttp = [
      ...httpDaVersao,
      ...httpOutras,
      ...httpsFirst(resolved.filter((s) => !s.url.startsWith('magnet:'))),
      ...m3uValidos,
      ...m3uDbonline,
    ];

    const fontesMagnet = [
      ...addonStreams.filter((s) => s.url.startsWith('magnet:')),
      ...remaining.filter((s) => s.url.startsWith('magnet:')),
    ];

    const combinadas = [...fontesHttp, ...fontesMagnet];
    const seen = new Set<string>();
    return combinadas.filter((source) => {
      if (source.url.startsWith('stremio://') || source.url.startsWith('nuvio://')) return false;
      if (seen.has(source.url)) return false;
      seen.add(source.url);
      return true;
    });
  };

  /*
   * Avisa a cada addon que responde (não só no primeiro): a lista cresce na
   * tela enquanto os lentos ainda buscam. Quem ouve preserva a fonte tocando.
   */
  let parcialAddons: MovieSource[] = [];
  let parcialAnime: MovieSource[] = [];
  const dispatchEarly = () => {
    if (!onFirstSource) return;
    const juntas = [...parcialAddons, ...parcialAnime];
    if (!juntas.some((s) => !s.url.startsWith('magnet:'))) return;
    onFirstSource(buildSourceList(juntas, [], sources));
  };
  // A resolução antiga (dbonline/hubby) tem o prazo dela; os addons têm o próprio, por addon.
  const ctlAntiga = new AbortController();
  const prazoAntiga = setTimeout(() => ctlAntiga.abort(), 6000);
  const cortarAntiga = () => ctlAntiga.abort();
  signal.addEventListener('abort', cortarAntiga);

  // Busca concorrente de resolução legada + streams dos addons (FenixFlix e Mico-Leão) + AnimeFire (Hiraku)
  const [resolvedPairs, addonStreams, animeFireStreams] = await Promise.all([
    Promise.all(
      candidates.map(async (source) => {
        try {
          const response = await fetch(`${proxyBase()}/api/resolve-vod?url=${encodeURIComponent(source.url)}`, { signal: ctlAntiga.signal });
          if (!response.ok) return null;
          const data = await response.json();
          const url = new URL(data.url);
          if (url.protocol !== 'https:' || !isAllowedTargetHost(url.hostname)) return null;
          return {
            original: source.url,
            resolved: { ...source, url: url.href, originalUrl: source.url } as MovieSource,
          };
        } catch {
          return null;
        }
      }),
    ),
    movie
      ? buscarStreamsAddons({
          type: movie.type || 'movie',
          name: movie.seriesName || movie.name,
          year: movie.year,
          tmdbId: movie.tmdbId,
          imdbId: movie.imdbId,
          seasonNumber: movie.seasonNumber,
          episodeNumber: movie.episodeNumber,
          cumulativeEpisode: movie.cumulativeEpisodeNumber,
          isAnime: isAnimeItem,
          signal,
          aoChegar: (parcial) => { parcialAddons = parcial; dispatchEarly(); },
        }).catch(() => [])
      : Promise.resolve([]),
    movie && isAnimeItem
      ? getAnimeFireMovieSources(
          movie.seriesName || movie.name,
          movie.seasonNumber || 1,
          movie.episodeNumber || 1,
          movie.cumulativeEpisodeNumber,
          signal,
        ).then((streams) => {
          parcialAnime = streams;
          dispatchEarly();
          return streams;
        }).catch(() => [])
      : Promise.resolve([]),
  ]);

  clearTimeout(prazoAntiga);
  signal.removeEventListener('abort', cortarAntiga);

  const resolvedHubbyOriginals = new Set<string>();
  const resolved: MovieSource[] = [];
  for (const pair of resolvedPairs) {
    if (!pair) continue;
    resolved.push(pair.resolved);
    try {
      if (new URL(pair.original).hostname === 'hubby-dmca.com') {
        resolvedHubbyOriginals.add(pair.original);
      }
    } catch {
      /* ignore */
    }
  }

  const remaining = sources.filter((s) => !resolvedHubbyOriginals.has(s.url));
  const todasAddons = [...addonStreams, ...animeFireStreams];
  return buildSourceList(todasAddons, resolved, remaining);
}
