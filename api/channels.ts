import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const config = {
  runtime: 'nodejs',
};

const IPTVCOM_BR_URL = 'https://raw.githubusercontent.com/iptv-com/iptv/main/lists/brazil.m3u';
const IPTVCOM_WORLD_URL = 'https://raw.githubusercontent.com/iptv-com/iptv/main/lists/world.m3u';
const YUMEIRO_FREETV_URL = 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8';
const YUMEIRO_CRESTSPORT_URL = 'https://raw.githubusercontent.com/abusaeeidx/CrestSport-IPTV-Collection/main/default.m3u';
const YUMEIRO_BDXTV_URL = 'https://raw.githubusercontent.com/abusaeeidx/BDxTV/main/strmcntr.m3u';

interface SourceEntry {
  url: string;
  name?: string;
  referer?: string;
  userAgent?: string;
  key?: string;
}

interface ChannelBlock {
  key: string;
  name: string;
  category: string;
  logo: string;
  isWorld: boolean;
  sources: SourceEntry[];
}

const GENRE_PT: Array<[RegExp, string]> = [
  [/sport/i, 'Esportes'],
  [/news|business/i, 'Notícias'],
  [/kids|animation/i, 'Infantil'],
  [/movie|cinema|classic/i, 'Filmes e Séries'],
  [/series|comedy/i, 'Filmes e Séries'],
  [/music/i, 'Música'],
  [/religio/i, 'Religiosos'],
  [/document|science|outdoor|travel/i, 'Documentários'],
  [/education|culture/i, 'Cultura e Educação'],
  [/legislative|public/i, 'TV Aberta & Regional (BR)'],
];

function normKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fhd|hd|sd|4k|uhd|ao vivo)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function cleanM3uName(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\(\d{3,4}[pi]\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapCategory(groupRaw: string, isWorld: boolean): string {
  for (const [re, label] of GENRE_PT) {
    if (re.test(groupRaw)) {
      return isWorld ? `Internacionais · ${label}` : label;
    }
  }
  return isWorld ? 'Internacionais · Variedades' : 'TV Aberta & Regional (BR)';
}

function parseFidalgoTxt(text: string): ChannelBlock[] {
  const out: ChannelBlock[] = [];
  let cur: ChannelBlock | null = null;
  let curSrc: SourceEntry | null = null;

  const flush = () => {
    if (cur && cur.name && cur.sources.length > 0) {
      cur.isWorld = /^(portugal|mundo|internacionais)/i.test(cur.category);
      if (/^mundo\s*·\s*/i.test(cur.category)) {
        cur.category = cur.category.replace(/^mundo\s*·\s*/i, 'Internacionais · ');
      }
      out.push(cur);
    }
    cur = null;
    curSrc = null;
  };

  for (const rawLine of text.replace(/\r/g, '').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim().toLowerCase();
    const v = line.slice(idx + 1).trim();
    if (!v) continue;

    if (k === 'canal') {
      flush();
      cur = { key: normKey(v), name: v, category: 'Variedades', logo: '', isWorld: false, sources: [] };
    } else if (!cur) {
      continue;
    } else if (k === 'categoria') {
      cur.category = v;
    } else if (k === 'logo') {
      cur.logo = v;
    } else if (k === 'fonte') {
      curSrc = { url: v };
      cur.sources.push(curSrc);
    } else if (curSrc) {
      if (k === 'nome') curSrc.name = v;
      else if (k === 'referer') curSrc.referer = v;
      else if (k === 'agente') curSrc.userAgent = v;
      else if (k === 'chave') curSrc.key = v;
    }
  }
  flush();
  return out;
}

function parseIptvComM3u(text: string, defaultWorld: boolean, sourceLabel?: string, categoryOverride?: string): ChannelBlock[] {
  const out: ChannelBlock[] = [];
  let pendingInfo: string | null = null;

  for (const rawLine of text.replace(/\r/g, '').split('\n')) {
    const line = rawLine.trim();
    if (!line || line === '#EXTM3U') continue;
    if (line.startsWith('#EXTINF')) {
      pendingInfo = line;
      continue;
    }
    if (!line.startsWith('#') && pendingInfo && /^https?:\/\//i.test(line)) {
      const info = pendingInfo;
      pendingInfo = null;
      if (/(adult|xxx|\+18|porn)/i.test(info)) continue;

      const logo = info.match(/tvg-logo="([^"]+)"/i)?.[1]?.trim() ?? '';
      const group = info.match(/group-title="([^"]+)"/i)?.[1]?.trim() ?? '';
      const country = info.match(/tvg-id="[^"]*\.([a-z]{2,3})@/i)?.[1]?.toLowerCase() ?? (defaultWorld ? '' : 'br');

      let inQuotes = false;
      let commaIdx = -1;
      for (let i = 0; i < info.length; i++) {
        if (info[i] === '"') inQuotes = !inQuotes;
        else if (info[i] === ',' && !inQuotes) {
          commaIdx = i;
          break;
        }
      }
      const rawName = commaIdx >= 0 ? info.slice(commaIdx + 1) : info.slice(info.lastIndexOf(',') + 1);
      const baseName = cleanM3uName(rawName);
      if (!baseName) continue;

      const isBr = !defaultWorld || country === 'br';
      const displayName = !isBr && country ? `${baseName} (${country.toUpperCase()})` : baseName;
      const key = normKey(displayName);
      if (!key) continue;

      out.push({
        key,
        name: displayName,
        category: categoryOverride ?? mapCategory(group, !isBr),
        logo,
        isWorld: !isBr,
        sources: [{ url: line, name: sourceLabel ?? (isBr ? 'iptv-com BR' : 'iptv-com Mundo') }],
      });
    }
  }
  return out;
}

