import type { MovieSource } from '../types/movie';
import type { ItemDestaque } from './vodService';
import { ehTv } from '../plataforma/tv';
import { proxyBase } from '../utils/streamUrl';

// Idioma das fontes: dublagem só estrangeira (espanhol, francês…) sem PT nem áudio original é descartada.
const OUTRO_IDIOMA = /🇲🇽|🇪🇸|🇫🇷|🇮🇹|🇩🇪|🇷🇺|🇮🇳|🇹🇷|🇵🇱|🇺🇦|\b(latino|lat|castellano|spanish|español|espanol|french|truefrench|vff|vf|italian|ita|german|ger|russian|rus|hindi|tamil|telugu|turkish|polish|ukr)\b/i;
const AUDIO_ORIGINAL = /🇬🇧|🇺🇸|🇯🇵|🇰🇷|🇨🇳|\b(eng|english|ingl[eê]s|original|multi|jap|japanese|jpn|kor|korean)\b/i;
const GRUPO_BR = /bludv|comando|\bp82\b|lapumia|thepirateshare|torrentdosfilmes|wolverdon|ondebaixa|vacatorrent|ofilmestorrent|baixafilmes/i;

/** Áudio em português do Brasil? (mesma regra do app Android, StremioAddons.kt) */
function ehPtBr(fullText: string, bingeGroup: string): boolean {
  const grupoBr = GRUPO_BR.test(fullText);
  // "LEGENDADO" / "PTBR SUBS": legenda em português, não dublagem.
  const soLegendaPt = /legendado|\bpt[-_. ]?br[-_. ]?(subs?|legendas?)\b/i.test(fullText) && !/dublado|dublagem|\bdual\b|nacional/i.test(fullText);
  // Português de Portugal não conta.
  const ptPortugal = /\bpt[-_. ]?pt\b|portugal/i.test(fullText) && !/🇧🇷|\bpt[-_. ]?br\b|brasil|nacional/i.test(fullText) && !grupoBr;
  const sinalBr = (bingeGroup.includes('-dub-') ||
    /dublado|dublagem|🇧🇷|🇵🇹|\bpt[-_. ]?br\b|\bnacional\b|portugu[eê]s/i.test(fullText) || grupoBr) && !soLegendaPt && !ptPortugal;
  // "Dual" sozinho (sem 🇵🇹 nem grupo BR) costuma ser hindi/alemão + inglês.
  const dualBr = bingeGroup.includes('-dual-') && !OUTRO_IDIOMA.test(fullText);
  return sinalBr || dualBr;
}



export interface StremioAddon {
  id: string;
  name: string;
  url: string;
  manifestUrl: string;
  description?: string;
  version?: string;
  enabled: boolean;
  builtIn?: boolean;
  types?: string[];
  resources?: any[];
}

export const FROSTSTREAM_BASE =
  'https://froststream.cloutteam.com';

export const FENIX_BASE =
  'https://fenixflix.fenixhub.online/qualities=4k,1080p,720p,sd%7Caudio=dublado,legendado%7Ccatalogs=populares_movie,populares_series,recentes_movie,recentes_series';

export const BESTCINE_BASE =
  'https://bestcine.dpdns.org';

export const BSCINE_BASE =
  'https://bscine.alwaysdata.net';

export const ZEUS_BASE =
  'https://zeus-br.shardweb.app/v1-pnv9b-q3i-a3-mb-c3';

export const SUPERSTREAM_BASE =
  'https://da5f663b4690-superstream.baby-beamup.club';

export const UNIOFLIX_BASE =
  'https://bcf125302240-unioflix.baby-beamup.club';

export const MAGNETFLIX_BASE =
  'https://magnetflix.magnetbr.online';

export const PENGUPLAY_BASE =
  'https://pengu.uk';

export const STREAMING_CATALOGS_BASE =
  'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club/bmZ4LGRucCxhbXAsYXRwLGhibSxwbXAsZ29wLGNydTo6QlI6MTc5NDA3NzI0NjI1ODowOjA6QlI%3D';

export const CINEBRA_BASE =
  'https://cinebra.pages.dev/addon/kmkgvyeyar';

export const ANIMESTREAM_BASE =
  'https://animestream-addon.keypop3750.workers.dev';

export const PLEIADES_BASE =
  'https://pleiadesstream.duckdns.org/addon/pleiades';

/** Addons obsoletos substituídos pela nova grade (mantendo os de animes PleiadesStream e AnimeStream). */
const ADDONS_REMOVIDOS = ['inova-play-alt', 'mico-leao', 'cinebra', 'streaming-catalogs'];
const URLS_REMOVIDAS = /torrentio|inova-play-alt|mico-leao|stremio-brazilian-addon/i;

function addonRemovido(a: StremioAddon): boolean {
  return ADDONS_REMOVIDOS.includes(a.id) || URLS_REMOVIDAS.test(`${a.url} ${a.manifestUrl || ''}`);
}

let lastSearchBestCineNeedsAuth = false;
let lastSearchPenguPlayNeedsAuth = false;

export function didBestCineRequireAuth(): boolean {
  return lastSearchBestCineNeedsAuth;
}

export function didPenguPlayRequireAuth(): boolean {
  return lastSearchPenguPlayNeedsAuth;
}

export function isBestCineAuthenticated(): boolean {
  try {
    const bc = getInstalledAddons().find((a) => a.id === 'bestcine');
    if (!bc) return false;
    const url = (bc.url || '').trim().replace(/\/$/, '');
    const raiz = BESTCINE_BASE.replace(/\/$/, '');
    return url.length > raiz.length && url.startsWith(raiz);
  } catch {
    return false;
  }
}

export function isPenguPlayAuthenticated(): boolean {
  try {
    const pg = getInstalledAddons().find((a) => a.id === 'penguplay');
    if (!pg) return false;
    const url = (pg.url || '').trim().replace(/\/$/, '');
    const raiz = PENGUPLAY_BASE.replace(/\/$/, '');
    return url.length > raiz.length && url.startsWith(raiz);
  } catch {
    return false;
  }
}

