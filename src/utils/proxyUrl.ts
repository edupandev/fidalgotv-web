import { needsProxy as sourceNeedsProxy, playableUrl } from './streamUrl';

export function getProxiedUrl(url: string, extra?: { referer?: string; userAgent?: string; headers?: Record<string, string> }): string {
  const referer = extra?.referer || extra?.headers?.Referer || extra?.headers?.referer;
  const userAgent = extra?.userAgent || extra?.headers?.['User-Agent'] || extra?.headers?.['user-agent'];
  return playableUrl({ url, referer, userAgent });
}

export function needsProxy(url: string, extra?: { referer?: string; userAgent?: string; headers?: Record<string, string> }): boolean {
  const referer = extra?.referer || extra?.headers?.Referer || extra?.headers?.referer;
  const userAgent = extra?.userAgent || extra?.headers?.['User-Agent'] || extra?.headers?.['user-agent'];
  return sourceNeedsProxy({ url, referer, userAgent });
}

export function isProd(): boolean {
  return import.meta.env.PROD;
}