async function fetchTextWithTimeout(url: string, ms: number): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'fidalGO-TV-Vercel/1.0' },
    });
    return r.ok ? await r.text() : '';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function readPublicFile(relPath: string): string {
  const candidates = [
    path.join(process.cwd(), 'public', relPath),
    path.join(process.cwd(), 'dist', relPath),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
    } catch {
      // ignore
    }
  }
  return '';
}

function toCatalogTxt(channels: ChannelBlock[]): string {
  const lines: string[] = [
    '# Catálogo unificado fidalGO TV + iptv-com/iptv (brazil.m3u + world.m3u)',
    `# Total de canais: ${channels.length}`,
    '',
  ];
  for (const ch of channels) {
    lines.push(`canal: ${ch.name}`);
    lines.push(`categoria: ${ch.category}`);
    if (ch.logo) lines.push(`logo: ${ch.logo}`);
    lines.push('');
    for (const s of ch.sources) {
      lines.push(`fonte: ${s.url}`);
      if (s.name) lines.push(`nome: ${s.name}`);
      if (s.referer) lines.push(`referer: ${s.referer}`);
      if (s.userAgent) lines.push(`agente: ${s.userAgent}`);
      if (s.key) lines.push(`chave: ${s.key}`);
      lines.push('');
    }
  }
  return lines.join('\n');
}

let memCache: { at: number; blocks: ChannelBlock[]; txt: string } | null = null;
const MEM_TTL_MS = 30 * 60 * 1000;