function normalizarTokenOuUrl(tokenOrUrl: string, prefixar: (token: string) => string): { baseUrl: string; manifestUrl: string } {
  let url = (tokenOrUrl || '').trim();
  if (!url) throw new Error('Token ou link vazio');
  if (url.startsWith('stremio://') || url.startsWith('nuvio://')) {
    url = url.replace(/^(stremio|nuvio):\/\//i, 'https://');
  }
  const baseUrl = /^https?:\/\//i.test(url)
    ? (url.endsWith('/manifest.json') ? url.slice(0, -'/manifest.json'.length) : url.replace(/\/$/, ''))
    : prefixar(url.replace(/^\/+|\/+$/g, ''));
  return { baseUrl, manifestUrl: `${baseUrl}/manifest.json` };
}

function atualizarOuInserirAddonConfigurado(defId: string, baseUrl: string, manifestUrl: string): StremioAddon {
  const addons = getInstalledAddons();
  let item = addons.find((a) => a.id === defId);
  if (!item) {
    const padrao = DEFAULT_STREMIO_ADDONS.find((d) => d.id === defId)!;
    item = { ...padrao, url: baseUrl, manifestUrl, enabled: true };
    addons.unshift(item);
  } else {
    item.url = baseUrl;
    item.manifestUrl = manifestUrl;
    item.enabled = true;
  }
  addonStreamsCache.clear();
  saveInstalledAddons(addons);
  return item;
}

export function setBestCineToken(tokenOrUrl: string): StremioAddon {
  const { baseUrl, manifestUrl } = normalizarTokenOuUrl(tokenOrUrl, (t) => `${BESTCINE_BASE}/${t}`);
  return atualizarOuInserirAddonConfigurado('bestcine', baseUrl, manifestUrl);
}

export function setPenguPlayToken(tokenOrUrl: string): StremioAddon {
  const { baseUrl, manifestUrl } = normalizarTokenOuUrl(
    tokenOrUrl,
    (t) => `${PENGUPLAY_BASE}/${encodeURIComponent(JSON.stringify({ auth_token: t }))}`,
  );
  return atualizarOuInserirAddonConfigurado('penguplay', baseUrl, manifestUrl);
}

export function updateAddonUrl(id: string, rawUrl: string): StremioAddon {
  let url = (rawUrl || '').trim();
  if (!url) throw new Error('URL vazia');
  if (url.startsWith('stremio://') || url.startsWith('nuvio://')) {
    url = url.replace(/^(stremio|nuvio):\/\//i, 'https://');
  }
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const manifestUrl = url.endsWith('/manifest.json') ? url : `${url.replace(/\/$/, '')}/manifest.json`;
  const baseUrl = manifestUrl.replace(/\/manifest\.json$/, '');
  return atualizarOuInserirAddonConfigurado(id, baseUrl, manifestUrl);
}

export const DEFAULT_STREMIO_ADDONS: StremioAddon[] = [
  {
    id: 'bscine',
    name: 'BsCine (PT-BR)',
    url: BSCINE_BASE,
    manifestUrl: `${BSCINE_BASE}/manifest.json`,
    description: 'Streams diretos em português (dublado/HD) via BsCine.',
    version: '1.0.0',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series'],
    resources: ['stream'],
  },
  {
    id: 'zeus',
    name: 'Zeus ⚡ (PT-BR)',
    url: ZEUS_BASE,
    manifestUrl: `${ZEUS_BASE}/manifest.json`,
    description: 'Animes, filmes, séries, doramas e novelas dublados e legendados em link direto.',
    version: '0.39.4',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series'],
    resources: ['stream', 'subtitles', 'catalog', 'meta'],
  },
  {
    id: 'froststream',
    name: 'FrostStream',
    url: FROSTSTREAM_BASE,
    manifestUrl: `${FROSTSTREAM_BASE}/manifest.json`,
    description: 'Filmes e séries com múltiplas fontes diretas.',
    version: '2.3.0',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series'],
    resources: ['meta', 'stream'],
  },
  {
    id: 'fenixflix',
    name: 'FenixFlix (PT-BR)',
    url: FENIX_BASE,
    manifestUrl: `${FENIX_BASE}/manifest.json`,
    description: 'Filmes, séries, novelas, doramas e animes dublados e legendados em português.',
    version: '1.3.1',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series', 'anime'],
    resources: ['stream', 'catalog', 'meta'],
  },
  {
    id: 'bestcine',
    name: 'BestCine',
    url: BESTCINE_BASE,
    manifestUrl: `${BESTCINE_BASE}/manifest.json`,
    description: 'Multi-source PT-BR (requer login gratuito com Google em bestcine.dpdns.org).',
    version: '14.0.0',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series', 'anime'],
    resources: ['catalog', 'meta', 'stream'],
  },
  {
    id: 'penguplay',
    name: 'PenguPlay',
    url: PENGUPLAY_BASE,
    manifestUrl: `${PENGUPLAY_BASE}/manifest.json`,
    description: 'Filmes e séries multi-idioma (requer auth_token de pengu.uk).',
    version: '1.4.0',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series', 'tv'],
    resources: ['stream', 'meta', 'catalog', 'subtitles'],
  },
  {
    id: 'superstream',
    name: 'SuperStream',
    url: SUPERSTREAM_BASE,
    manifestUrl: `${SUPERSTREAM_BASE}/manifest.json`,
    description: 'Busca por título e ano com detecção de legendado.',
    version: '1.0.2',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series'],
    resources: ['stream'],
  },
  {
    id: 'unioflix',
    name: 'UnioFlix',
    url: UNIOFLIX_BASE,
    manifestUrl: `${UNIOFLIX_BASE}/manifest.json`,
    description: 'Streams HTTP de filmes e séries em múltiplos provedores.',
    version: '1.0.0',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series'],
    resources: ['stream'],
  },
  {
    id: 'magnetflix',
    name: 'MagnetFlix (PT-BR)',
    url: MAGNETFLIX_BASE,
    manifestUrl: `${MAGNETFLIX_BASE}/manifest.json`,
    description: 'Filmes, séries, animes e doramas em português.',
    version: '1.0.0',
    enabled: true,
    builtIn: true,
    types: ['movie', 'series', 'anime'],
    resources: ['stream'],
  },
  {
    id: 'pleiades',
    name: 'PleiadesStream (Animes & Doramas)',
    url: PLEIADES_BASE,
    manifestUrl: `${PLEIADES_BASE}/manifest.json`,
    description: 'Animes, doramas e filmes dublados e legendados em alta qualidade.',
    version: '1.53.0',
    enabled: true,
    builtIn: true,
    types: ['anime', 'series', 'movie'],
    resources: ['stream', 'meta'],
  },
  {
    id: 'animestream',
    name: 'AnimeStream (Catálogo de Animes)',
    url: ANIMESTREAM_BASE,
    manifestUrl: `${ANIMESTREAM_BASE}/manifest.json`,
    description: 'Catálogo oficial de animes Nuvio: Em Exibição, Melhores Avaliados, Temporada e Filmes.',
    version: '1.6.0',
    enabled: true,
    builtIn: true,
    types: ['anime', 'series', 'movie'],
    resources: ['catalog', 'meta'],
  },
];

export const COMMUNITY_ADDONS_PRESETS = [
  {
    id: 'opensubtitles-v3',
    name: 'OpenSubtitles v3',
    description: 'Legendas oficiais em português e múltiplos idiomas direto do OpenSubtitles.',
    manifestUrl: 'https://opensubtitles-v3.strem.fun/manifest.json',
  },
  {
    id: 'anime-kitsu',
    name: 'Anime Kitsu (catálogo)',
    description: 'Catálogo completo de animes integrado ao Kitsu.io.',
    manifestUrl: 'https://anime-kitsu.strem.fun/manifest.json',
  },
];

/** Busca JSON de addon com fallback transparente via `/api/proxy` quando CORS/Origin bloqueia no navegador. */
export async function fetchJsonAddon(url: string, signal?: AbortSignal): Promise<any | null> {
  const precisaProxyDireto = url.includes('froststream.cloutteam.com');
  if (!precisaProxyDireto) {
    try {
      const res = await fetch(url, { signal });
      if (res.ok) return await res.json();
    } catch {
      /* segue para fallback pelo proxy do servidor fidalGO */
    }
  }
  try {
    const proxied = `${proxyBase()}/api/proxy?url=${encodeURIComponent(url)}`;
    const resP = await fetch(proxied, { signal });
    if (!resP.ok) return null;
    return await resP.json();
  } catch {
    return null;
  }
}

const CHAVE_ADDONS = 'saimo-stremio-addons';
const TMDB_API_KEY = '15d2ea6d0dc1d476efbca3eba2b9bbfb';

export function getInstalledAddons(): StremioAddon[] {
  try {
    const raw = localStorage.getItem(CHAVE_ADDONS);
    if (!raw) return DEFAULT_STREMIO_ADDONS;
    let list: StremioAddon[] = JSON.parse(raw);
    if (!Array.isArray(list) || list.length === 0) return DEFAULT_STREMIO_ADDONS;
    list = list.filter((a) => !addonRemovido(a));

    // Garante que os 9 addons oficiais existam na lista, preservando toggle e token/URL configurado
    const porId = new Map(list.map((a) => [a.id, a]));
    const configurados = new Set(['bestcine', 'penguplay', 'unioflix', 'magnetflix', 'froststream', 'fenixflix', 'zeus']);
    const resultado: StremioAddon[] = [];
    for (const def of DEFAULT_STREMIO_ADDONS) {
      const existing = porId.get(def.id);
      if (existing) {
        const manterUrl =
          configurados.has(def.id) &&
          existing.url &&
          existing.url !== def.url &&
          !existing.url.includes('froststream.cloutteam.com/usr_60a613bd878a9f284e7e');
        resultado.push({
          ...def,
          enabled: existing.enabled,
          url: manterUrl ? existing.url : def.url,
          manifestUrl: manterUrl ? (existing.manifestUrl || `${existing.url}/manifest.json`) : def.manifestUrl,
        });
      } else {
        resultado.push(def);
      }
    }
    const idsPadrao = new Set(DEFAULT_STREMIO_ADDONS.map((d) => d.id));
    for (const a of list) {
      if (!idsPadrao.has(a.id)) resultado.push(a);
    }
    return resultado;
  } catch {
    return DEFAULT_STREMIO_ADDONS;
  }
}

export function saveInstalledAddons(addons: StremioAddon[]): void {
  localStorage.setItem(CHAVE_ADDONS, JSON.stringify(addons));
  window.dispatchEvent(new CustomEvent('saimo-addons-mudou', { detail: addons }));
}

export function toggleAddon(id: string, enabled?: boolean): void {
  const addons = getInstalledAddons().map((a) => {
    if (a.id === id) {
      return { ...a, enabled: enabled !== undefined ? enabled : !a.enabled };
    }
    return a;
  });
  saveInstalledAddons(addons);
}

export function removeAddon(id: string): void {
  const addons = getInstalledAddons().filter((a) => a.id !== id);
  saveInstalledAddons(addons);
}

export async function addCustomAddon(rawUrl: string): Promise<StremioAddon> {
  let url = rawUrl.trim();
  if (url.startsWith('stremio://') || url.startsWith('nuvio://')) {
    url = url.replace(/^(stremio|nuvio):\/\//i, 'https://');
  }
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = `https://${url}`;
  }

  const manifestUrl = url.endsWith('/manifest.json') ? url : `${url.replace(/\/$/, '')}/manifest.json`;
  const baseUrl = manifestUrl.replace(/\/manifest\.json$/, '');

  const manifest = await fetchJsonAddon(manifestUrl);
  if (!manifest || !manifest.id || !manifest.name) {
    throw new Error('Manifesto inválido ou inacessível (faltando id ou name)');
  }

  const rawId = String(manifest.id).toLowerCase().replace(/[^a-z0-9-_]/g, '-');
  if (URLS_REMOVIDAS.test(baseUrl)) {
    throw new Error('Este addon foi substituído na grade oficial do fidalGO');
  }
  const id =
    baseUrl.includes('bestcine.dpdns.org') || rawId.includes('bestcine')
      ? 'bestcine'
      : baseUrl.includes('pengu.uk') || rawId.includes('penguplay')
      ? 'penguplay'
      : baseUrl.includes('froststream') || rawId.includes('froststream')
      ? 'froststream'
      : baseUrl.includes('fenixhub.online') || rawId.includes('fenixflix')
      ? 'fenixflix'
      : baseUrl.includes('bscine') || rawId.includes('bscine')
      ? 'bscine'
      : baseUrl.includes('zeus-br') || rawId.includes('zeus')
      ? 'zeus'
      : baseUrl.includes('superstream') || rawId.includes('superstream')
      ? 'superstream'
      : baseUrl.includes('unioflix') || rawId.includes('unioflix')
      ? 'unioflix'
      : baseUrl.includes('magnetflix') || rawId.includes('magnetflix')
      ? 'magnetflix'
      : baseUrl.includes('pleiadesstream') || rawId.includes('pleiades')
      ? 'pleiades'
      : baseUrl.includes('animestream') || rawId.includes('animestream')
      ? 'animestream'
      : rawId;

  const types = Array.isArray(manifest.types) && manifest.types.length > 0
    ? manifest.types
    : ['movie', 'series', 'anime'];

  const novo: StremioAddon = {
    id,
    name: manifest.name,
    url: baseUrl,
    manifestUrl,
    description: manifest.description || '',
    version: manifest.version || '1.0.0',
    enabled: true,
    builtIn: DEFAULT_STREMIO_ADDONS.some((d) => d.id === id),
    types,
    resources: manifest.resources || [],
  };

  const lista = getInstalledAddons().filter((a) => a.id !== id);
  lista.unshift(novo);
  saveInstalledAddons(lista);
  return novo;
}

interface StremioStream {
  name?: string;
  title?: string;
  description?: string;
  url?: string;
  externalUrl?: string;
  infoHash?: string;
  fileIdx?: number;
  sources?: string[];
  headers?: Record<string, string>;
  behaviorHints?: {
    filename?: string;
    bingeGroup?: string;
    proxyHeaders?: {
      request?: Record<string, string>;
      response?: Record<string, string>;
      [key: string]: any;
    };
    notWebReady?: boolean;
    [key: string]: any;
  };
}

const imdbIdCache = new Map<string, Promise<string | null>>();
const tmdbSearchCache = new Map<string, Promise<number | null>>();

export async function getImdbId(tmdbId: number, type: 'movie' | 'series'): Promise<string | null> {
  const chave = `${type}:${tmdbId}`;
  if (imdbIdCache.has(chave)) return imdbIdCache.get(chave)!;

  const promessa = (async () => {
    const mediaType = type === 'series' ? 'tv' : 'movie';
    try {
      const res = await fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}/external_ids?api_key=${TMDB_API_KEY}`);
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.imdb_id === 'string' && data.imdb_id.startsWith('tt')) {
          return data.imdb_id as string;
        }
      }
    } catch { /* ignora */ }

    try {
      const res = await fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}`);
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.imdb_id === 'string' && data.imdb_id.startsWith('tt')) {
          return data.imdb_id as string;
        }
        const orig = data?.original_title || data?.original_name;
        if (typeof orig === 'string' && orig.trim()) {
          return await searchCinemetaImdbId(orig.trim(), type);
        }
      }
    } catch { /* ignora */ }
    return null;
  })();

  imdbIdCache.set(chave, promessa);
  return promessa;
}

export async function searchCinemetaImdbId(
  name: string,
  type: 'movie' | 'series',
  signal?: AbortSignal,
): Promise<string | null> {
  const cleanName = name
    .replace(/\s*·\s*T\d+.*$/i, '')
    .replace(/\s*-\s*T\d+.*$/i, '')
    .replace(/\s*\(\d{4}\).*$/, '')
    .replace(/\s*(dublado|legendado|temporada|\d+ª\s*temp).*$/i, '')
    .trim();
  if (!cleanName) return null;

  const cType = type === 'series' ? 'series' : 'movie';
  const variantes = [cleanName];
  if (/bem-?vindo\b/i.test(cleanName)) {
    variantes.push(cleanName.replace(/bem-?vindo\b/gi, 'Bem-Vindos'));
  }

  for (const q of variantes) {
    try {
      const cbUrl = `${CINEBRA_BASE}/catalog/${cType}/cinebra.busca/search=${encodeURIComponent(q)}.json`;
      const cbRes = await fetch(cbUrl, { signal });
      if (cbRes.ok) {
        const cbData = await cbRes.json();
        const cbId = cbData?.metas?.[0]?.imdb_id || cbData?.metas?.[0]?.id;
        if (typeof cbId === 'string' && cbId.startsWith('tt')) return cbId;
      }
    } catch { /* ignora */ }

    try {
      const sUrl = `https://v3-cinemeta.strem.io/catalog/${cType}/top/search=${encodeURIComponent(q)}.json`;
      const res = await fetch(sUrl, { signal });
      if (res.ok) {
        const data = await res.json();
        const id = data?.metas?.[0]?.id;
        if (typeof id === 'string' && id.startsWith('tt')) return id;
      }
    } catch { /* ignora */ }
  }
  return null;
}