export async function buildUnifiedChannels(): Promise<{ blocks: ChannelBlock[]; txt: string }> {
  if (memCache && Date.now() - memCache.at < MEM_TTL_MS) {
    return { blocks: memCache.blocks, txt: memCache.txt };
  }

  const liveM3uTxt = readPublicFile('listas/canais/fidalgo_tv.m3u');
  const baseTxt = readPublicFile('listas/canais/fidalgo_base.txt');
  const iprtlTxt = readPublicFile('listas/canais/iprtl_extra.txt');
  const iptvcomLocalTxt = readPublicFile('listas/canais/iptvcom_extra.txt');

  const [liveBrazilM3u, liveWorldM3u, yumeiroFreeTv, yumeiroCrestSport, yumeiroBdxtv] = await Promise.all([
    fetchTextWithTimeout(IPTVCOM_BR_URL, 5500),
    fetchTextWithTimeout(IPTVCOM_WORLD_URL, 6000),
    fetchTextWithTimeout(YUMEIRO_FREETV_URL, 5000),
    fetchTextWithTimeout(YUMEIRO_CRESTSPORT_URL, 4500),
    fetchTextWithTimeout(YUMEIRO_BDXTV_URL, 4500),
  ]);

  const primaryBlocks = [
    ...(liveM3uTxt ? parseIptvComM3u(liveM3uTxt, false, 'fidalGO Live') : []),
    ...parseFidalgoTxt(baseTxt),
  ];
  const extraBlocks = [
    ...parseFidalgoTxt(iprtlTxt),
    ...(liveBrazilM3u ? parseIptvComM3u(liveBrazilM3u, false, 'iptv-com BR') : []),
    ...parseFidalgoTxt(iptvcomLocalTxt),
    ...(yumeiroCrestSport ? parseIptvComM3u(yumeiroCrestSport, true, 'Yumeiro Sports', 'Esportes · Yumeiro').slice(0, 120) : []),
    ...(yumeiroBdxtv ? parseIptvComM3u(yumeiroBdxtv, true, 'Yumeiro Eventos', 'Esportes · Yumeiro').slice(0, 80) : []),
    ...(liveWorldM3u ? parseIptvComM3u(liveWorldM3u, true, 'iptv-com Mundo') : []),
    ...(yumeiroFreeTv ? parseIptvComM3u(yumeiroFreeTv, true, 'Yumeiro Free-TV').slice(0, 350) : []),
  ];

  const byKey = new Map<string, ChannelBlock>();
  const urlSeenGlobal = new Set<string>();
  const brList: ChannelBlock[] = [];
  const worldList: ChannelBlock[] = [];

  for (const b of primaryBlocks) {
    const mapKey = b.isWorld ? `w:${b.key}` : `br:${b.key}`;
    byKey.set(mapKey, b);
    b.sources.forEach((s) => urlSeenGlobal.add(s.url));
    if (b.isWorld) worldList.push(b);
    else brList.push(b);
  }

  for (const b of extraBlocks) {
    const mapKey = b.isWorld ? `w:${b.key}` : `br:${b.key}`;
    const existing = byKey.get(mapKey);
    if (existing) {
      const existingUrls = new Set(existing.sources.map((s) => s.url));
      for (const s of b.sources) {
        if (!existingUrls.has(s.url)) {
          existing.sources.push(s);
          existingUrls.add(s.url);
          urlSeenGlobal.add(s.url);
        }
      }
      if (!existing.logo && b.logo) existing.logo = b.logo;
    } else {
      const freshSources = b.sources.filter((s) => !urlSeenGlobal.has(s.url));
      if (freshSources.length === 0) continue;
      freshSources.forEach((s) => urlSeenGlobal.add(s.url));
      const copy: ChannelBlock = { ...b, sources: freshSources };
      byKey.set(mapKey, copy);
      if (copy.isWorld) worldList.push(copy);
      else brList.push(copy);
    }
  }

  const allBlocks = [...brList, ...worldList];
  const txt = toCatalogTxt(allBlocks);
  memCache = { at: Date.now(), blocks: allBlocks, txt };
  return { blocks: allBlocks, txt };
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const { blocks, txt } = await buildUnifiedChannels();
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');

  const urlObj = new URL(req.url ?? '/api/channels', 'https://localhost');
  if (urlObj.searchParams.get('format') === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 200;
    res.end(JSON.stringify({
      total: blocks.length,
      brCount: blocks.filter((b) => !b.isWorld).length,
      worldCount: blocks.filter((b) => b.isWorld).length,
      channels: blocks,
    }));
    return;
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.statusCode = 200;
  res.end(txt);
}