export async function searchTmdbId(name: string, type: 'movie' | 'series', signal?: AbortSignal): Promise<number | null> {
  const cleanName = name
    .replace(/\s*·\s*T\d+.*$/i, '')
    .replace(/\s*-\s*T\d+.*$/i, '')
    .replace(/\s*\(\d{4}\).*$/, '')
    .replace(/\s*(dublado|legendado|temporada|\d+ª\s*temp).*$/i, '')
    .trim();
  if (!cleanName) return null;

  const chave = `${type}:${cleanName.toLowerCase()}`;
  if (tmdbSearchCache.has(chave)) return tmdbSearchCache.get(chave)!;

  const promessa = (async () => {
    const searchType = type === 'series' ? 'tv' : 'movie';
    const variantes = [cleanName];
    if (/bem-?vindo\b/i.test(cleanName)) {
      variantes.push(cleanName.replace(/bem-?vindo\b/gi, 'Bem-Vindos'));
    }

    for (const q of variantes) {
      try {
        const sUrl = `https://api.themoviedb.org/3/search/${searchType}?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(q)}&language=pt-BR`;
        const res = await fetch(sUrl, { signal });
        if (res.ok) {
          const data = await res.json();
          const id = data?.results?.[0]?.id;
          if (typeof id === 'number') return id;
        }
      } catch { /* ignora */ }
    }

    // Fallback: se TMDB não achou pela grafia em português, busca o IMDb ID no Cinemeta/Cinebra e converte via /find/{imdb_id}
    try {
      const imdbId = await searchCinemetaImdbId(cleanName, type, signal);
      if (imdbId) {
        const findUrl = `https://api.themoviedb.org/3/find/${imdbId}?api_key=${TMDB_API_KEY}&external_source=imdb_id&language=pt-BR`;
        const findRes = await fetch(findUrl, { signal });
        if (findRes.ok) {
          const findData = await findRes.json();
          const results = type === 'series' ? findData?.tv_results : findData?.movie_results;
          const id = results?.[0]?.id;
          if (typeof id === 'number') return id;
        }
      }
    } catch { /* ignora */ }

    return null;
  })();

  tmdbSearchCache.set(chave, promessa);
  return promessa;
}

const addonStreamsCache = new Map<string, { timestamp: number; sources: MovieSource[] }>();
const CACHE_TTL_MS = 8 * 60 * 1000;

/**
 * Busca streams de todos os addons do Nuvio instalados e ativados.
 */
export async function buscarStreamsAddons(params: {
  type: 'movie' | 'series';
  name?: string;
  year?: string;
  tmdbId?: number;
  imdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  cumulativeEpisode?: number;
  isAnime?: boolean;
  signal?: AbortSignal;
  /** Chamado a cada addon que responde, com tudo que chegou até ali (magnet por último). */
  aoChegar?: (parcial: MovieSource[]) => void;
}): Promise<MovieSource[]> {
  const { type, seasonNumber = 1, episodeNumber = 1, cumulativeEpisode, signal } = params;
  lastSearchBestCineNeedsAuth = false;
  lastSearchPenguPlayNeedsAuth = false;
  const isTokyoRevengers = Boolean(params.name && /tokyo\s+revengers/i.test(params.name));
  const isAnime = Boolean(params.isAnime || isTokyoRevengers);
  let tmdbId = params.tmdbId;
  let imdbId = params.imdbId;

  const cacheKey = `${type}:${imdbId || tmdbId || params.name}:${seasonNumber}:${episodeNumber}`;
  const emCache = addonStreamsCache.get(cacheKey);
  if (emCache && Date.now() - emCache.timestamp < CACHE_TTL_MS) {
    return emCache.sources;
  }

  if (isTokyoRevengers) {
    imdbId = 'tt13196080';
    if (!tmdbId) tmdbId = 105009;
  }

  // Se não temos TMDB ID nem IMDB ID, buscamos via TMDB Search API pelo nome
  if (!tmdbId && !imdbId && params.name) {
    tmdbId = (await searchTmdbId(params.name, type, signal)) || undefined;
  }

  // Se temos TMDB ID mas não temos IMDB ID, resolvemos o IMDB ID
  if (tmdbId && !imdbId) {
    imdbId = (await getImdbId(tmdbId, type)) || undefined;
  }

  // Se ainda não temos IMDB ID, busca direta no catálogo Cinebra / Cinemeta
  if (!imdbId && params.name) {
    imdbId = (await searchCinemetaImdbId(params.name, type, signal)) || undefined;
  }

  const addonsAtivos = getInstalledAddons().filter((a) => a.enabled);
  if (!addonsAtivos.length) return [];

  const addonsOrdenados = [...addonsAtivos].sort((a, b) => {
    const peso = (id: string): number => {
      if (isAnime) {
        switch (id) {
          case 'pleiades': return 0;
          case 'zeus': return 1;
          case 'bscine': return 2;
          case 'fenixflix': return 3;
          case 'froststream': return 4;
          case 'bestcine': return 5;
          case 'magnetflix': return 6;
          case 'unioflix': return 7;
          case 'superstream': return 8;
          case 'penguplay': return 9;
          default: return 10;
        }
      }
      switch (id) {
        case 'bscine': return 0;
        case 'zeus': return 1;
        case 'froststream': return 2;
        case 'fenixflix': return 3;
        case 'pleiades': return 4;
        case 'bestcine': return 5;
        case 'magnetflix': return 6;
        case 'unioflix': return 7;
        case 'superstream': return 8;
        case 'penguplay': return 9;
        default: return 10;
      }
    };
    return peso(a.id) - peso(b.id);
  });

  const baseUrlsParaAddon = (addon: StremioAddon): string[] => {
    const primaria = addon.url.replace(/\/$/, '');
    const extras =
      addon.id === 'fenixflix'
        ? ['https://fenixflix.fenixhub.online']
        : addon.id === 'zeus'
        ? ['https://zeus-br.shardweb.app']
        : addon.id === 'magnetflix'
        ? ['https://magnetflix.flixbr.online']
        : [];
    return Array.from(new Set([primaria, ...extras].filter(Boolean)));
  };

  const idsParaTentar: string[] = [];
  if (imdbId) {
    idsParaTentar.push(type === 'series' ? `${imdbId}:${seasonNumber}:${episodeNumber}` : imdbId);
    if (!isAnime && type === 'series' && cumulativeEpisode && cumulativeEpisode !== episodeNumber) {
      idsParaTentar.push(`${imdbId}:1:${cumulativeEpisode}`);
    }
  }
  if (tmdbId) {
    idsParaTentar.push(type === 'series' ? `tmdb:${tmdbId}:${seasonNumber}:${episodeNumber}` : `tmdb:${tmdbId}`);
    if (!isAnime && type === 'series' && cumulativeEpisode && cumulativeEpisode !== episodeNumber) {
      idsParaTentar.push(`tmdb:${tmdbId}:1:${cumulativeEpisode}`);
    }
  }

  if (!idsParaTentar.length) return [];

  const promessas: Promise<MovieSource[]>[] = [];
  /*
   * Cada addon tem o próprio prazo. Antes a busca inteira dependia do sinal de
   * quem chamou (o player cortava tudo em 6 s), e o addon lento (FenixFlix
   * leva 6–7 s em filme) ficava de fora; pior, o resultado parcial ia para o
   * cache por 8 min, e durante esse tempo só apareciam os addons rápidos.
   */
  const LIMITE_ADDON_MS = 15000;
  let incompleto = false;
  const chegadas: MovieSource[] = [];
  const magnetPorUltimo = (lista: MovieSource[]) => [...lista].sort(
    (a, b) => (a.url.startsWith('magnet:') ? 1 : 0) - (b.url.startsWith('magnet:') ? 1 : 0),
  );

  for (const addon of addonsOrdenados) {
    if (addon.id === 'cinebra' || addon.id === 'streaming-catalogs' || addon.id === 'animestream') {
      continue;
    }

    const typesParaTentar = isAnime && addon.types?.includes('anime')
      ? ['anime', type]
      : [type];

    if (addon.types && addon.types.length && !typesParaTentar.some((t) => addon.types!.includes(t))) {
      continue;
    }

    promessas.push(
      (async () => {
        const outAddon: MovieSource[] = [];
        const vistosAddon = new Set<string>();
        const ctl = new AbortController();
        const cortar = () => { incompleto = true; ctl.abort(); };
        const relogio = setTimeout(cortar, LIMITE_ADDON_MS);
        if (signal?.aborted) cortar();
        signal?.addEventListener('abort', cortar);
        try {
        const basesConsulta = baseUrlsParaAddon(addon);
        for (const t of typesParaTentar) {
          for (const idStr of idsParaTentar) {
            for (const baseConsulta of basesConsulta) {
              try {
                const urlReq = `${baseConsulta}/stream/${t}/${idStr}.json`;
                const data = await fetchJsonAddon(urlReq, ctl.signal);
                const streams: StremioStream[] = data?.streams || [];
                if (!streams.length) continue;

                const priorizadosPt: MovieSource[] = [];
                const demaisStreams: MovieSource[] = [];
                for (const s of streams) {
                  let link = s.url;
                  const title = s.title || '';
                  const desc = s.description || '';
                  const name = s.name || addon.name;
                  const bingeGroup = (s.behaviorHints?.bingeGroup || '').toLowerCase();
                  const fullText = `${name} ${title} ${desc} ${bingeGroup}`;

                  if (/login\s*necess[aá]rio|requer\s*autentica[cç][aã]o/i.test(fullText) || (s.externalUrl && /bestcine\.dpdns\.org/i.test(s.externalUrl))) {
                    if (addon.id === 'bestcine') lastSearchBestCineNeedsAuth = true;
                    continue;
                  }
                  if (/you\s*must\s*sign\s*in/i.test(fullText) || (link && /pengu\.uk\/signin\.mp4/i.test(link))) {
                    if (addon.id === 'penguplay') lastSearchPenguPlayNeedsAuth = true;
                    continue;
                  }

                  if (link) {
                    if (link.includes('.koyeb.app')) continue;
                    if (link.includes('cloudflare-terms-of-service-abuse') || link.includes('fenixhub.online/r/')) continue;

                    if (link.startsWith('http://fenixflix.fenixhub.online/')) {
                      link = link.replace('http://', 'https://');
                    }
                    if (vistosAddon.has(link)) continue;
                    vistosAddon.add(link);

                    if (isTokyoRevengers) {
                      if (seasonNumber === 4 && (/tenjiku|christmas\s*showdown/i.test(fullText) || /\bT0[123]\b/i.test(fullText) || (link && /tokyo-revengers\/(?!santen)/i.test(link)))) {
                        continue;
                      }
                      if (seasonNumber === 3 && (/christmas\s*showdown|santen\s*sensou/i.test(fullText) || /\bT0[124]\b/i.test(fullText))) {
                        continue;
                      }
                      if (seasonNumber === 2 && (/tenjiku|santen\s*sensou/i.test(fullText) || /\bT0[134]\b/i.test(fullText))) {
                        continue;
                      }
                    }

                    const hasExplicitPt = ehPtBr(fullText, bingeGroup);

                    const hasPtAudio =
                      hasExplicitPt ||
                      (['fenixflix', 'bscine', 'zeus', 'bestcine', 'froststream', 'magnetflix'].includes(addon.id) && !OUTRO_IDIOMA.test(fullText) &&
                        !/legendado|\[leg\]|\(leg\)/i.test(fullText));

                    const isSubbed =
                      bingeGroup.includes('-leg-') ||
                      bingeGroup.includes('-sub-') ||
                      /legendado|\[leg\]|\(leg\)|subbed|\bsub\b/i.test(fullText);

                    if (OUTRO_IDIOMA.test(fullText) && !hasPtAudio && !AUDIO_ORIGINAL.test(fullText)) continue;
                    const isDualOrMulti = /dual|multi/i.test(fullText);
                    const isAnimeOriginal = isAnime && (/🇯🇵|jap\b|japanese|jpn\b|subsplease|erai-raws|judas|horriblesubs|multi\s*sub|subbed|legendado|\[leg\]|\(leg\)/i.test(fullText) || isDualOrMulti || !hasPtAudio);
                    const isWesternOriginal = !isAnime && (/🇬🇧|🇺🇸|english|eng\b|original|dual|multi|bluray|web-dl|webrip|psa|qxr|yify|rarbg|vxt|legendado|\[leg\]|\(leg\)/i.test(fullText) || isDualOrMulti || !hasPtAudio);
                    const hasOriginalAudio = isAnime ? isAnimeOriginal : isWesternOriginal;

                    const qualityMatch = /(4k|1080p|720p|sd)/i.exec(name + ' ' + title + ' ' + desc);
                    const qualityStr = qualityMatch ? qualityMatch[1].toUpperCase() : 'HD';
                    const quality = qualityMatch ? ` [${qualityStr}]` : '';
                    const playerMatch = /player\s*\d+/i.exec(desc);
                    const playerLabel = playerMatch ? ` (${playerMatch[0]})` : '';
                    const rawHeaders = s.headers || s.behaviorHints?.proxyHeaders?.request;
                    const headers: Record<string, string> = rawHeaders ? { ...rawHeaders } : {};
                    const precisaUaStremio =
                      addon.id === 'zeus' || /oneplayer\.site|nelsonflix/i.test(link);
                    if (precisaUaStremio && !headers['User-Agent'] && !headers['user-agent']) {
                      headers['User-Agent'] = 'Stremio/4.4.168';
                    }
                    const referer = headers.Referer || headers.referer;
                    const userAgent = headers['User-Agent'] || headers['user-agent'];

                    const addonPrefix = `[${addon.name}]`;
                    const isHlsLink = link.includes('.m3u8') || link.includes('hls-proxy') || /(^|[=/_.?&%-])(m3u8|hls)($|[=/_.?&%-])/i.test(link);
                    const streamKind = isHlsLink ? 'hls' : 'http';
                    const destino = priorizadosPt;

                    if (hasPtAudio || !hasOriginalAudio) {
                      destino.push({
                        url: link,
                        versao: 'dub',
                        nome: `${addonPrefix} ${name.replace(/\n.*/, '')}${quality}${playerLabel} (Dub)`,
                        headers: Object.keys(headers).length ? headers : undefined,
                        referer,
                        userAgent,
                        quality: qualityStr,
                        audioLang: 'pt-BR',
                        subLang: undefined,
                        kind: streamKind,
                        source: addon.name,
                      } as MovieSource);
                    }

                    if (hasOriginalAudio || isSubbed || isDualOrMulti) {
                      destino.push({
                        url: link,
                        versao: 'leg',
                        nome: `${addonPrefix} ${name.replace(/\n.*/, '')}${quality}${playerLabel} [Áudio Original] (Leg)`,
                        headers: Object.keys(headers).length ? headers : undefined,
                        referer,
                        userAgent,
                        quality: qualityStr,
                        audioLang: isAnime ? 'ja-JP' : 'en-US',
                        subLang: 'pt-BR',
                        kind: streamKind,
                        source: addon.name,
                      } as MovieSource);
                    }
                  } else if (s.infoHash) {
                    if (vistosAddon.has(s.infoHash)) continue;
                    vistosAddon.add(s.infoHash);
                    if (isTokyoRevengers) {
                      if (seasonNumber === 4 && (/tenjiku|christmas\s*showdown/i.test(fullText) || /\bT0[123]\b/i.test(fullText))) continue;
                      if (seasonNumber === 3 && (/christmas\s*showdown|santen\s*sensou/i.test(fullText) || /\bT0[124]\b/i.test(fullText))) continue;
                      if (seasonNumber === 2 && (/tenjiku|santen\s*sensou/i.test(fullText) || /\bT0[134]\b/i.test(fullText))) continue;
                    }
                    const hasPtAudio = ehPtBr(fullText, '');
                    if (OUTRO_IDIOMA.test(fullText) && !hasPtAudio && !AUDIO_ORIGINAL.test(fullText)) continue;
                    const isDualOrMulti = /dual|multi/i.test(fullText);
                    const isSubbed = /legendado|\[leg\]|\(leg\)|subbed|\bsub\b/i.test(fullText);
                    const isAnimeOriginal = isAnime && (/🇯🇵|jap\b|japanese|jpn\b|subsplease|erai-raws|judas|horriblesubs|multi\s*sub|subbed|legendado|\[leg\]|\(leg\)/i.test(fullText) || isDualOrMulti || !hasPtAudio);
                    const isWesternOriginal = !isAnime && (/🇬🇧|🇺🇸|english|eng\b|original|dual|multi|bluray|web-dl|webrip|psa|qxr|yify|rarbg|vxt|legendado|\[leg\]|\(leg\)/i.test(fullText) || isDualOrMulti || !hasPtAudio);
                    const hasOriginalAudio = isAnime ? isAnimeOriginal : isWesternOriginal;
                    const qualityMatch = /(4k|1080p|720p|sd)/i.exec(name + ' ' + title + ' ' + desc);
                    const qualityStr = qualityMatch ? qualityMatch[1].toUpperCase() : 'HD';
                    const quality = qualityMatch ? ` [${qualityStr}]` : '';
                    const dn = encodeURIComponent(title.split('\n')[0] || '');
                    let magnet = `magnet:?xt=urn:btih:${s.infoHash}${dn ? `&dn=${dn}` : ''}`;
                    if (Array.isArray(s.sources)) {
                      for (const src of s.sources) {
                        const tr = String(src).replace(/^tracker:/, '');
                        if (tr) magnet += `&tr=${encodeURIComponent(tr)}`;
                      }
                    }
                    const baseTitle = title.split('\n')[0] || s.infoHash.slice(0, 8);
                    const destino = hasPtAudio ? priorizadosPt : demaisStreams;
                    if (hasPtAudio || !hasOriginalAudio) {
                      destino.push({
                        url: magnet,
                        versao: 'dub',
                        nome: `[Nuvio Engine] ${name.replace(/\n.*/, '')}${quality} · ${baseTitle} (Dub)`,
                        quality: qualityStr,
                        audioLang: 'pt-BR',
                        subLang: undefined,
                        kind: 'torrent',
                        source: 'Nuvio Engine',
                      });
                    }
                    if (hasOriginalAudio || isSubbed || isDualOrMulti) {
                      destino.push({
                        url: magnet,
                        versao: 'leg',
                        nome: `[Nuvio Engine] ${name.replace(/\n.*/, '')}${quality} [Áudio Original] · ${baseTitle} (Leg)`,
                        quality: qualityStr,
                        audioLang: isAnime ? 'ja-JP' : 'en-US',
                        subLang: 'pt-BR',
                        kind: 'torrent',
                        source: 'Nuvio Engine',
                      });
                    }
                  }
                }
                outAddon.push(...priorizadosPt, ...demaisStreams);
                if (outAddon.length && !isAnime) return outAddon;
              } catch {
                // Continua tentando outros endpoints/IDs
              }
            }
          }
        }
        return outAddon;
        } finally {
          clearTimeout(relogio);
          signal?.removeEventListener('abort', cortar);
        }
      })().then((daqui) => {
        if (daqui.length) {
          chegadas.push(...daqui);
          try { params.aoChegar?.(magnetPorUltimo(chegadas)); } catch { /* quem ouve não derruba a busca */ }
        }
        return daqui;
      }),
    );
  }

  const resultados = await Promise.allSettled(promessas);
  const todas: MovieSource[] = [];
  for (const r of resultados) {
    if (r.status === 'fulfilled') {
      todas.push(...r.value);
    }
  }

  todas.sort((a, b) => {
    const aMag = a.url.startsWith('magnet:') ? 1 : 0;
    const bMag = b.url.startsWith('magnet:') ? 1 : 0;
    if (aMag !== bMag) return aMag - bMag;
    return 0;
  });

  // Só guarda resultado completo: addon cortado pelo prazo tem de ser perguntado de novo.
  if (todas.length && !incompleto) {
    addonStreamsCache.set(cacheKey, { timestamp: Date.now(), sources: todas });
  }

  return todas;
}

/**
 * Carrega itens dos catálogos dos addons Nuvio para exibir na grade do navegador.
 */
export async function buscarCatalogosAddons(): Promise<{
  titulo: string;
  itens: ItemDestaque[];
}[]> {
  const fileiras: { titulo: string; itens: ItemDestaque[] }[] = [];
  const maxItens = ehTv() ? 20 : 30;
  const maxCats = ehTv() ? 6 : 10;

  // 1. Catálogos Oficiais Nuvio / Cinemeta (Filmes e Séries Populares em Alta)
  try {
    const [resMovies, resSeries] = await Promise.all([
      fetch('https://v3-cinemeta.strem.io/catalog/movie/top.json').catch(() => null),
      fetch('https://v3-cinemeta.strem.io/catalog/series/top.json').catch(() => null),
    ]);

    if (resMovies && resMovies.ok) {
      const dataM = await resMovies.json();
      const metasM = dataM?.metas || [];
      const itensM: ItemDestaque[] = metasM.slice(0, maxItens).map((m: any) => ({
        tipo: 'f',
        titulo: m.name || '',
        letra: (m.name || '#')[0].toUpperCase(),
        ano: String(m.releaseInfo || m.year || ''),
        capa: m.poster || '',
        imdbId: m.id || '',
      })).filter((i: ItemDestaque) => !!i.titulo && !!i.capa);

      if (itensM.length) {
        fileiras.push({ titulo: '🍿 Filmes em Alta (Nuvio Cinemeta)', itens: itensM });
      }
    }

    if (resSeries && resSeries.ok) {
      const dataS = await resSeries.json();
      const metasS = dataS?.metas || [];
      const itensS: ItemDestaque[] = metasS.slice(0, maxItens).map((m: any) => ({
        tipo: 's',
        titulo: m.name || '',
        letra: (m.name || '#')[0].toUpperCase(),
        ano: String(m.releaseInfo || m.year || ''),
        capa: m.poster || '',
        imdbId: m.id || '',
      })).filter((i: ItemDestaque) => !!i.titulo && !!i.capa);

      if (itensS.length) {
        fileiras.push({ titulo: '📺 Séries Populares (Nuvio Cinemeta)', itens: itensS });
      }
    }
  } catch { /* ignora erro de rede cinemeta */ }

  // 2. Provedores de catálogos PT-BR internos (Cinebra + Streaming Catalogs) sempre ativos
  try {
    const cinebraBase = CINEBRA_BASE.replace(/\/$/, '');
    const cinebraCatalogs: Array<{ type: 'movie' | 'series'; id: string; titulo: string; tipoItem: 'f' | 's' | 'a' | 'd' }> = [
      { type: 'movie', id: 'snoak_top100_movies', titulo: '🔥 Cinebra · Top 100 Filmes de Hoje', tipoItem: 'f' },
      { type: 'series', id: 'snoak_top100_series', titulo: '🔥 Cinebra · Top 100 Séries de Hoje', tipoItem: 's' },
      { type: 'movie', id: 'trending_movies', titulo: '📈 Cinebra · Filmes em Alta', tipoItem: 'f' },
      { type: 'series', id: 'trending_series', titulo: '📈 Cinebra · Séries em Alta', tipoItem: 's' },
      { type: 'movie', id: 'now_playing_movies', titulo: '🍿 Cinebra · Nos Cinemas', tipoItem: 'f' },
      { type: 'movie', id: 'new_latest_digital_movies', titulo: '🆕 Cinebra · Lançamentos no Digital', tipoItem: 'f' },
      { type: 'series', id: 'on_the_air_series', titulo: '📺 Cinebra · Séries No Ar', tipoItem: 's' },
      { type: 'movie', id: 'br_movies', titulo: '🇧🇷 Cinebra · Filmes Brasileiros', tipoItem: 'f' },
      { type: 'series', id: 'br_series', titulo: '🇧🇷 Cinebra · Séries Brasileiras', tipoItem: 's' },
      { type: 'movie', id: 'genre_animation_movies', titulo: '🎨 Cinebra · Filmes de Animação', tipoItem: 'f' },
      { type: 'series', id: 'genre_animation_series', titulo: '🎨 Cinebra · Séries de Animação', tipoItem: 's' },
      { type: 'movie', id: 'studio_pixar_movies', titulo: '✨ Pixar · Filmes de Animação', tipoItem: 'f' },
      { type: 'series', id: 'genre_kdrama_popular_series', titulo: '🇰🇷 Cinebra · K-Dramas Populares', tipoItem: 'd' },
      { type: 'series', id: 'world_ko_toprated_series', titulo: '⭐ Cinebra · Doramas Mais Bem Avaliados', tipoItem: 'd' },
      { type: 'series', id: 'anime_trending_series', titulo: '🎌 Cinebra · Animes em Alta', tipoItem: 'a' },
      { type: 'movie', id: 'genre_action_movies', titulo: '💥 Cinebra · Filmes de Ação', tipoItem: 'f' },
      { type: 'movie', id: 'genre_horror_movies', titulo: '👻 Cinebra · Filmes de Terror', tipoItem: 'f' },
      { type: 'movie', id: 'genre_comedy_movies', titulo: '😂 Cinebra · Filmes de Comédia', tipoItem: 'f' },
    ];
    const reqsCb = cinebraCatalogs.map(async (cat) => {
      try {
        const res = await fetch(`${cinebraBase}/catalog/${cat.type}/${cat.id}.json`);
        if (!res.ok) return null;
        const data = await res.json();
        const metas = data?.metas || [];
        const itens: ItemDestaque[] = metas.slice(0, maxItens).map((m: any) => ({
          tipo: cat.tipoItem,
          titulo: m.name || '',
          letra: (m.name || '#')[0].toUpperCase(),
          ano: String(m.releaseInfo || m.year || '').slice(0, 4),
          capa: m.poster || '',
          imdbId: m.imdb_id || m.id || '',
        })).filter((i: ItemDestaque) => !!i.titulo && !!i.capa);
        if (itens.length) return { titulo: cat.titulo, itens };
      } catch {
        return null;
      }
      return null;
    });
    const resCb = await Promise.all(reqsCb);
    for (const r of resCb) {
      if (r) fileiras.push(r);
    }
  } catch { /* ignora */ }

  try {
    const streamCatalogs = [
      { type: 'movie', id: 'nfx', titulo: '🔴 Netflix · Filmes em Alta' },
      { type: 'series', id: 'nfx', titulo: '🔴 Netflix · Séries em Alta' },
      { type: 'movie', id: 'hbm', titulo: '🟣 Max (HBO) · Filmes em Alta' },
      { type: 'series', id: 'hbm', titulo: '🟣 Max (HBO) · Séries Populares' },
      { type: 'movie', id: 'amp', titulo: '🔵 Prime Video · Filmes em Alta' },
      { type: 'series', id: 'amp', titulo: '🔵 Prime Video · Séries Populares' },
      { type: 'movie', id: 'dnp', titulo: '🏰 Disney+ · Filmes em Alta' },
      { type: 'series', id: 'dnp', titulo: '🏰 Disney+ · Séries Populares' },
      { type: 'series', id: 'atp', titulo: '🍏 Apple TV+ · Séries & Originais' },
      { type: 'series', id: 'gop', titulo: '🎈 Globoplay · Séries & Novelas' },
      { type: 'series', id: 'cru', titulo: '🟠 Crunchyroll · Animes Populares' },
    ];
    const reqsSt = streamCatalogs.map(async (cat) => {
      try {
        const res = await fetch(`${STREAMING_CATALOGS_BASE}/catalog/${cat.type}/${cat.id}.json`);
        if (!res.ok) return null;
        const data = await res.json();
        const metas = data?.metas || [];
        const itens: ItemDestaque[] = metas.slice(0, maxItens).map((m: any) => ({
          tipo: cat.type === 'movie' ? 'f' : (cat.id === 'cru' ? 'a' : 's'),
          titulo: m.name || '',
          letra: (m.name || '#')[0].toUpperCase(),
          ano: String(m.releaseInfo || m.year || ''),
          capa: m.poster || '',
          imdbId: m.id || '',
        })).filter((i: ItemDestaque) => !!i.titulo && !!i.capa);
        if (itens.length) return { titulo: cat.titulo, itens };
      } catch {
        return null;
      }
      return null;
    });
    const resSt = await Promise.all(reqsSt);
    for (const r of resSt) {
      if (r) fileiras.push(r);
    }
  } catch { /* ignora */ }

  const addons = getInstalledAddons().filter((a) => a.enabled);

  for (const addon of addons) {
    if (!addon.builtIn) {
      try {
        const mRes = await fetch(addon.manifestUrl);
        if (mRes.ok) {
          const mData = await mRes.json();
          const catalogs: any[] = mData?.catalogs || [];
          const base = addon.url.replace(/\/$/, '');
          for (const cat of catalogs.slice(0, maxCats)) {
            if (!cat?.type || !cat?.id) continue;
            try {
              const cRes = await fetch(`${base}/catalog/${cat.type}/${cat.id}.json`);
              if (!cRes.ok) continue;
              const cData = await cRes.json();
              const metas = cData?.metas || [];
              const itens: ItemDestaque[] = metas.slice(0, maxItens).map((m: any) => ({
                tipo: cat.type === 'movie' ? 'f' : cat.type === 'anime' ? 'a' : 's',
                titulo: m.name || '',
                letra: (m.name || '#')[0].toUpperCase(),
                ano: String(m.releaseInfo || m.year || '').slice(0, 4),
                capa: m.poster || '',
                imdbId: m.imdb_id || m.id || '',
              })).filter((i: ItemDestaque) => !!i.titulo && !!i.capa);
              if (itens.length) {
                fileiras.push({
                  titulo: `🎬 ${addon.name.replace(/\s*\(.*\)/, '')} · ${cat.name || cat.id}`,
                  itens,
                });
              }
            } catch { /* ignora */ }
          }
        }
      } catch { /* ignora */ }
    }

    if (addon.id === 'fenixflix') {
      try {
        const fenixCats = [
          { type: 'movie', id: 'populares_fenix', titulo: '🦅 FenixFlix · Filmes Populares' },
          { type: 'series', id: 'populares_fenix', titulo: '🦅 FenixFlix · Séries Populares' },
          { type: 'movie', id: 'recentes_servidor', titulo: '🦅 FenixFlix · Filmes Recentes' },
          { type: 'series', id: 'recentes_servidor', titulo: '🦅 FenixFlix · Séries Recentes' },
        ];
        const base = addon.url.replace(/\/$/, '');
        for (const cat of fenixCats) {
          try {
            const res = await fetch(`${base}/catalog/${cat.type}/${cat.id}.json`);
            if (res.ok) {
              const data = await res.json();
              const metas = data?.metas || [];
              const itens: ItemDestaque[] = metas.slice(0, maxItens).map((m: any) => ({
                tipo: cat.type === 'movie' ? 'f' : 's',
                titulo: m.name || '',
                letra: (m.name || '#')[0].toUpperCase(),
                ano: String(m.releaseInfo || m.year || '').slice(0, 4),
                capa: m.poster || '',
                imdbId: m.imdb_id || m.id || '',
              })).filter((i: ItemDestaque) => !!i.titulo && !!i.capa);
              if (itens.length) fileiras.push({ titulo: cat.titulo, itens });
            }
          } catch { /* ignora */ }
        }
      } catch { /* ignora */ }
    } else if (addon.id === 'animestream') {
      try {
        const catalogos = [
          { endpoint: 'anime/anime-top-rated.json', nome: '⭐ AnimeStream · Melhores Avaliados' },
          { endpoint: 'anime/anime-airing.json', nome: '🔥 AnimeStream · Em Exibição (Airing)' },
          { endpoint: 'anime/anime-season-releases.json', nome: '📅 AnimeStream · Lançamentos da Temporada' },
          { endpoint: 'anime/anime-movies.json', nome: '🎬 AnimeStream · Filmes de Anime' },
        ];

        for (const cat of catalogos) {
          try {
            const res = await fetch(`${addon.url}/catalog/${cat.endpoint}`);
            if (res.ok) {
              const data = await res.json();
              const metas = data?.metas || [];
              const itens: ItemDestaque[] = metas.slice(0, maxItens).map((m: any) => ({
                tipo: m.type === 'movie' ? 'f' : 'a',
                titulo: m.name || '',
                letra: '#',
                ano: String(m.year || m.releaseInfo || ''),
                capa: m.poster || '',
                imdbId: m.imdb_id || m.id || '',
              })).filter((i: ItemDestaque) => !!i.titulo && !!i.capa);

              if (itens.length) {
                fileiras.push({ titulo: cat.nome, itens });
              }
            }
          } catch {
            /* ignora erro em catálogo individual */
          }
        }
      } catch { /* ignora */ }
    }
  }

  return fileiras;
}

export const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';

/**
 * Busca episódios e temporadas completas e oficiais do Cinebra (PT-BR) + Cinemeta
 */
export async function buscarEpisodiosCinemeta(
  imdbId: string,
  signal?: AbortSignal,
): Promise<Array<{
  temporada: number;
  numero: number;
  versao: string;
  urls: string[];
  cumulativeNumero?: number;
  nome?: string;
  thumb?: string;
}>> {
  try {
    const [resCinebra, resCinemeta] = await Promise.all([
      fetch(`${CINEBRA_BASE}/meta/series/${imdbId}.json`, { signal }).catch(() => null),
      fetch(`${CINEMETA_BASE}/meta/series/${imdbId}.json`, { signal }).catch(() => null),
    ]);

    const mapa = new Map<string, any>();

    if (resCinemeta && resCinemeta.ok) {
      const dataCm = await resCinemeta.json();
      const videosCm: any[] = dataCm?.meta?.videos || [];
      for (const v of videosCm) {
        const s = Number(v.season ?? 0);
        const e = Number(v.episode || v.number || 0);
        if (s > 0 && e > 0) {
          mapa.set(`${s}:${e}`, {
            season: s,
            episode: e,
            name: v.name || v.title,
            thumbnail: v.thumbnail,
          });
        }
      }
    }

    if (resCinebra && resCinebra.ok) {
      const dataCb = await resCinebra.json();
      const videosCb: any[] = dataCb?.meta?.videos || [];
      for (const v of videosCb) {
        const s = Number(v.season ?? 0);
        const e = Number(v.episode || v.number || 0);
        if (s > 0 && e > 0) {
          const prev = mapa.get(`${s}:${e}`);
          mapa.set(`${s}:${e}`, {
            season: s,
            episode: e,
            name: v.name || v.title || prev?.name,
            thumbnail: v.thumbnail || prev?.thumbnail,
          });
        }
      }
    }

    const validos = Array.from(mapa.values());
    if (!validos.length) return [];

    validos.sort((a, b) => (a.season - b.season) || (a.episode - b.episode));

    let cumulativo = 0;
    return validos.map((v) => {
      cumulativo++;
      return {
        temporada: v.season,
        numero: v.episode,
        versao: 'dub',
        urls: [],
        cumulativeNumero: cumulativo,
        nome: v.name,
        thumb: v.thumbnail,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Busca metadados e episódios de um anime via AnimeStream addon.
 */
export async function buscarMetaAnime(
  id: string,
  type: 'series' | 'movie' = 'series',
  signal?: AbortSignal,
): Promise<{
  name?: string;
  description?: string;
  poster?: string;
  background?: string;
  genres?: string[];
  videos?: Array<{
    name?: string;
    season: number;
    number: number;
    episode?: number;
    overview?: string;
    thumbnail?: string;
    id?: string;
  }>;
} | null> {
  try {
    const res = await fetch(`${ANIMESTREAM_BASE}/meta/${type}/${id}.json`, { signal });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.meta || null;
  } catch {
    return null;
  }
}
